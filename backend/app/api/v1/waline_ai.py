"""Privileged review UI, secret-authenticated Waline hooks, read-only public labels."""
from __future__ import annotations
import hmac
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy.orm import Session
from app.api.deps import get_current_active_superuser, get_db
from app.models.waline_ai import WalineAITask
from app.services import waline_ai as svc

admin_router = APIRouter(prefix="/api/v1/waline-ai/admin", dependencies=[Depends(get_current_active_superuser)])
public_router = APIRouter(prefix="/public/waline-ai")
internal_router = APIRouter(prefix="/internal/waline-ai", include_in_schema=False)


class UpdateSettings(BaseModel):
    model_config = ConfigDict(strict=True,extra="forbid")
    enabled: bool = False
    consent: bool = False
    provider: Literal["glm","deepseek"] = "glm"
    model: str = Field(default="",max_length=100)
    daily_limit: int = Field(default=20,ge=1,le=100)
    revision: int | None = Field(default=None,ge=1)


class HookInput(BaseModel):
    model_config = ConfigDict(strict=True,extra="forbid")
    id: str = Field(min_length=1,max_length=80)
    path: str = Field(min_length=1,max_length=700)
    content: str = Field(max_length=svc.MAX_SOURCE)


class RemoveInput(BaseModel):
    model_config = ConfigDict(strict=True,extra="forbid")
    id: str = Field(min_length=1,max_length=80)


class ReviewInput(BaseModel):
    model_config = ConfigDict(strict=True,extra="forbid")
    action: Literal["approve","reject"]
    revision: int = Field(ge=1)


def no_store(response: Response):
    response.headers["Cache-Control"] = "private, no-store, max-age=0"
    response.headers["Referrer-Policy"] = "no-referrer"


async def hook_json(request: Request, schema: type[BaseModel]):
    # Check shared secret *before* accepting or parsing a bounded request body.
    env=svc.hook_env()
    supplied=request.headers.get("x-eysnter-waline-hook","")
    if not env or len(supplied)>512 or not hmac.compare_digest(supplied.encode(),env[1].encode()):
        raise HTTPException(403, "Invalid hook credentials")
    body=bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body)>svc.MAX_SOURCE*6+3000:
            raise HTTPException(413,"Hook payload too large")
    try:
        result=schema.model_validate_json(body)
    except ValidationError:
        raise HTTPException(422,"Invalid hook payload") from None
    if not svc.valid_id(result.id):
        raise HTTPException(422,"Invalid comment ID")
    return result


@internal_router.post("/enqueue")
async def enqueue(request: Request, response: Response, db: Session=Depends(get_db)):
    no_store(response)
    payload=await hook_json(request,HookInput)
    if not svc.valid_path(payload.path):
        raise HTTPException(422,"Invalid comment path")
    return {"status":svc.enqueue(db,payload.id,payload.path,payload.content)}


@internal_router.post("/remove")
async def remove(request: Request, response: Response, db: Session=Depends(get_db)):
    no_store(response)
    payload=await hook_json(request,RemoveInput)
    svc.get_config(db,True)
    row=db.query(WalineAITask).filter_by(comment_id=payload.id).with_for_update().first()
    if row:
        svc.clear_task(row,"removed")
    db.commit()
    return {"status":"removed"}


def settings_json(row):
    return {"enabled":row.enabled,"provider":row.provider,"model":row.model,"daily_limit":row.daily_limit,
            "revision":row.revision,"daily_requests":svc.budget_used(row),
            "provider_available":svc.available_provider(row),"hook_configured":bool(svc.hook_env())}


@admin_router.get("/settings")
def get_settings(response: Response, db: Session=Depends(get_db)):
    no_store(response)
    return settings_json(svc.get_config(db))


@admin_router.patch("/settings")
def update_settings(payload: UpdateSettings,response: Response,db:Session=Depends(get_db)):
    no_store(response)
    row=svc.get_config(db,True)
    if payload.revision is not None and payload.revision != row.revision:
        raise HTTPException(409,"设置已经被更新，请刷新")
    if payload.enabled and (not payload.consent or not svc.hook_env()):
        raise HTTPException(422,"启用需要确认公开评论 AI 数据处理及本地连接已经配置")
    if payload.enabled and not svc.available_provider(payload):
        raise HTTPException(422,"所选 AI 模型暂不可用")
    row.enabled=payload.enabled
    row.provider=payload.provider
    row.model=payload.model
    row.daily_limit=payload.daily_limit
    row.revision+=1
    if not row.enabled:
        for task in db.query(WalineAITask).filter(WalineAITask.status.in_(("queued","running"))).with_for_update():
            svc.clear_task(task,"removed")
    db.commit()
    return settings_json(row)


def task_json(row):
    return {"task_id":row.id,"id":row.comment_id,"path":row.path,"status":row.status,"revision":row.revision,
            "risk":row.risk,"emotions":row.emotions,"intents":row.intents,"reply":row.reply,
            "excerpt":row.prompt if row.status=="review" else None,"updated_at":row.updated_at.isoformat()+"Z"}


@admin_router.get("/tasks")
def tasks(response:Response, status: Literal["review","queued","running","approved","rejected","failed","removed","all"]="review",
          page:int=Query(default=1,ge=1,le=10000),db:Session=Depends(get_db)):
    no_store(response)
    q=db.query(WalineAITask)
    if status!="all":
        q=q.filter_by(status=status)
    count=q.count()
    return {"items":[task_json(row) for row in q.order_by(WalineAITask.updated_at.desc(),WalineAITask.id.desc()).offset((page-1)*30).limit(30)],"total":count,"page":page}


@admin_router.post("/tasks/{task_id}/review")
async def review(task_id:int,payload:ReviewInput,response:Response,db:Session=Depends(get_db)):
    no_store(response)
    cfg=svc.get_config(db,True)
    row=db.get(WalineAITask,task_id,with_for_update=True)
    if not row:
        raise HTTPException(404,"任务不存在")
    if payload.revision!=row.revision or row.status not in ("review","approved"):
        raise HTTPException(409,"任务已更新，请刷新")
    if payload.action=="reject":
        svc.clear_task(row,"rejected")
        db.commit()
        return task_json(row)
    if not cfg.enabled or row.status!="review":
        raise HTTPException(409,"先启用 AI，且仅能批准待审核任务")
    cid,path,hashed,rev,config_rev=row.comment_id,row.path,row.source_hash,row.revision,cfg.revision
    db.commit()
    visible=await svc.visible_comments(path,[cid])
    if cid not in visible or svc.fingerprint(visible[cid])!=hashed:
        raise HTTPException(409,"原评论已经变更、隐藏或无法核验")
    cfg=svc.get_config(db,True)
    row=db.get(WalineAITask,task_id,with_for_update=True)
    if not cfg.enabled or cfg.revision!=config_rev or not row or row.revision!=rev or row.status!="review":
        raise HTTPException(409,"任务已更新，请刷新")
    row.prompt=None
    row.status="approved"
    row.revision+=1
    db.commit()
    return task_json(row)


@public_router.get("/labels")
async def public_labels(response:Response,request:Request,path:str=Query(min_length=1,max_length=700),db:Session=Depends(get_db)):
    no_store(response)
    if not svc.valid_path(path):
        raise HTTPException(422,"Invalid comment path")
    from app.services.chat_service import ChatError, rate_limit
    try:
        rate_limit("waline-ai-labels:"+(request.client.host if request.client else ""),60,60)
    except ChatError:
        raise HTTPException(429,"Too many requests") from None
    cfg=svc.get_config(db)
    if not cfg.enabled or not svc.hook_env():
        return {"items":[]}
    rows=db.query(WalineAITask).filter_by(path=path,status="approved").order_by(WalineAITask.updated_at.desc()).limit(100).all()
    snapshot=[(r.comment_id,r.source_hash,r.emotions,r.intents,r.reply,r.revision) for r in rows if r.path==path]
    db.commit()
    if not snapshot:
        return {"items":[]}
    visible=await svc.visible_comments(path,[r[0] for r in snapshot])
    # A stale hook, hidden ancestor or unavailable Waline never leaks labels/replies.
    if not svc.get_config(db).enabled:
        return {"items":[]}
    current={(r.comment_id,r.revision) for r in db.query(WalineAITask).filter(WalineAITask.comment_id.in_(list(visible)),WalineAITask.status=="approved").all() if r.path==path}
    return {"items":[{"id":cid,"emotions":emotions,"intents":intents,"reply":reply}
        for cid,hashed,emotions,intents,reply,rev in snapshot if (cid,rev) in current and cid in visible and svc.fingerprint(visible[cid])==hashed]}
