"""Local community credentials. Independent identity, rate-limited salted hashes and revocable sessions."""
import hashlib,hmac,re,secrets,threading
from datetime import datetime,timedelta
from uuid import uuid4
from sqlalchemy.exc import IntegrityError
from app.models.chat import ChatIdentity
from app.models.chat_account import ChatMemberAccount,ChatMemberSession
from app.services import chat_service as s

_ITERATIONS=600_000
_PASSWORD_SLOTS=threading.BoundedSemaphore(4)
_DUMMY_SALT=bytes.fromhex("6f4dfd9dc65e8876959aaf12aa0e6a31")
_DUMMY_DIGEST=bytes(32)
WALINE_PASSWORD_SENTINEL="!waline-only!"

def ensure_chat_account_schema(bind):
    ChatMemberAccount.__table__.create(bind,checkfirst=True)
    ChatMemberSession.__table__.create(bind,checkfirst=True)

def username_key(value):
    original=value
    value=value.lower()
    if not original.isascii() or not re.fullmatch(r"[a-z0-9][a-z0-9_]{2,31}",value):
        raise s.ChatError("invalid_username","用户名须为3–32位英文、数字或下划线，且以英文或数字开头",422)
    return value

def strong_password(value):
    if not 10<=len(value)<=128 or len(value.encode("utf8",errors="surrogatepass"))>512 or any(0xd800<=ord(ch)<=0xdfff for ch in value) or len({c for c in ("letter" if ch.isalpha() else "number" if ch.isdigit() else "symbol" for ch in value)})<2 or not value.strip():
        raise s.ChatError("weak_password","密码至少10位且包含至少两类字母、数字、符号",422)

def derive(password,salt):
    if not _PASSWORD_SLOTS.acquire(blocking=False):
        raise s.ChatError("rate_limit","登录服务繁忙，请稍后重试",429)
    try:return hashlib.pbkdf2_hmac("sha256",password.encode("utf8",errors="surrogatepass"),salt,_ITERATIONS,dklen=32)
    finally:_PASSWORD_SLOTS.release()

def hash_password(password):
    salt=secrets.token_bytes(16)
    return "pbkdf2-sha256$600000$"+salt.hex()+"$"+derive(password,salt).hex()

def verify_password(password,encoded):
    valid=False
    salt,digest=_DUMMY_SALT,_DUMMY_DIGEST
    if encoded:
        try:
            scheme,iterations,salt_hex,digest_hex=encoded.split("$")
            candidate_salt,candidate_digest=bytes.fromhex(salt_hex),bytes.fromhex(digest_hex)
            if scheme=="pbkdf2-sha256" and int(iterations)==_ITERATIONS and len(candidate_salt)==16 and len(candidate_digest)==32:
                salt,digest=candidate_salt,candidate_digest;valid=True
        except (ValueError,TypeError):pass
    computed=derive(password,salt)
    return hmac.compare_digest(computed,digest) and valid

def _issue(db,account,identity,ttl=timedelta(days=7)):
    now=s.utcnow()
    db.query(ChatMemberSession).filter(ChatMemberSession.account_id==account.id,ChatMemberSession.expires_at<=now).delete(synchronize_session=False)
    if db.query(ChatMemberSession.id).filter_by(account_id=account.id).count()>=16:
        raise s.ChatError("session_limit","登录设备过多，请退出一个设备后再试",429)
    token=s.TOKEN_PREFIX+secrets.token_urlsafe(32)
    expiry=now+ttl
    db.add(ChatMemberSession(account_id=account.id,token_hash=s._token(token),expires_at=expiry))
    db.commit()
    return dict(token=token,identity=s.serialize_identity(identity),expires_at=s.iso(expiry),**({"provider":"waline"} if account.password_hash==WALINE_PASSWORD_SENTINEL else {}))

def register(db,payload,peer):
    from app.services.chat_guest import native_registration_enabled
    if not native_registration_enabled():raise s.ChatError("native_registration_closed","请使用 Waline 账号登录或注册。",403)
    username=username_key(payload.username)
    if username.startswith("waline_") or username in {"admin","administrator","owner","system","eysnter","eysnterblog","root"}:
        raise s.ChatError("invalid_username","该用户名为系统保留名称",422)
    nick=s._clean(payload.nickname,40,True);strong_password(payload.password)
    s.rate_limit(f"member-register:{peer}",4,60)
    encoded=hash_password(payload.password)
    if db.query(ChatMemberAccount.id).filter_by(username=username).first():
        raise s.ChatError("username_taken","用户名已被使用",409)
    # Existing identity requires a unique token_hash/expiry. This random unreachable marker
    # is not a login credential; only the separately hashed member sessions authenticate.
    identity=ChatIdentity(public_id=str(uuid4()),nickname=nick,role="member",source="local",token_hash=hashlib.sha256(secrets.token_bytes(32)).hexdigest(),expires_at=datetime(2099,1,1),is_active=True)
    db.add(identity)
    try:
        db.flush()
        account=ChatMemberAccount(identity_id=identity.id,username=username,password_hash=encoded,is_active=True)
        db.add(account);db.flush()
        return _issue(db,account,identity)
    except IntegrityError:
        db.rollback();raise s.ChatError("username_taken","用户名已被使用",409)

def login(db,payload,peer):
    username=username_key(payload.username)
    s.rate_limit(f"member-login-peer:{peer}",20,60)
    s.rate_limit("member-login-name:"+hashlib.sha256(username.encode("ascii")).hexdigest(),6,60)
    account=db.query(ChatMemberAccount).filter_by(username=username).first()
    valid=verify_password(payload.password,account.password_hash if account else None)
    if not valid or not account or not account.is_active:
        raise s.ChatError("invalid_credentials","用户名或密码不正确",401)
    # Serialize issuance/cleanup for this account across devices/workers.
    account=db.query(ChatMemberAccount).filter_by(id=account.id).populate_existing().with_for_update().first()
    identity=db.get(ChatIdentity,account.identity_id,populate_existing=True) if account and account.is_active else None
    if not identity or not identity.is_active or identity.role!="member" or identity.source!="local" or identity.admin_user_id is not None:
        raise s.ChatError("invalid_credentials","用户名或密码不正确",401)
    return _issue(db,account,identity)

def member_credentials(db,token_hash):
    return db.query(ChatMemberSession,ChatMemberAccount,ChatIdentity).join(ChatMemberAccount,ChatMemberSession.account_id==ChatMemberAccount.id).join(ChatIdentity,ChatMemberAccount.identity_id==ChatIdentity.id).filter(
        ChatMemberSession.token_hash==token_hash,ChatMemberSession.expires_at>s.utcnow(),ChatMemberAccount.is_active.is_(True),ChatIdentity.is_active.is_(True),ChatIdentity.role=="member",ChatIdentity.source=="local",ChatIdentity.admin_user_id.is_(None)).populate_existing().first()

def me(db,token):
    identity=s.authenticate_identity(db,token)
    if identity.role!="member":raise s.ChatError("member_required","请登录正式账号",403)
    credentials=member_credentials(db,s._token(token))
    if not credentials:raise s.ChatError("invalid_token","登录会话无效或已过期",401)
    session,account,identity=credentials
    return dict(identity=s.serialize_identity(identity),expires_at=s.iso(session.expires_at),username=account.username,**({"provider":"waline"} if account.password_hash==WALINE_PASSWORD_SENTINEL else {}))

def logout(db,token):
    identity=s.authenticate_identity(db,token)
    if identity.role!="member":raise s.ChatError("member_required","请登录正式账号",403)
    token_hash=s._token(token)
    db.query(ChatMemberSession).filter_by(token_hash=token_hash).delete(synchronize_session=False)
    db.commit()
    return token_hash

def migrate_to_waline(db,payload,peer):
    from app.models.chat_account import ChatWalineAccount
    from app.services import chat_waline
    username=username_key(payload.username)
    s.rate_limit("legacy-migrate-peer:"+peer,8,60)
    s.rate_limit("legacy-migrate-name:"+hashlib.sha256(username.encode("ascii")).hexdigest(),5,60)
    member=db.query(ChatMemberAccount).filter_by(username=username).first()
    if not verify_password(payload.password,member.password_hash if member else None) or not member or not member.is_active:
        raise s.ChatError("invalid_credentials","旧账号或密码无效。",401)
    conf=chat_waline._config()
    if not conf:raise chat_waline._unavailable()
    server,_,issuer=conf
    subject,nick,avatar=chat_waline._verify(server,payload.waline_token)
    subject=hashlib.sha256(subject.encode("utf8")).hexdigest()
    member=db.query(ChatMemberAccount).filter_by(id=member.id).populate_existing().with_for_update().first()
    identity=db.get(ChatIdentity,member.identity_id,populate_existing=True) if member and member.is_active else None
    if not identity or identity.role!="member" or identity.source!="local" or identity.admin_user_id is not None or not identity.is_active or member.password_hash==WALINE_PASSWORD_SENTINEL:
        raise s.ChatError("invalid_credentials","旧账号或密码无效。",401)
    if db.query(ChatWalineAccount).filter_by(issuer_hash=issuer,subject_hash=subject).first() or db.query(ChatWalineAccount).filter_by(account_id=member.id).first():
        raise s.ChatError("legacy_migration_conflict","该 Waline 账号已有独立聊天身份，不自动合并历史。",409)
    # Both accounts were independently proved. Keep original identity, history,
    # display nickname and restrictions. No email or nickname matching.
    db.add(ChatWalineAccount(issuer_hash=issuer,subject_hash=subject,account_id=member.id,source_avatar=avatar,source_nickname=nick,nickname_customized=True,avatar_customized=bool(identity.avatar_url)))
    if not identity.avatar_url and avatar:identity.avatar_url=avatar
    member.password_hash=WALINE_PASSWORD_SENTINEL
    tokens=[x.token_hash for x in db.query(ChatMemberSession).filter_by(account_id=member.id)]
    db.query(ChatMemberSession).filter_by(account_id=member.id).delete(synchronize_session=False)
    try:db.flush();return _issue(db,member,identity,ttl=timedelta(hours=24)),tokens
    except IntegrityError:db.rollback();raise s.ChatError("legacy_migration_conflict","迁移冲突，未合并任何聊天身份。",409) from None

