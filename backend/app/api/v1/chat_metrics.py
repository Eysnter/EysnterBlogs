"""Administrator-only read-only process observability."""
from fastapi import APIRouter,Depends,Response,HTTPException
from sqlalchemy.orm import Session
from app.api.deps import get_db,get_current_active_superuser
from app.models.user import User
from app.services.chat_service import chat_hub
from app.services.chat_metrics import snapshot

router=APIRouter()

@router.get("/metrics")
def metrics(response:Response,db:Session=Depends(get_db),user:User=Depends(get_current_active_superuser)):
    if not user.is_active:raise HTTPException(403,"管理员账号不可用")
    response.headers["Cache-Control"]="private, no-store"
    return snapshot(db,chat_hub)
