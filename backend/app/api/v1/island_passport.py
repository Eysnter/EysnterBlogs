"""No room or admin-session prerequisite for the existing verified public identity."""
from fastapi import APIRouter,Depends,Request,Response
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.api.v1.chat_public import ChatRoute,validate_origin,actor
from app.schemas.island_passport import PassportEdit,PassportComment
from app.services import island_passport as passport
from app.services.chat_service import rate_limit,chat_hub,check_chat_access,get_room,ChatError
from app.models.chat_members import ChatRoomParticipant

router=APIRouter(prefix="/public/chat/passport",route_class=ChatRoute,dependencies=[Depends(validate_origin)])

def private(response):
    response.headers["Cache-Control"]="private, no-store"

@router.get("/config")
def config(response:Response):
    private(response)
    return {"comment_bridge_enabled":passport.bridge_config() is not None}

@router.get("/me")
def me(request:Request,response:Response,db:Session=Depends(get_db)):
    private(response)
    return passport.passport_data(db,actor(db,request))

@router.patch("/me")
async def edit(body:PassportEdit,request:Request,response:Response,db:Session=Depends(get_db)):
    private(response)
    identity=actor(db,request);rate_limit(f"passport-profile:{identity.id}",12,60)
    result=passport.edit_passport(db,identity,body)
    rooms=[]
    for (rid,) in db.query(ChatRoomParticipant.room_id).filter_by(identity_id=identity.id,listed=True):
        try:check_chat_access(db,identity,get_room(db,rid));rooms.append(rid)
        except ChatError:continue
    public={k:result[k] for k in ("status","bio","availability","badge","badge_color","website_url")}
    await chat_hub.update_profile(result["identity"],public,rooms)
    return result

@router.post("/comment")
def comment(body:PassportComment,request:Request,response:Response,db:Session=Depends(get_db)):
    private(response)
    return passport.submit_comment(db,actor(db,request),body)
