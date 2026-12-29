"""Waline AI extension: isolated fixture, never a live provider or blog DB."""
import asyncio
from unittest.mock import AsyncMock, patch
from fastapi import FastAPI, HTTPException, Request
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.api.deps import get_current_active_superuser, get_db
from app.core.database import engine as app_engine
from app.api.v1 import waline_ai as api
from app.models.waline_ai import ensure_waline_ai_schema
from app.services import waline_ai as svc

HOOK = {"x-eysnter-waline-hook":"x"*48}
ADMIN = {"authorization":"Bearer fixture"}
CFG = "/api/v1/waline-ai/admin"
PATH = "/guestbook/"
PAYLOAD = {"id":"123","path":PATH,"content":"<p>Nice work! test@example.com 13812345678 <a href='https://invalid.test'>link</a></p>"}
RESULT = '{"emotions":["欣喜"],"intents":["表达感谢"],"reply":"谢谢你的鼓励！","risk":"normal"}'

def test_waline_ai_flow(monkeypatch):
    engine = create_engine("sqlite://",poolclass=StaticPool,connect_args={"check_same_thread":False})
    ensure_waline_ai_schema(engine)
    Session = sessionmaker(bind=engine)
    app = FastAPI()
    app.include_router(api.admin_router)
    app.include_router(api.public_router)
    app.include_router(api.internal_router)
    def override_db():
        with Session() as db:
            yield db
    def only_admin(request: Request):
        if request.headers.get("authorization") != ADMIN["authorization"]:
            raise HTTPException(401)
    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_active_superuser] = only_admin
    monkeypatch.setenv("WALINE_AI_HOOK_SECRET","x"*48)
    monkeypatch.setenv("WALINE_INTERNAL_ORIGIN","http://127.0.0.1:18390")
    monkeypatch.setattr(svc,"available_provider",lambda cfg: True)
    provider = AsyncMock(return_value=RESULT)
    monkeypatch.setattr(svc,"run_provider",provider)
    visibility = AsyncMock(return_value={"123":PAYLOAD["content"]})
    monkeypatch.setattr(svc,"visible_comments",visibility)
    with patch.object(app_engine,"connect",side_effect=AssertionError("operator DB forbidden")), TestClient(app) as client:
        assert client.get(CFG+"/settings").status_code == 401
        assert client.get(CFG+"/settings",headers=ADMIN).json()["enabled"] is False
        assert client.post("/internal/waline-ai/enqueue",json=PAYLOAD).status_code == 403
        assert client.post("/internal/waline-ai/enqueue",headers=HOOK,json=PAYLOAD).json()["status"]=="disabled"
        assert client.patch(CFG+"/settings",headers=ADMIN,json={"enabled":True,"consent":False}).status_code==422
        assert client.patch(CFG+"/settings",headers=ADMIN,json={"enabled":True,"consent":True,"daily_limit":1}).status_code==200
        assert client.post("/internal/waline-ai/enqueue",headers=HOOK,json=PAYLOAD).json()["status"]=="queued"
        assert client.post("/internal/waline-ai/enqueue",headers=HOOK,json=PAYLOAD).json()["status"]=="duplicate"
        assert client.get("/public/waline-ai/labels",params={"path":PATH}).json()=={"items":[]}
        asyncio.run(svc.process_one(engine))
        provider.assert_awaited_once()
        prompt = provider.call_args.args[1]
        assert "test@example.com" not in prompt and "13812345678" not in prompt and "invalid.test" not in prompt
        assert client.get("/public/waline-ai/labels",params={"path":PATH}).json()=={"items":[]}
        task = client.get(CFG+"/tasks",headers=ADMIN).json()["items"][0]
        assert task["status"]=="review" and task["risk"]=="normal"
        assert client.post(CFG+"/tasks/"+str(task["task_id"])+"/review",headers=ADMIN,json={"action":"approve","revision":task["revision"]}).status_code==200
        assert client.get("/public/waline-ai/labels",params={"path":PATH}).json()=={"items":[{"id":"123","emotions":["欣喜"],"intents":["表达感谢"],"reply":"谢谢你的鼓励！"}]}
        visibility.return_value={}
        assert client.get("/public/waline-ai/labels",params={"path":PATH}).json()=={"items":[]}
        visibility.return_value={"123":"edited after hook delivery failed"}
        assert client.get("/public/waline-ai/labels",params={"path":PATH}).json()=={"items":[]}
        visibility.return_value={"123":PAYLOAD["content"]}
        assert client.post("/internal/waline-ai/remove",headers=HOOK,json={"id":"123"}).status_code==200
        assert client.get("/public/waline-ai/labels",params={"path":PATH}).json()=={"items":[]}
        assert client.post("/internal/waline-ai/enqueue",headers=HOOK,json={**PAYLOAD,"id":"124"}).json()["status"]=="budget"
        assert client.get("/public/waline-ai/labels",params={"path":"https://example.com"}).status_code==422
    engine.dispose()

def test_waline_ai_parser_and_redaction():
    assert svc.parse_model(RESULT)["reply"] == "谢谢你的鼓励！"
    assert svc.parse_model('{"emotions":["秘密"],"intents":["日志"],"risk":"normal","reply":"<script>bad()</script> test@example.com https://invalid.test"}')["emotions"] == []
    assert "@" not in svc.sanitize_comment("<p>test@example.com 13812345678</p>")
    assert "13812345678" not in svc.sanitize_comment("<p>test@example.com 13812345678</p>")
    assert "http" not in svc.sanitize_comment("<img src='https://invalid.test'><p>https://invalid.test</p>")


def test_queue_reconfiguration_does_not_publish_or_replay(monkeypatch):
    from app.models.waline_ai import WalineAITask
    from sqlalchemy.orm import Session
    from datetime import datetime
    import json
    engine=create_engine("sqlite://",poolclass=StaticPool,connect_args={"check_same_thread":False})
    ensure_waline_ai_schema(engine)
    monkeypatch.setenv("WALINE_AI_HOOK_SECRET","y"*48)
    monkeypatch.setenv("WALINE_INTERNAL_ORIGIN","http://127.0.0.1:18390")
    monkeypatch.setattr(svc,"available_provider",lambda cfg: True)
    mock=AsyncMock(return_value={"123":PAYLOAD["content"]})
    monkeypatch.setattr(svc,"visible_comments",mock)
    with Session(engine) as db:
        cfg=svc.get_config(db)
        cfg.enabled=True
        db.commit()
        assert svc.enqueue(db,"123",PATH,PAYLOAD["content"])=="queued"
    async def interrupt_during_call():
        started=asyncio.Event()
        finish=asyncio.Event()
        async def provider(cfg,prompt):
            started.set()
            await finish.wait()
            return RESULT
        monkeypatch.setattr(svc,"run_provider",provider)
        worker=asyncio.create_task(svc.process_one(engine))
        await asyncio.wait_for(started.wait(),timeout=5)
        # No second claim while an existing provider call is running.
        assert not await svc.process_one(engine)
        with Session(engine) as db:
            cfg=svc.get_config(db,True)
            cfg.enabled=False
            cfg.revision+=1
            task=db.query(WalineAITask).one()
            svc.clear_task(task,"removed")
            db.commit()
        finish.set()
        assert await worker
    asyncio.run(interrupt_during_call())
    with Session(engine) as db:
        task=db.query(WalineAITask).one()
        assert task.status=="removed" and task.reply is None and task.prompt is None
        assert svc.budget_used(svc.get_config(db))==1
    assert not asyncio.run(svc.process_one(engine))
    with Session(engine) as db:
        cfg=svc.get_config(db)
        cfg.enabled=True
        db.commit()
        assert svc.enqueue(db,"456",PATH,"temporary comment")=="queued"
    # Hidden before model call: do not export.
    mock.return_value={}
    provider=AsyncMock(return_value=RESULT)
    monkeypatch.setattr(svc,"run_provider",provider)
    assert asyncio.run(svc.process_one(engine))
    provider.assert_not_awaited()
    with Session(engine) as db:
        task=db.query(WalineAITask).filter_by(comment_id="456").one()
        assert task.status=="failed" and task.reply is None and task.prompt is None
    assert not asyncio.run(svc.process_one(engine))
    engine.dispose()

def test_hook_origin_and_strict_path(monkeypatch):
    monkeypatch.setenv("WALINE_AI_HOOK_SECRET","x"*48)
    for origin in ["https://example.net","http://127.0.0.1:18390/path","http://u:pw@localhost:18390",
                   "http://localhost:18390?bad=1","http://localhost"]:
        monkeypatch.setenv("WALINE_INTERNAL_ORIGIN",origin)
        assert svc.hook_env() is None
    monkeypatch.setenv("WALINE_INTERNAL_ORIGIN","http://127.0.0.1:18390")
    assert svc.hook_env()
    for path in ["//invalid.test","/foo/../bar","/foo/%2Fbar","/bad%00","/foo?secret=1","/p\\bad","/foo#anchor"]:
        assert not svc.valid_path(path)
    assert svc.valid_path("/posts/普通文章/")

def test_visibility_contract(monkeypatch):
    import httpx
    monkeypatch.setenv("WALINE_AI_HOOK_SECRET","x"*48)
    monkeypatch.setenv("WALINE_INTERNAL_ORIGIN","http://127.0.0.1:18390")
    real=httpx.AsyncClient
    def respond(request):
        assert str(request.url)=="http://127.0.0.1:18390/internal/ai-check"
        assert request.headers["x-eysnter-waline-hook"]=="x"*48
        return httpx.Response(200,json={"items":[{"id":"123","content":"visible"},{"id":"999","content":"unexpected"},{"id":"456","content":None}]})
    monkeypatch.setattr(svc.httpx,"AsyncClient",lambda **kwargs:real(transport=httpx.MockTransport(respond),**kwargs))
    assert asyncio.run(svc.visible_comments(PATH,["123","456"]))=={"123":"visible"}

