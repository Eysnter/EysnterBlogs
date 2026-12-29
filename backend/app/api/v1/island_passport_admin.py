"""Owner-only passport role administration with no public credential fields."""
from typing import Literal
from fastapi import APIRouter,Depends,HTTPException,Query,Response
from pydantic import BaseModel,ConfigDict,Field,StrictBool,StrictInt
from sqlalchemy import case
from sqlalchemy.orm import Session
from app.api.deps import get_current_active_superuser,get_db
from app.models.user import User
from app.models.chat import ChatIdentity,ChatRoom
from app.models.chat_account import ChatMemberAccount
from app.models.chat_guest import ChatVerifiedGuest
from app.models.island_passport_rbac import IslandPassportAudit
from app.services import island_passport_rbac as svc
router=APIRouter(prefix="/api/v1/island-passports/admin",dependencies=[Depends(get_current_active_superuser)])

class Grant(BaseModel):
    model_config=ConfigDict(extra="forbid")
    role:Literal["chat_moderator","comment_moderator","content_editor"]
    scope:str=Field(min_length=1,max_length=32)

class AuthorizationPatch(BaseModel):
    model_config=ConfigDict(extra="forbid")
    revision:StrictInt=Field(ge=0,le=2147483645)
    verified_badge:StrictBool
    grants:list[Grant]=Field(max_length=20)
    reason:str=Field(min_length=1,max_length=200)

def no_store(response:Response):
    response.headers["Cache-Control"]="private, no-store, max-age=0"
    response.headers["Referrer-Policy"]="no-referrer"

def row(db,identity):
    state=svc.state_for(db,identity.id)
    effective=svc.public_identity_authorization(db,identity)
    return {"id":identity.id,"public_id":identity.public_id,"nickname":identity.nickname,"source":identity.source,
        "kind":effective["kind"],"active":bool(identity.is_active and (identity.role!="member" or effective["kind"]=="resident") and (identity.role!="admin" or effective["kind"]=="owner")),"revision":state.revision if state else 0,
        **svc.snapshot(state),"capabilities":sorted({v["name"] for v in effective["capabilities"]})}

def detail(db,identity):
    entries=db.query(IslandPassportAudit).filter_by(target_type="passport",target_id=identity.id).order_by(IslandPassportAudit.id.desc()).limit(20).all()
    return {**row(db,identity),"audits":[{"id":a.id,"actor_admin_id":a.actor_admin_id,"before":a.before,"after":a.after,"reason":a.reason,"created_at":a.created_at.isoformat()} for a in entries]}

@router.get("/")
def identities(response:Response,db:Session=Depends(get_db),page:int=Query(1,ge=1,le=100000),size:int=Query(25,ge=1,le=100),q:str=Query("",max_length=80),kind:Literal["","guest","email_verified","resident","owner"]=""):
    no_store(response)
    rows=db.query(ChatIdentity).outerjoin(User,User.id==ChatIdentity.admin_user_id).outerjoin(ChatMemberAccount,ChatMemberAccount.identity_id==ChatIdentity.id).outerjoin(ChatVerifiedGuest,ChatVerifiedGuest.identity_id==ChatIdentity.id)
    kind_expr=case(( (ChatIdentity.role=="admin") & User.is_active.is_(True)&User.is_superuser.is_(True),"owner"),((ChatIdentity.role=="member")&ChatMemberAccount.is_active.is_(True),"resident"),((ChatIdentity.role=="guest")&ChatVerifiedGuest.id.is_not(None),"email_verified"),else_="guest")
    if kind:rows=rows.filter(kind_expr==kind)
    if q.strip():
        term=q.strip()
        rows=rows.filter(ChatIdentity.nickname.contains(term,autoescape=True)|ChatIdentity.public_id.contains(term,autoescape=True))
    total=rows.count();items=rows.order_by(ChatIdentity.id.desc()).offset((page-1)*size).limit(size).all()
    rooms=db.query(ChatRoom).filter(ChatRoom.is_public.is_(True),ChatRoom.is_active.is_(True)).order_by(ChatRoom.id).limit(500).all()
    return {"items":[row(db,i) for i in items],"total":total,"page":page,"size":size,"available_roles":svc.AVAILABLE_ROLES,"rooms":[{"id":r.id,"title":r.title} for r in rooms]}

@router.get("/{identity_id}")
def read(identity_id:int,response:Response,db:Session=Depends(get_db)):
    no_store(response);identity=db.get(ChatIdentity,identity_id)
    if not identity:raise HTTPException(404,"岛民身份不存在")
    return detail(db,identity)

@router.patch("/{identity_id}/authorization")
def update(identity_id:int,body:AuthorizationPatch,response:Response,db:Session=Depends(get_db),actor:User=Depends(get_current_active_superuser)):
    no_store(response)
    identity=svc.admin_set_authorization(db,actor.id,identity_id,body.revision,body.verified_badge,[g.model_dump() for g in body.grants],body.reason)
    return detail(db,identity)
