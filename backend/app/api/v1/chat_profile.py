"""Room-scoped profile reads, personal edits and statistics; explicit administrator badge controls."""
from typing import Literal
from datetime import date
from app.services.chat_diary import diary_stats
from fastapi import APIRouter, Depends, Request, Response, Query, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from app.core.database import get_db
from app.api.v1.chat_public import ChatRoute, validate_origin, actor
from app.api.v1.chat_admin import require_chat_manager
from app.models.chat import ChatIdentity,ChatMessage
from app.models.chat_account import ChatWalineAccount,ChatMemberAccount
from app.services.chat_avatar import provider_avatar
from app.services.chat_service import ChatError, get_room, check_chat_access, rate_limit, _clean, _safe_avatar, AVATAR_PRESETS, chat_hub
from app.services.chat_profile import profile_row,profile_data,room_stats,own_records,normalize_website_url
from app.services.chat_profile_avatar import MAX_BASE64_LENGTH,save_avatar,remove_avatar,read_avatar

router=APIRouter(prefix="/public/chat/profile",route_class=ChatRoute,dependencies=[Depends(validate_origin)])
admin_router=APIRouter(prefix="/profiles",dependencies=[Depends(require_chat_manager)])

class ProfileEdit(BaseModel):
    model_config=ConfigDict(extra="forbid")
    nickname:str|None=Field(None,max_length=40)
    avatar_url:str|None=Field(None,max_length=300)
    avatar_image:str|None=Field(None,max_length=MAX_BASE64_LENGTH)
    use_source_avatar:bool=False
    status:str|None=Field(None,max_length=20)
    bio:str|None=Field(None,max_length=160)
    availability:Literal["online","away","busy"]|None=None
    website_url:str|None=Field(None,max_length=512)

    @field_validator("website_url")
    @classmethod
    def validated_website_url(cls,value):
        return normalize_website_url(value)

class BadgeEdit(BaseModel):
    model_config=ConfigDict(extra="forbid")
    badge:str|None=Field(None,max_length=24)
    badge_color:Literal["mint","blue","peach","violet","gold"]|None=None
    clear_status:bool=False
    clear_bio:bool=False

def guard(db,request,response,room_id):
    me=actor(db,request)
    check_chat_access(db,me,get_room(db,room_id))
    response.headers["Cache-Control"]="private, no-store"
    return me

def commit(db):
    try:db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ChatError("profile_conflict","资料正在更新，请重试",409) from exc

def source_mapping(db,me,lock=False):
    if me.role!="member" or me.source!="local":return None
    query=db.query(ChatWalineAccount).join(ChatMemberAccount,ChatWalineAccount.account_id==ChatMemberAccount.id).filter(ChatMemberAccount.identity_id==me.id)
    return query.with_for_update().first() if lock else query.first()

def profile_room_allowed(db,identity,room_id):
    try:check_chat_access(db,identity,get_room(db,room_id));return True
    except ChatError:return False

def passport_marker(db,identity,room_id):
    from app.services.island_passport_rbac import _public_authz_available,public_identity_authorization
    if not _public_authz_available(db):return None
    auth=public_identity_authorization(db,identity)
    return {"kind":auth["kind"],"verified_badge":auth["verified_badge"],"moderator_here":{"name":"chat.retract","scope":f"room:{room_id}"} in auth["capabilities"]}

def own_data(db,me,room_id):
    result=profile_data(db,me)
    source=source_mapping(db,me)
    if source:result["source_avatar_available"]=bool(provider_avatar(source.source_avatar))
    result["passport_marker"]=passport_marker(db,me,room_id)
    return result

@router.get("/me")
def own(request:Request,response:Response,room_id:int=Query(gt=0),db:Session=Depends(get_db)):
    me=guard(db,request,response,room_id)
    return own_data(db,me,room_id)

@router.patch("/me")
async def edit(body:ProfileEdit,request:Request,response:Response,room_id:int=Query(gt=0),db:Session=Depends(get_db)):
    me=guard(db,request,response,room_id)
    rate_limit(f"profile:{me.id}",12,60)
    if me.role=="member" and me.source=="local":
        db.query(ChatMemberAccount).filter_by(identity_id=me.id).with_for_update().first()
        db.refresh(me)
    source=source_mapping(db,me,lock=True)
    if body.nickname is not None and me.role!="admin":
        nickname=_clean(body.nickname,40,True)
        if source and nickname!=me.nickname:source.nickname_customized=True
        me.nickname=nickname
    if "avatar_image" in body.model_fields_set:
        if not body.avatar_image or "avatar_url" in body.model_fields_set or body.use_source_avatar:
            raise ChatError("invalid_avatar_image","请只提交一种头像来源",422)
        me.avatar_url=save_avatar(db,me,body.avatar_image)
        if source:source.avatar_customized=True
    elif body.use_source_avatar:
        if "avatar_url" in body.model_fields_set or not source or not provider_avatar(source.source_avatar):
            raise ChatError("invalid_avatar","当前没有可恢复的第三方头像",422)
        remove_avatar(db,me)
        me.avatar_url=source.source_avatar
        source.avatar_customized=False
    elif "avatar_url" in body.model_fields_set:
        if body.avatar_url and body.avatar_url not in AVATAR_PRESETS:
            raise ChatError("invalid_avatar","请选择本站头像",422)
        remove_avatar(db,me)
        me.avatar_url=_safe_avatar(body.avatar_url)
        if source:source.avatar_customized=True
    profile=profile_row(db,me.id,True)
    if body.status is not None:profile.status=_clean(body.status.replace("\n"," ").replace("\r"," ").replace("\t"," "),20)
    if body.bio is not None:profile.bio=_clean(body.bio,160)
    if body.availability is not None:profile.availability=body.availability
    if "website_url" in body.model_fields_set:
        profile.website_url=body.website_url
        if source:
            # The shared personal profile is also the Passport comment identity.
            # Older chat-only installations missing the additive table still edit profiles.
            from sqlalchemy import inspect
            from app.models.island_passport import IslandPassport
            from app.services.island_passport import get_passport
            if inspect(db.connection()).has_table(IslandPassport.__tablename__):
                get_passport(db,me.id,True).website_customized=True
    commit(db)
    result=own_data(db,me,room_id)
    from app.models.chat_members import ChatRoomParticipant
    rooms=[r[0] for r in db.query(ChatRoomParticipant.room_id).filter_by(identity_id=me.id,listed=True)]
    rooms=[rid for rid in rooms if profile_room_allowed(db,me,rid)]
    public={k:result[k] for k in ("status","bio","availability","badge","badge_color","website_url")}
    await chat_hub.update_profile(result["identity"],public,rooms)
    return result

@router.get("/avatars/{identity_id}/{revision}")
def public_avatar(identity_id:int,revision:str,db:Session=Depends(get_db)):
    blob=read_avatar(db,identity_id,revision)
    return Response(content=blob,media_type="image/webp",headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Cross-Origin-Resource-Policy":"same-origin"})


@router.get("/users/{user_id}")
def user(user_id:int,request:Request,response:Response,room_id:int=Query(gt=0),db:Session=Depends(get_db)):
    me=guard(db,request,response,room_id)
    rate_limit(f"profile-read:{me.id}",90,60)
    other=db.get(ChatIdentity,user_id)
    from app.services.chat_members import discoverable
    if not other or (other.id!=me.id and not discoverable(db,room_id,user_id) and not any(member["id"]==user_id for member in chat_hub.presence(room_id)["items"]) and not db.query(ChatMessage.id).filter(
        ChatMessage.room_id==room_id,ChatMessage.identity_id==user_id,ChatMessage.retracted_at.is_(None)).first()):
        raise ChatError("profile_not_found","此房间暂无该成员资料",404)
    try:check_chat_access(db,other,get_room(db,room_id))
    except ChatError:raise ChatError("profile_not_found","此房间没有该成员资料",404)
    return {**profile_data(db,other),"passport_marker":passport_marker(db,other,room_id),"stats":room_stats(db,room_id,30,other.id)}

@router.get("/stats")
def stats(request:Request,response:Response,room_id:int=Query(gt=0),days:int=Query(30,ge=1,le=90),end_date:date|None=Query(None),db:Session=Depends(get_db)):
    me=guard(db,request,response,room_id)
    rate_limit(f"profile-stats:{me.id}",35,60)
    return {"room":diary_stats(db,room_id,days,end_date=end_date),"self":diary_stats(db,room_id,days,me.id,end_date)}

@router.get("/records")
def records(request:Request,response:Response,room_id:int=Query(gt=0),before:int|None=Query(None,gt=0),db:Session=Depends(get_db)):
    me=guard(db,request,response,room_id)
    rate_limit(f"profile-records:{me.id}",45,60)
    return own_records(db,room_id,me.id,before)

@admin_router.get("/{identity_id}")
def admin_read(identity_id:int,response:Response,db:Session=Depends(get_db)):
    me=db.get(ChatIdentity,identity_id)
    if not me:raise HTTPException(404,"成员不存在")
    response.headers["Cache-Control"]="private, no-store"
    return profile_data(db,me)

@admin_router.patch("/{identity_id}")
async def admin_edit(identity_id:int,body:BadgeEdit,response:Response,db:Session=Depends(get_db)):
    me=db.get(ChatIdentity,identity_id)
    if not me:raise HTTPException(404,"成员不存在")
    p=profile_row(db,me.id,True)
    if body.badge is not None:p.badge=_clean(body.badge,24,True) if body.badge.strip() else ""
    if body.badge_color is not None:p.badge_color=body.badge_color
    if body.clear_status:p.status=""
    if body.clear_bio:p.bio=""
    commit(db)
    response.headers["Cache-Control"]="private, no-store"
    result=profile_data(db,me)
    from app.models.chat_members import ChatRoomParticipant
    rooms=[r[0] for r in db.query(ChatRoomParticipant.room_id).filter_by(identity_id=me.id,listed=True)]
    rooms=[rid for rid in rooms if profile_room_allowed(db,me,rid)]
    public={k:result[k] for k in ("status","bio","availability","badge","badge_color","website_url")}
    await chat_hub.update_profile(result["identity"],public,rooms)
    return result
