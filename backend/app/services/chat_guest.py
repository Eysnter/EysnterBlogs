"""Email proof for guests only. No raw emails, passwords or OTPs retained."""
import hashlib,hmac,os,re,secrets,smtplib,ssl,threading
from datetime import datetime,timedelta
from email.message import EmailMessage
from uuid import uuid4
from sqlalchemy.exc import IntegrityError,SQLAlchemyError
from app.models.chat import ChatIdentity
from app.models.chat_guest import ChatVerifiedGuest,ChatGuestChallenge,ChatGuestDevice,ChatGuestAccess
from app.services import chat_service as s,chat_guest_mail_budget

COOKIE="eychat_guest_device"
DEVICE_DAYS=30
ACCESS_HOURS=2
OTP_MINUTES=10
_MAIL_SLOTS=threading.BoundedSemaphore(2)

def ensure_chat_guest_schema(bind):
    for model in (ChatVerifiedGuest,ChatGuestChallenge,ChatGuestDevice,ChatGuestAccess):
        model.__table__.create(bind,checkfirst=True)

def _email(value):
    if not isinstance(value,str) or len(value)>254 or not value.isascii() or value.count("@")!=1:
        raise s.ChatError("invalid_email","请输入有效邮箱",422)
    local,domain=value.strip().rsplit("@",1);domain=domain.lower()
    if not re.fullmatch(r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]{1,64}",local) or local.startswith(".") or local.endswith(".") or ".." in local:
        raise s.ChatError("invalid_email","请输入有效邮箱",422)
    if not re.fullmatch(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?",domain):
        raise s.ChatError("invalid_email","请输入有效邮箱",422)
    return local+"@"+domain

def _config():
    key=os.environ.get("CHAT_GUEST_EMAIL_KEY","")
    provider=os.environ.get("CHAT_GUEST_EMAIL_PROVIDER","").strip().lower()
    limits=chat_guest_mail_budget.configured_limits()
    if len(key.encode("utf8"))<32 or not limits or provider not in {"smtp","tencent_ses"}:return None
    common={"key":key.encode("utf8"),"provider":provider,"total_limit":limits[0],"daily_limit":limits[1]}
    if provider=="tencent_ses":
        secret_id=os.environ.get("CHAT_GUEST_SES_SECRET_ID","")
        secret_key=os.environ.get("CHAT_GUEST_SES_SECRET_KEY","")
        region=os.environ.get("CHAT_GUEST_SES_REGION","")
        sender=os.environ.get("CHAT_GUEST_SES_FROM","")
        template=os.environ.get("CHAT_GUEST_SES_TEMPLATE_ID","")
        token=os.environ.get("CHAT_GUEST_SES_TOKEN","")
        if not re.fullmatch(r"[A-Za-z0-9_-]{12,128}",secret_id) or not re.fullmatch(r"[!-~]{16,256}",secret_key) or region not in {"ap-guangzhou","ap-hongkong"} or not re.fullmatch(r"[1-9][0-9]{0,9}",template) or int(template)>4294967295 or token and not re.fullmatch(r"[!-~]{1,4096}",token):return None
        try:sender=_email(sender)
        except s.ChatError:return None
        return {**common,"secret_id":secret_id,"secret_key":secret_key,"region":region,"from":sender,"template_id":int(template),"token":token}
    host=os.environ.get("CHAT_GUEST_SMTP_HOST","")
    user=os.environ.get("CHAT_GUEST_SMTP_USER","")
    password=os.environ.get("CHAT_GUEST_SMTP_PASSWORD","")
    sender=os.environ.get("CHAT_GUEST_SMTP_FROM","")
    port=os.environ.get("CHAT_GUEST_SMTP_PORT","465")
    if not re.fullmatch(r"[A-Za-z0-9.-]{1,253}",host) or not user or not password or port not in ("465","587"):return None
    try:sender=_email(sender)
    except s.ChatError:return None
    return {**common,"host":host,"port":int(port),"user":user,"password":password,"from":sender}

def _flag(name):return os.environ.get(name,"").strip().lower()=="true"
def required():return _flag("CHAT_GUEST_EMAIL_REQUIRED") and _config() is not None
def public_config():
    enabled=_config() is not None
    return {"enabled":enabled,"required":required(),"legacy_guest_allowed":not required(),"native_registration_enabled":native_registration_enabled(),"avatar_lookup_enabled":enabled and _flag("CHAT_GUEST_GRAVATAR_ENABLED")}

def native_registration_enabled():
    from app.services import chat_waline
    return not _flag("CHAT_NATIVE_REGISTRATION_DISABLED") and not chat_waline.public_config()["enabled"]

def _digest(key,purpose,value):
    return hmac.new(key,(purpose+"\0"+value).encode("utf8"),hashlib.sha256).hexdigest()

def proof_email_hash(value):
    # Existing OTP bindings remain verifiable with their configured secret
    # even if outbound mail quota/provider is temporarily unavailable.
    config=_config()
    key=config["key"] if config else os.environ.get("CHAT_GUEST_EMAIL_KEY","").encode("utf8")
    if len(key)<32:return None
    return _digest(key,"guest-email-v1",_email(value))

def _unavailable():return s.ChatError("guest_email_unavailable","邮箱验证码服务暂不可用，请稍后重试或使用现有登录方式。",503)
def _invalid():return s.ChatError("invalid_guest_code","验证码无效或已过期，请重新获取。",401)
def _send_code(config,email,code):
    if config.get("provider")=="tencent_ses":
        from app.services.chat_guest_ses import send
        return send(config,email,code)
    message=EmailMessage()
    message["From"]=config["from"];message["To"]=email;message["Subject"]="岛屿聊天室邮箱验证码"
    message.set_content("您的聊天室验证码："+code+"，10 分钟内有效。若不是您本人操作，请忽略此邮件。")
    context=ssl.create_default_context()
    if config["port"]==465:
        with smtplib.SMTP_SSL(config["host"],465,timeout=8,context=context) as client:
            client.login(config["user"],config["password"]);client.send_message(message)
    else:
        with smtplib.SMTP(config["host"],587,timeout=8) as client:
            client.ehlo();client.starttls(context=context);client.ehlo()
            client.login(config["user"],config["password"]);client.send_message(message)

def challenge(db,email,peer):
    cfg=_config()
    if not cfg:raise _unavailable()
    # Email verification is a site-wide passport operation. Room access is
    # independently enforced on every chat read/write and WebSocket frame.
    address=_email(email)
    key=_digest(cfg["key"],"guest-email-v1",address)
    s.rate_limit("guest-challenge-peer:"+peer,8,60)
    if not _MAIL_SLOTS.acquire(blocking=False):raise s.ChatError("rate_limit","邮件服务繁忙，请稍后重试。",429)
    try:
        now=s.utcnow()
        row=db.query(ChatGuestChallenge).filter_by(email_hash=key).with_for_update().first()
        if row and (now-row.issued_at<timedelta(seconds=60) or (now-row.window_start<timedelta(hours=1) and row.send_count>=5)):
            raise s.ChatError("rate_limit","请稍后再获取验证码。",429)
        challenge_id=secrets.token_hex(16)
        code=f"{secrets.randbelow(1000000):06d}"
        if not row:
            row=ChatGuestChallenge(email_hash=key,window_start=now,send_count=0);db.add(row)
        if now-row.window_start>=timedelta(hours=1):row.window_start=now;row.send_count=0
        row.challenge_id=challenge_id;row.code_hash=_digest(cfg["key"],"guest-code-v1",challenge_id+":"+code);row.issued_at=now;row.expires_at=now+timedelta(minutes=OTP_MINUTES);row.attempts=0;row.consumed=False;row.send_count+=1
        try:
            if not chat_guest_mail_budget.reserve(db,now,cfg.get("total_limit",1000),cfg.get("daily_limit",100)):
                db.rollback();raise s.ChatError("guest_mail_quota_exhausted","验证码发送额度暂不可用，请使用已有账号或稍后再试。",503)
            db.commit() # Reservation committed before any outbound send.
        except IntegrityError:
            db.rollback();raise s.ChatError("rate_limit","请稍后再获取验证码。",429) from None
        except SQLAlchemyError:
            db.rollback();raise _unavailable() from None
        try:_send_code(cfg,address,code)
        except Exception:
            try:row.consumed=True;db.commit()
            except SQLAlchemyError:db.rollback()
            raise _unavailable() from None
        return {"challenge_id":challenge_id,"expires_in":600,"retry_after":60}
    finally:_MAIL_SLOTS.release()

def verified(db,identity_id):
    return db.query(ChatVerifiedGuest.id).filter_by(identity_id=identity_id).first() is not None

def _avatar(identity):
    from app.services.island_passport import animal_path,animal_for
    return animal_path(animal_for(identity.public_id or identity.id))
def _issue(db,identity,device):
    now=s.utcnow()
    db.query(ChatGuestAccess).filter(ChatGuestAccess.device_id==device.id,ChatGuestAccess.expires_at<=now).delete(synchronize_session=False)
    # Keep independent short-lived tab tokens; bounded to prevent unbounded storage.
    past=db.query(ChatGuestAccess).filter_by(device_id=device.id).order_by(ChatGuestAccess.id.asc()).all()
    for stale in past[:-7] if len(past)>=8 else []:db.delete(stale)
    token=s.TOKEN_PREFIX+secrets.token_urlsafe(32);expiry=min(device.expires_at,now+timedelta(hours=ACCESS_HOURS))
    db.add(ChatGuestAccess(device_id=device.id,token_hash=s._token(token),expires_at=expiry))
    db.commit()
    return {"token":token,"identity":s.serialize_identity(identity),"expires_at":s.iso(expiry),"guest_verified":True}

def verify(db,payload,peer,legacy_token=None):
    cfg=_config()
    if not cfg:raise _unavailable()
    # Email verification is a site-wide passport operation. Room access is
    # independently enforced on every chat read/write and WebSocket frame.
    s.rate_limit("guest-verify-peer:"+peer,20,60)
    nick=s._clean(payload.nickname,40,True)
    row=db.query(ChatGuestChallenge).filter_by(challenge_id=payload.challenge_id).with_for_update().first()
    candidate=_digest(cfg["key"],"guest-code-v1",payload.challenge_id+":"+payload.code)
    if not row or row.consumed or row.expires_at<=s.utcnow() or row.attempts>=5:raise _invalid()
    row.attempts+=1
    if not hmac.compare_digest(row.code_hash,candidate):
        if row.attempts>=5:row.consumed=True
        db.commit();raise _invalid()
    old=None
    if legacy_token:
        old=s.authenticate_identity(db,legacy_token)
        if old.role!="guest":raise s.ChatError("guest_only","正式成员不通过访客邮箱绑定。",403)
    mapping=db.query(ChatVerifiedGuest).filter_by(email_hash=row.email_hash).with_for_update().first()
    identity=db.get(ChatIdentity,mapping.identity_id,populate_existing=True) if mapping else None
    # A previously linked mailbox is reserved to the existing formal account.
    # Even a valid fresh OTP never becomes a member login credential.
    if identity and identity.role=="member":
        row.consumed=True;db.commit()
        raise s.ChatError("guest_linked_member","该邮箱已关联正式账号，请使用 Waline 登录；邮箱验证码不能登录正式账号。",409)
    if identity and old and identity.id!=old.id:raise s.ChatError("guest_conflict","该邮箱已有独立访客身份。请退出当前访客后使用验证码恢复，聊天记录不会自动合并。",409)
    if not mapping:
        if old and verified(db,old.id):raise s.ChatError("guest_conflict","当前访客已有独立邮箱身份，请先退出。",409)
        identity=old or ChatIdentity(public_id=str(uuid4()),nickname=nick,role="guest",source="local",is_active=True,token_hash=hashlib.sha256(secrets.token_bytes(32)).hexdigest(),expires_at=datetime(2099,1,1))
        if not old:db.add(identity);db.flush()
        identity.token_hash=hashlib.sha256(secrets.token_bytes(32)).hexdigest()
        identity.expires_at=datetime(2099,1,1)
        mapping=ChatVerifiedGuest(identity_id=identity.id,email_hash=row.email_hash);db.add(mapping)
    if not identity or identity.role!="guest" or identity.source!="local" or identity.admin_user_id is not None or not identity.is_active or any(x.kind=="ban" for x in s.active_restrictions(db,identity)):
        raise _invalid()
    identity.nickname=nick
    if "website_url" in payload.model_fields_set:
        from app.services.chat_profile import profile_row
        profile_row(db,identity.id,True).website_url=payload.website_url
    if not identity.avatar_url:identity.avatar_url=_avatar(identity)
    avatar_status="local"
    if payload.avatar_email is not None:
        if not _flag("CHAT_GUEST_GRAVATAR_ENABLED") or not hmac.compare_digest(row.email_hash,_digest(cfg["key"],"guest-email-v1",_email(payload.avatar_email))):
            raise s.ChatError("invalid_guest_avatar","公开头像查询需使用本次已验证邮箱，并已启用该功能。",422)
        from app.services.chat_guest_avatar import fetch
        avatar=fetch(_email(payload.avatar_email))
        if avatar:
            mapping.avatar_blob=avatar
            identity.avatar_url=f"/api/chat/guest/avatars/{identity.id}"
            avatar_status="found"
        else:avatar_status="unavailable"
    db.query(ChatGuestDevice).filter(ChatGuestDevice.identity_id==identity.id,ChatGuestDevice.expires_at<=s.utcnow()).delete(synchronize_session=False)
    if db.query(ChatGuestDevice.id).filter_by(identity_id=identity.id).count()>=16:raise s.ChatError("session_limit","访客设备过多，请先退出其他设备。",429)
    raw="gdev_"+secrets.token_urlsafe(32)
    device=ChatGuestDevice(identity_id=identity.id,refresh_hash=s._token(raw),expires_at=s.utcnow()+timedelta(days=DEVICE_DAYS));db.add(device);row.consumed=True
    try:
        db.flush();result=_issue(db,identity,device);result["guest_avatar_status"]=avatar_status;return result,raw
    except IntegrityError:db.rollback();raise _invalid() from None

def _device(db,raw):
    if not isinstance(raw,str) or not re.fullmatch(r"gdev_[A-Za-z0-9_-]{43}",raw):return None
    return db.query(ChatGuestDevice).filter_by(refresh_hash=s._token(raw)).with_for_update().first()

def refresh(db,raw,peer):
    s.rate_limit("guest-refresh-peer:"+peer,30,60)
    device=_device(db,raw)
    if not device or device.expires_at<=s.utcnow():raise _invalid()
    identity=db.get(ChatIdentity,device.identity_id,populate_existing=True)
    if not identity or not identity.is_active or identity.role!="guest" or identity.source!="local" or identity.admin_user_id is not None or not verified(db,identity.id) or any(x.kind=="ban" for x in s.active_restrictions(db,identity)):raise _invalid()
    return _issue(db,identity,device)

def logout(db,raw,token=None):
    cookie_device=_device(db,raw)
    device=cookie_device
    if token:
        if not re.fullmatch(r"eychat_[A-Za-z0-9_-]{43}",token):return [],False
        row=db.query(ChatGuestAccess).filter_by(token_hash=s._token(token)).first()
        if row:device=db.get(ChatGuestDevice,row.device_id)
        else:
            old=s._token(token)
            identity=db.query(ChatIdentity).filter_by(token_hash=old,role="guest",source="local").first()
            if identity:
                identity.token_hash=hashlib.sha256(secrets.token_bytes(32)).hexdigest();db.commit();return [old],cookie_device is None
            # Never let an expired stale tab revoke another account's device.
            return [],cookie_device is None
    if not device:return [],True
    clear_cookie=not cookie_device or cookie_device.id==device.id
    tokens=[x.token_hash for x in db.query(ChatGuestAccess).filter_by(device_id=device.id)]
    db.query(ChatGuestAccess).filter_by(device_id=device.id).delete(synchronize_session=False);db.delete(device);db.commit()
    return tokens,clear_cookie

def guest_credentials(db,token_hash,lock=False):
    query=db.query(ChatGuestAccess,ChatGuestDevice,ChatIdentity).join(ChatGuestDevice,ChatGuestAccess.device_id==ChatGuestDevice.id).join(ChatIdentity,ChatGuestDevice.identity_id==ChatIdentity.id).join(ChatVerifiedGuest,ChatVerifiedGuest.identity_id==ChatIdentity.id).filter(ChatGuestAccess.token_hash==token_hash,ChatGuestAccess.expires_at>s.utcnow(),ChatGuestDevice.expires_at>s.utcnow(),ChatIdentity.role=="guest",ChatIdentity.source=="local",ChatIdentity.admin_user_id.is_(None),ChatIdentity.is_active.is_(True)).populate_existing()
    return query.with_for_update().first() if lock else query.first()
