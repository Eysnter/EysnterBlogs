"""Verify the configured Waline issuer; email alone never authenticates or merges identities."""
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import threading
from datetime import datetime, timedelta
from urllib.parse import urlsplit
from uuid import uuid4

import httpx
from sqlalchemy.exc import IntegrityError
from sqlalchemy import inspect, text
from sqlalchemy.engine import Connection
from app.services.chat_avatar import provider_avatar
from app.models.chat import ChatIdentity
from app.models.chat_account import ChatMemberAccount, ChatWalineAccount
from app.models.chat_guest import ChatVerifiedGuest, ChatGuestDevice, ChatGuestAccess
from app.services import chat_account as account, chat_service as s

_TOKEN = re.compile(r"[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}")
_SUBJECT = re.compile(r"[1-9][0-9]{0,9}")
_PATH = re.compile(r"(?:/[A-Za-z0-9_-]+)*/?")
_LIMIT = threading.BoundedSemaphore(4)

def ensure_chat_waline_schema(bind):
    def ensure(conn):
        ChatWalineAccount.__table__.create(conn, checkfirst=True)
        columns={c["name"] for c in inspect(conn).get_columns("chat_waline_accounts")}
        for name,ddl in (("source_avatar","VARCHAR(300) NULL"),("source_nickname","VARCHAR(40) NULL"),("avatar_customized","BOOLEAN NOT NULL DEFAULT 0"),("nickname_customized","BOOLEAN NOT NULL DEFAULT 0")):
            if name not in columns:
                conn.execute(text("ALTER TABLE chat_waline_accounts ADD COLUMN "+name+" "+ddl))
    if isinstance(bind,Connection):
        ensure(bind)
    else:
        with bind.begin() as conn:
            ensure(conn)

def _url(value, relative=False):
    if not value or any(c.isspace() or c=="\\" for c in value):
        return None
    try:
        u=urlsplit(value)
        if u.query or u.fragment or u.username or u.password or not _PATH.fullmatch(u.path):
            return None
        if relative and not u.scheme and not u.netloc and u.path.startswith("/") and not u.path.startswith("//"):
            return value.rstrip("/") or None
        if not u.hostname or u.scheme not in {"http","https"}:
            return None
        if u.scheme=="http" and u.hostname not in {"localhost","127.0.0.1","::1"}:
            return None
        _port=u.port
        return value.rstrip("/")
    except ValueError:
        return None

def _config():
    internal=_url(os.environ.get("WALINE_INTERNAL_ORIGIN",""))
    public=_url(os.environ.get("WALINE_PUBLIC_URL",""),relative=True)
    if not internal or not public:
        return None
    # Keep this namespace stable when relocating the same database. Never
    # reuse it for a different Waline database; object IDs belong to an issuer.
    issuer=os.environ.get("WALINE_AUTH_ISSUER","").strip() or internal
    return internal,public,hashlib.sha256(issuer.encode("utf-8")).hexdigest()

def public_config():
    conf=_config()
    return {"enabled":bool(conf),"server_url":conf[1] if conf else None}

def _invalid():
    return s.ChatError("waline_invalid","Waline 登录已失效，请重新登录。",401)

def _unavailable():
    return s.ChatError("waline_unavailable","Waline 登录服务暂时不可用。",503)

def _waline_token_subject(token):
    # Pinned Waline 1.45.0/MySQL JWTs use HS256 with a bare positive integer
    # user ID payload. This is classification only: upstream verifies signature.
    # Native admin JWTs carry object claims; never forward those credentials.
    if not isinstance(token,str) or len(token)>2048 or not _TOKEN.fullmatch(token):
        return None
    try:
        head,body,_=token.split(".")
        def decode(segment):
            return base64.b64decode(segment + "=" * (-len(segment)%4),altchars=b"-_",validate=True)
        if json.loads(decode(head))!={"alg":"HS256"}:
            return None
        subject=decode(body).decode("ascii")
        return subject if _SUBJECT.fullmatch(subject) and int(subject)<=4294967295 else None
    except (ValueError,UnicodeError):
        return None

def _verify(server,token,include_email=False):
    claimed_subject=_waline_token_subject(token)
    if claimed_subject is None:
        raise _invalid()
    if not _LIMIT.acquire(blocking=False):
        raise s.ChatError("rate_limit","登录服务繁忙，请稍后重试",429)
    try:
        with httpx.Client(timeout=httpx.Timeout(5.0,connect=3.0),follow_redirects=False,trust_env=False) as client:
            with client.stream("GET",server+"/api/token",headers={"Authorization":"Bearer "+token,"Accept":"application/json","Cache-Control":"no-store"}) as response:
                if response.status_code in (401,403):
                    raise _invalid()
                if response.status_code!=200:
                    raise _unavailable()
                raw=bytearray()
                for chunk in response.iter_bytes():
                    raw.extend(chunk)
                    if len(raw)>65536:
                        raise _unavailable()
                envelope=json.loads(raw)
        data=envelope.get("data") if isinstance(envelope,dict) and envelope.get("errno")==0 else None
        if not isinstance(data,dict) or data.get("type") not in ("guest","administrator"):
            raise _invalid()
        subject=data.get("objectId")
        if isinstance(subject,int) and not isinstance(subject,bool) and subject>0:subject=str(subject)
        if not isinstance(subject,str) or subject!=claimed_subject:raise _invalid()
        nick=data.get("display_name")
        try:
            nick=s._clean(nick[:40],40,True) if isinstance(nick,str) else "Waline 成员"
        except s.ChatError:
            nick="Waline 成员"
        profile=(subject,nick,provider_avatar(data.get("avatar")))
        # An authenticated Waline profile can claim an unverified email.
        # Use it only to compare with a separate locally proved guest mailbox.
        # Never return or persist this value in ordinary login.
        return (*profile,data.get("email")) if include_email else profile
    except (httpx.HTTPError,ValueError,UnicodeError):
        raise _unavailable() from None
    finally:
        _LIMIT.release()

def _mapped(db,issuer,subject,nick,avatar):
    row=db.query(ChatWalineAccount).filter_by(issuer_hash=issuer,subject_hash=subject).first()
    if not row:return None
    member=db.query(ChatMemberAccount).filter_by(id=row.account_id).populate_existing().with_for_update().first()
    identity=db.get(ChatIdentity,member.identity_id,populate_existing=True) if member and member.is_active else None
    if not identity or not identity.is_active or identity.role!="member" or identity.source!="local" or identity.admin_user_id is not None:
        raise _invalid()
    db.refresh(row)
    # Old identities without source metadata retain existing non-empty manual
    # names/avatars. New source-controlled values can refresh on login.
    if identity.avatar_url and identity.avatar_url!=row.source_avatar:
        row.avatar_customized=True
    if avatar:
        if not row.avatar_customized:
            identity.avatar_url=avatar
        row.source_avatar=avatar
    if nick!="Waline 成员":
        if identity.nickname!=(row.source_nickname or nick) and identity.nickname!="Waline 成员":row.nickname_customized=True
        if not row.nickname_customized:identity.nickname=nick
        row.source_nickname=nick
    return account._issue(db,member,identity,ttl=timedelta(hours=24))

def _guest_link_conflict():
    return s.ChatError("waline_guest_conflict","此 Waline 账号已有独立茶室身份，不会自动合并或删除历史。可保留访客，或选择直接登录该正式账号。",409)


def _guest_link_proof(db,token):
    from app.services import chat_guest
    identity=s.authenticate_identity(db,token)
    if identity.role!="guest" or identity.source!="local" or identity.admin_user_id is not None or not chat_guest.guest_credentials(db,s._token(token)):
        raise s.ChatError("waline_guest_verification_required","请先在当前访客身份验证邮箱，再选择绑定 Waline 账号。",403)
    return identity.id


def _upgrade_guest(db,identity_id,guest_token,issuer,subject,nick,avatar,email,revoked_tokens):
    """Bind a new provider account only after independent proofs of both identities.

    Never move any history/permissions between existing identities. Convert the
    same verified guest identity in place, fully revoke its guest credentials,
    retain the mailbox reservation and require Waline authentication forever
    after. This preserves its ID, restrictions, name, avatar and profile.
    """
    from app.services import chat_guest
    # Guest verification also locks the mailbox mapping first. A current read
    # of the identity and access token after obtaining that lock prevents a
    # second concurrent binding or stale/revoked guest session from succeeding.
    mapping=db.query(ChatVerifiedGuest).filter_by(identity_id=identity_id).populate_existing().with_for_update().first()
    identity=db.query(ChatIdentity).filter_by(id=identity_id).populate_existing().with_for_update().first()
    if (not mapping or not identity or not identity.is_active or identity.role!="guest" or identity.source!="local"
        or identity.admin_user_id is not None or identity.expires_at<=s.utcnow()
        or not chat_guest.guest_credentials(db,s._token(guest_token),lock=True)):
        raise s.ChatError("invalid_token","访客会话已失效，请重新验证邮箱或登录 Waline。",401)
    if any(row.kind=="ban" for row in s.active_restrictions(db,identity)):
        raise s.ChatError("banned","此身份当前不可用",403)
    # Compare against the same HMAC and exact normalized email used for the
    # OTP proof, not plaintext or a browser-supplied nickname/email.
    try:
        email_hash=chat_guest.proof_email_hash(email)
    except s.ChatError:
        email_hash=None
    if not email_hash or not hmac.compare_digest(mapping.email_hash,email_hash):
        raise s.ChatError("waline_guest_email_mismatch","Waline 邮箱与当前已验证访客邮箱不一致，或无法确认；不会绑定。请检查两个账号使用的邮箱。",409)
    try:
        # Do not merge already-existing members (including inactive accounts).
        if (db.query(ChatWalineAccount.id).filter_by(issuer_hash=issuer,subject_hash=subject).with_for_update().first()
            or db.query(ChatMemberAccount.id).filter_by(identity_id=identity_id).with_for_update().first()):
            raise _guest_link_conflict()
        devices=[row.id for row in db.query(ChatGuestDevice).filter_by(identity_id=identity_id).with_for_update().all()]
        revoked=[identity.token_hash]
        if devices:
            revoked.extend(token_hash for (token_hash,) in db.query(ChatGuestAccess.token_hash).filter(ChatGuestAccess.device_id.in_(devices)).with_for_update().all())
            db.query(ChatGuestAccess).filter(ChatGuestAccess.device_id.in_(devices)).delete(synchronize_session=False)
            db.query(ChatGuestDevice).filter(ChatGuestDevice.id.in_(devices)).delete(synchronize_session=False)
        identity.role="member"
        identity.token_hash=hashlib.sha256(secrets.token_bytes(32)).hexdigest()
        identity.expires_at=datetime(2099,1,1)
        # Keep guest-selected profile values. User can choose the provider
        # avatar/nickname independently later, exactly as existing members do.
        customized_avatar=bool(identity.avatar_url)
        if not customized_avatar and avatar:identity.avatar_url=avatar
        member=ChatMemberAccount(identity_id=identity.id,username="waline_"+secrets.token_hex(12),password_hash=account.WALINE_PASSWORD_SENTINEL,is_active=True)
        db.add(member);db.flush()
        db.add(ChatWalineAccount(issuer_hash=issuer,subject_hash=subject,account_id=member.id,source_avatar=avatar,source_nickname=nick,
                                 avatar_customized=customized_avatar,nickname_customized=True))
        db.flush()
        result=account._issue(db,member,identity,ttl=timedelta(hours=24))
        if revoked_tokens is not None:revoked_tokens.extend(revoked)
        result["guest_upgraded"]=True
        return result
    except IntegrityError:
        db.rollback()
        raise _guest_link_conflict() from None

def exchange(db,payload,peer,guest_token=None,revoked_tokens=None):
    conf=_config()
    if not conf:raise _unavailable()
    server,_,issuer=conf
    s.rate_limit(f"waline-auth-peer:{peer}",20,60)
    if guest_token:
        identity_id=_guest_link_proof(db,guest_token)
        subject,nick,avatar,email=_verify(server,payload.token,include_email=True)
        subject=hashlib.sha256(subject.encode("utf-8")).hexdigest()
        s.rate_limit(f"waline-auth-user:{issuer}:{subject}",8,60)
        return _upgrade_guest(db,identity_id,guest_token,issuer,subject,nick,avatar,email,revoked_tokens)
    subject,nick,avatar=_verify(server,payload.token)
    subject=hashlib.sha256(subject.encode("utf-8")).hexdigest()
    s.rate_limit(f"waline-auth-user:{issuer}:{subject}",8,60)
    existing=_mapped(db,issuer,subject,nick,avatar)
    if existing:return existing
    try:
        identity=ChatIdentity(public_id=str(uuid4()),nickname=nick,avatar_url=avatar,role="member",source="local",token_hash=hashlib.sha256(secrets.token_bytes(32)).hexdigest(),expires_at=datetime(2099,1,1),is_active=True)
        db.add(identity);db.flush()
        member=ChatMemberAccount(identity_id=identity.id,username="waline_"+secrets.token_hex(12),password_hash=account.WALINE_PASSWORD_SENTINEL,is_active=True)
        db.add(member);db.flush()
        db.add(ChatWalineAccount(issuer_hash=issuer,subject_hash=subject,account_id=member.id,source_avatar=avatar,source_nickname=nick));db.flush()
        return account._issue(db,member,identity,ttl=timedelta(hours=24))
    except IntegrityError:
        db.rollback()
        existing=_mapped(db,issuer,subject,nick,avatar)
        if existing:return existing
        raise _unavailable()
