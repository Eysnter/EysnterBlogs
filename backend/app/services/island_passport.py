"""Unified passport using existing guest verification and member sessions only."""
from __future__ import annotations
from typing import Optional
import json,os,re
from sqlalchemy.exc import IntegrityError
import httpx
from app.models.chat_account import ChatMemberAccount,ChatWalineAccount
from app.models.island_passport import IslandPassport
from app.services import chat_service as s,chat_guest,chat_waline
from app.services.chat_profile import profile_data,profile_row
from app.services.chat_avatar import provider_avatar

ANIMALS=("rabbit","cat","dog","hamster","hedgehog","bear","fox","raccoon","otter","penguin","frog","sparrow")
PREFIX="/assets/island-passport/avatars/"
def animal_for(seed):
    h=2166136261
    for byte in str(seed).encode("utf-8"):
        h=((h^byte)*16777619)&0xffffffff
    return ANIMALS[h%len(ANIMALS)]
def animal_path(animal):
    return PREFIX+animal+".svg" if animal in ANIMALS else None
def animal_id(path):
    if isinstance(path,str) and path.startswith(PREFIX) and path.endswith(".svg"):
        value=path[len(PREFIX):-4]
        if value in ANIMALS:return value
    return None

def member_mapping(db,identity,lock=False):
    query=db.query(ChatMemberAccount).filter_by(identity_id=identity.id,is_active=True)
    member=query.with_for_update().first() if lock else query.first()
    if not member:return None,None
    mapping=db.query(ChatWalineAccount).filter_by(account_id=member.id)
    return member,(mapping.with_for_update().first() if lock else mapping.first())

def passport_kind(db,identity):
    if not identity or identity.source!="local" or identity.role not in ("guest","member") or identity.admin_user_id is not None or not identity.is_active:
        raise s.ChatError("passport_required","请使用岛民通行证登录，站主管理身份不与访客混用",403)
    if any(x.kind=="ban" for x in s.active_restrictions(db,identity)):
        raise s.ChatError("passport_banned","当前通行证不可用",403)
    if identity.role=="guest":
        if not chat_guest.verified(db,identity.id):
            raise s.ChatError("passport_verification_required","请先验证邮箱，完成岛民通行证",403)
        return "verified_guest",None
    member,mapping=member_mapping(db,identity)
    if not member:raise s.ChatError("passport_required","正式账号不可用",403)
    return ("waline" if mapping else "member"),mapping

def get_passport(db,identity_id,create=False):
    row=db.query(IslandPassport).filter_by(identity_id=identity_id).first()
    if row is None and create:
        row=IslandPassport(identity_id=identity_id);db.add(row);db.flush()
    return row

def avatar_info(identity,row):
    chosen=animal_id(identity.avatar_url)
    if chosen:return chosen,"animal",animal_path(chosen)
    from app.services.chat_profile_avatar import public_profile_avatar
    if custom:=public_profile_avatar(identity):return None,"upload",custom
    if identity.avatar_url==f"/api/chat/guest/avatars/{identity.id}":return None,"upload",identity.avatar_url
    if identity.role=="member" and provider_avatar(identity.avatar_url):return None,"provider",identity.avatar_url
    # Legacy selected avatars remain usable in chat; the passport's deterministic
    # animal is a presentation fallback until the user explicitly picks a new one.
    if identity.avatar_url in s.AVATAR_PRESETS and not re.fullmatch(r"/images/chat-guest-avatar-[1-3]\.svg",identity.avatar_url or ""):
        return None,None,identity.avatar_url
    chosen=animal_for(identity.public_id or identity.id)
    return chosen,"animal",animal_path(chosen)

def passport_data(db,identity):
    kind,_=passport_kind(db,identity)
    row=get_passport(db,identity.id)
    p=profile_data(db,identity)
    animal,source,avatar=avatar_info(identity,row)
    p["identity"]={**p["identity"],"avatar_url":avatar}
    from app.services.island_passport_rbac import public_identity_authorization
    return {**p,"kind":kind,"verified_email":kind=="verified_guest" or chat_guest.verified(db,identity.id),"website_name":row.website_name if row else None,"avatar_animal":animal,"avatar_source":source,"authorization":public_identity_authorization(db,identity)}

def edit_passport(db,identity,body):
    kind,_=passport_kind(db,identity)
    # Serialize concurrent self writes; use the same ordering as OAuth refresh.
    mapping=None
    if kind in ("member","waline"):
        _,mapping=member_mapping(db,identity,True)
    identity=db.query(type(identity)).filter_by(id=identity.id).with_for_update().first()
    try:
        row=get_passport(db,identity.id,True)
        profile=profile_row(db,identity.id,True)
        fields=body.model_fields_set
        if body.nickname is not None:
            name=s._clean(body.nickname,40,True)
            if mapping and name!=identity.nickname:mapping.nickname_customized=True
            identity.nickname=name
        if "website_name" in fields:
            name=s._clean(body.website_name or "",80,True) if (body.website_name or "").strip() else None
            row.website_name=name
        if "website_url" in fields:
            profile.website_url=body.website_url
            row.website_customized=True
        if body.status is not None:profile.status=s._clean(body.status.replace("\n"," ").replace("\r"," ").replace("\t"," "),20)
        if body.bio is not None:profile.bio=s._clean(body.bio,160)
        if "avatar_animal" in fields:
            if body.avatar_animal:
                row.avatar_animal=body.avatar_animal
                from app.services.chat_profile_avatar import remove_avatar
                remove_avatar(db,identity)
                identity.avatar_url=animal_path(body.avatar_animal)
                if mapping:mapping.avatar_customized=True
            else:
                row.avatar_animal=None
                if mapping:mapping.avatar_customized=False
                if mapping and provider_avatar(mapping.source_avatar):
                    from app.services.chat_profile_avatar import remove_avatar
                    remove_avatar(db,identity)
                    identity.avatar_url=mapping.source_avatar
                elif animal_id(identity.avatar_url):
                    identity.avatar_url=None
        db.commit()
    except IntegrityError:
        db.rollback();raise s.ChatError("passport_conflict","资料正在更新，请稍后重试",409) from None
    return passport_data(db,identity)

def bridge_config():
    conf=chat_waline._config()
    secret=os.environ.get("WALINE_PASSPORT_BRIDGE_SECRET","")
    if os.environ.get("WALINE_PASSPORT_BRIDGE_ENABLED","").lower()!="true" or len(secret.encode("utf-8"))<32 or not conf:return None
    return conf[0],conf[2],secret

def comment_author(db,identity,issuer):
    data=passport_data(db,identity)
    kind,mapping=passport_kind(db,identity)
    if mapping and mapping.issuer_hash!=issuer:raise s.ChatError("passport_issuer_mismatch","评论账号来源不匹配，请重新授权",403)
    # Do not include a raw email/hash; OAuth subject hash is a server-only proof
    # that this verified chat identity belongs to the exact configured Waline issuer.
    author={"public_id":identity.public_id,"nickname":identity.nickname,"avatar_url":data["identity"]["avatar_url"],"website_url":data["website_url"] if data["website_url"] and len(data["website_url"])<=255 else None,"kind":kind}
    if mapping:
        author["subject_hash"]=mapping.subject_hash
        row=get_passport(db,identity.id)
        author["sync_nickname"]=bool(mapping.nickname_customized)
        author["sync_avatar"]=bool(mapping.avatar_customized and animal_id(identity.avatar_url))
        # Waline stores a 255-character URL. A valid longer site link means
        # "not transferable", not an instruction to erase the Waline profile.
        author["sync_website"]=bool(row and row.website_customized and (data["website_url"] is None or author["website_url"] is not None))
    return author

def submit_comment(db,identity,body):
    conf=bridge_config()
    if not conf:raise s.ChatError("passport_comment_unavailable","通行证评论桥尚未启用",503)
    server,issuer,secret=conf
    author=comment_author(db,identity,issuer)
    s.rate_limit(f"passport-comment:{identity.id}",8,60)
    data={"author":author,"comment":body.model_dump(exclude_none=True)}
    try:
        with httpx.Client(timeout=httpx.Timeout(8.0,connect=3),follow_redirects=False,trust_env=False) as client:
            with client.stream("POST",server+"/internal/passport-comment",json=data,headers={"X-Eysnter-Passport-Bridge":secret,"Accept":"application/json","Cache-Control":"no-store"}) as response:
                if response.status_code in (400,403,409,429):
                    raise s.ChatError("passport_comment_rejected","评论未提交，请检查内容、回复或验证后再试",response.status_code)
                if response.status_code!=200:raise ValueError("bridge unavailable")
                raw=bytearray()
                for chunk in response.iter_bytes():
                    raw.extend(chunk)
                    if len(raw)>8192:raise ValueError("oversized")
        value=json.loads(raw)
        if not isinstance(value,dict) or value.get("ok") is not True:raise ValueError("bridge rejected")
        cid=value.get("comment_id")
        return {"ok":True,"comment_id":cid if type(cid) is int and 0<cid<=4294967295 else None,"status":value.get("status") if value.get("status") in ("approved","waiting","spam") else None}
    except (httpx.HTTPError,ValueError,UnicodeError):
        raise s.ChatError("passport_comment_unavailable","评论桥暂不可用；未确认提交，请勿重复发送",503) from None
