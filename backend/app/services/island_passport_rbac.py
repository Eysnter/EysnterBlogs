"""Fail-closed public community permissions, never CMS administrator credentials."""
from __future__ import annotations
import re
from fastapi import HTTPException
from sqlalchemy import inspect,or_
from datetime import datetime
from sqlalchemy.orm import Session
from app.models.user import User
from app.models.chat import ChatIdentity,ChatRoom,ChatModeration
from app.models.chat_guest import ChatVerifiedGuest
from app.models.chat_account import ChatMemberAccount
from app.models.island_passport_rbac import IslandPassportAuthorization,IslandPassportAudit
ROOM_SCOPE=re.compile(r"room:([1-9][0-9]{0,9})")
AVAILABLE_ROLES=[
 {"role":"chat_moderator","enabled":True,"scope_kind":"room","capabilities":["chat.retract"],"reason":""},
 {"role":"comment_moderator","enabled":False,"scope_kind":"comment","capabilities":[],"reason":"Waline尚无已验证的独立最小权限桥接；不委派站主管理凭据。"},
 {"role":"content_editor","enabled":False,"scope_kind":"content","capabilities":[],"reason":"尚无独立受限内容编辑接口；不能以岛民身份登录管理后台。"},
]

def _active_owner(db:Session,identity:ChatIdentity)->bool:
    if identity.role!="admin" or not identity.admin_user_id:return False
    user=db.get(User,identity.admin_user_id,populate_existing=True)
    return bool(user and user.is_active and user.is_superuser)

def identity_kind(db:Session,identity:ChatIdentity)->str:
    if _active_owner(db,identity):return "owner"
    if identity.role=="member":
        if db.query(ChatMemberAccount.id).filter_by(identity_id=identity.id,is_active=True).first():return "resident"
    if identity.role=="guest" and db.query(ChatVerifiedGuest.id).filter_by(identity_id=identity.id).first():return "email_verified"
    return "guest"

def _grant_room(scope:str)->int|None:
    match=ROOM_SCOPE.fullmatch(scope or "")
    return int(match.group(1)) if match else None

def _room_valid(db:Session,room_id:int)->bool:
    return bool(db.query(ChatRoom.id).filter(ChatRoom.id==room_id,ChatRoom.is_active.is_(True),ChatRoom.is_public.is_(True)).first())

def state_for(db:Session,identity_id:int,lock:bool=False):
    q=db.query(IslandPassportAuthorization).filter_by(identity_id=identity_id)
    return q.populate_existing().with_for_update().first() if lock else q.first()

def snapshot(state):
    return {"verified_badge":bool(state and state.verified_badge),"grants":list(state.grants or []) if state else []}

def _public_authz_available(db):
    # Existing separately-created chat-only test fixtures and pre-migration
    # installations never acquire any delegated capability.
    return inspect(db.connection()).has_table(IslandPassportAuthorization.__tablename__)

def public_identity_authorization(db:Session,identity:ChatIdentity):
    kind=identity_kind(db,identity)
    if not identity.is_active or identity.admin_user_id is not None or identity.source!="local" or kind not in {"resident","email_verified"} or not _public_authz_available(db):
        return {"kind":kind,"verified_badge":False,"roles":[],"capabilities":[]}
    state=state_for(db,identity.id)
    caps=[]
    for grant in (state.grants or []) if state else []:
        if not isinstance(grant,dict) or grant.get("role")!="chat_moderator":continue
        scope=grant.get("scope","")
        room_id=_grant_room(scope) if isinstance(scope,str) else None
        if room_id is not None and _room_valid(db,room_id) and not _restricted(db,identity.id,room_id):caps.append({"name":"chat.retract","scope":scope})
    return {"kind":kind,"verified_badge":bool(state and state.verified_badge),"roles":["chat_moderator"] if caps else [],"capabilities":caps}

def _restricted(db:Session,identity_id:int,room_id:int)->bool:
    return bool(db.query(ChatModeration.id).filter(ChatModeration.identity_id==identity_id,ChatModeration.is_active.is_(True),ChatModeration.kind.in_(("ban","mute")),or_(ChatModeration.room_id.is_(None),ChatModeration.room_id==room_id),or_(ChatModeration.expires_at.is_(None),ChatModeration.expires_at>datetime.utcnow())).first())

def can_chat_moderate(db:Session,identity:ChatIdentity,room:ChatRoom,target:ChatIdentity|None)->bool:
    # A scoped public moderator cannot touch a private room, unknown author,
    # admin/owner identity, or an inactive identity, and does not become admin.
    if not identity or not room or not room.is_public or not room.is_active or not target or target.role=="admin" or target.admin_user_id is not None:
        return False
    if not _public_authz_available(db):return False
    # Use the same identity -> authorization lock order as revocation. A
    # delegated action and a concurrent revoke are serialized in one transaction.
    actor=db.query(ChatIdentity).filter(ChatIdentity.id==identity.id).populate_existing().with_for_update().first()
    if not actor or not actor.is_active or actor.source!="local" or actor.admin_user_id is not None or identity_kind(db,actor) not in {"resident","email_verified"}:
        return False
    state=state_for(db,actor.id,True)
    current_room=db.query(ChatRoom).filter(ChatRoom.id==room.id).populate_existing().with_for_update().first()
    if not state or not current_room or not current_room.is_public or not current_room.is_active or _restricted(db,actor.id,room.id):
        return False
    return {"role":"chat_moderator","scope":f"room:{room.id}"} in (state.grants or [])

def _lock_owner(db:Session,actor_id:int):
    actor=db.query(User).filter(User.id==actor_id).populate_existing().with_for_update().first()
    if not actor or not actor.is_active or not actor.is_superuser:raise HTTPException(403,"只有当前有效站主可修改岛民权限")
    return actor

def admin_set_authorization(db:Session,actor_id:int,identity_id:int,revision:int,verified_badge:bool,grants:list[dict],reason:str):
    _lock_owner(db,actor_id)
    identity=db.query(ChatIdentity).filter(ChatIdentity.id==identity_id).populate_existing().with_for_update().first()
    if not identity:raise HTTPException(404,"岛民身份不存在")
    if identity.role=="admin" or identity.admin_user_id is not None:raise HTTPException(403,"站主身份来自独立管理会话，不可通过通行证更改")
    reason=reason.strip()
    if not reason or len(reason)>200:raise HTTPException(422,"请输入1至200字符的授权理由")
    kind=identity_kind(db,identity)
    if (verified_badge or grants) and (not identity.is_active or identity.source!="local" or kind not in {"resident","email_verified"}):raise HTTPException(403,"仅已验证的有效岛民身份可获得认证或授权")
    if not isinstance(grants,list) or len(grants)>20:raise HTTPException(422,"最多20项房间授权")
    normalized=[];seen=set()
    for grant in grants:
        if not isinstance(grant,dict) or set(grant)!={"role","scope"}:raise HTTPException(422,"无效授权字段")
        if grant["role"]!="chat_moderator":raise HTTPException(422,"该角色当前不可授权")
        scope=grant["scope"]
        room_id=_grant_room(scope) if isinstance(scope,str) else None
        if room_id is None or not _room_valid(db,room_id):raise HTTPException(422,"仅可授予具体有效公开茶室的版主权限")
        if scope in seen:raise HTTPException(422,"重复茶室授权")
        seen.add(scope);normalized.append({"role":"chat_moderator","scope":scope})
    normalized.sort(key=lambda g:int(g["scope"].split(":")[1]))
    state=state_for(db,identity_id,True)
    if revision!=(state.revision if state else 0):raise HTTPException(409,"授权已变化，请刷新后重试")
    before=snapshot(state);after={"verified_badge":verified_badge,"grants":normalized}
    if before==after:return identity
    if state is None:
        state=IslandPassportAuthorization(identity_id=identity_id,revision=0)
        db.add(state)
    state.verified_badge=verified_badge;state.grants=normalized;state.revision=revision+1
    db.add(IslandPassportAudit(actor_admin_id=actor_id,target_type="passport",target_id=identity_id,before=before,after=after,reason=reason))
    db.commit();db.refresh(identity)
    return identity
