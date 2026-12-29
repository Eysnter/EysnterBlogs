from datetime import timedelta
from uuid import uuid4
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from app.models.chat import ChatIdentity
from app.models.chat_guest import ChatVerifiedGuest
from app.services.chat_service import ensure_chat_schema,utcnow,ChatError
from app.models.chat_profile import ensure_chat_profile_schema
from app.models.island_passport import ensure_passport_schema
from app.services.island_passport import passport_data,edit_passport,animal_for
from app.schemas.island_passport import PassportEdit,PassportComment
import pytest

def fixture_identity(db,role="guest",verified=False):
    n=uuid4();m=ChatIdentity(public_id=str(n),nickname="Alice",role=role,source="local",token_hash=n.hex*2,expires_at=utcnow()+timedelta(days=1))
    db.add(m);db.flush()
    if verified:db.add(ChatVerifiedGuest(identity_id=m.id,email_hash="a"*64))
    db.commit();return m

def test_verified_guest_privacy_and_self_edit():
    engine=create_engine("sqlite://");ensure_chat_schema(engine);ensure_chat_profile_schema(engine);ensure_passport_schema(engine)
    with Session(engine) as db:
        me=fixture_identity(db,verified=True)
        result=passport_data(db,me)
        assert result["verified_email"] and result["kind"]=="verified_guest"
        assert result["identity"]["public_id"]==me.public_id
        assert "email_hash" not in repr(result) and "token_hash" not in repr(result)
        assert result["avatar_animal"]==animal_for(me.public_id)
        changed=edit_passport(db,me,PassportEdit(nickname="New name",website_name="My blog",website_url="https://example.com",avatar_animal="fox"))
        assert changed["identity"]["nickname"]=="New name" and changed["website_name"]=="My blog"
        assert changed["identity"]["avatar_url"]=="/assets/island-passport/avatars/fox.svg"
        assert changed["website_url"]=="https://example.com/"
        assert passport_data(db,me)["avatar_source"]=="animal"
        assert edit_passport(db,me,PassportEdit(website_name=None,website_url=None))["website_url"] is None
        with pytest.raises(ChatError):passport_data(db,fixture_identity(db))
        with pytest.raises(ChatError):passport_data(db,fixture_identity(db,role="admin"))
    engine.dispose()
def test_payloads_no_identity_or_email_injection():
    for body in ({"email":"x@example.com"},{"role":"admin"},{"avatar_animal":"../foo"},{"website_url":"javascript:alert(1)"},{"website_url":"http://localhost:1234"}):
        with pytest.raises(ValueError):PassportEdit.model_validate(body)
    for body in ({"path":"https://evil.invalid","comment":"x"},{"path":"/posts/a/","comment":"x","mail":"abc"},{"path":"/posts/a/","comment":"x","user_id":1},{"path":"/posts/a/","comment":"x","pid":False}):
        with pytest.raises(ValueError):PassportComment.model_validate(body)
def test_real_api_otp_route_cookie_and_signed_comment(monkeypatch):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from sqlalchemy.pool import StaticPool
    from app.core.database import get_db
    from app.api.v1.chat_public import router as chat_router
    from app.api.v1.island_passport import router
    from app.services import chat_guest,island_passport as p
    from app.services.chat_service import _RATE_BUCKETS
    import httpx,json
    engine=create_engine("sqlite://",connect_args={"check_same_thread":False},poolclass=StaticPool)
    ensure_chat_schema(engine);ensure_chat_profile_schema(engine);ensure_passport_schema(engine);_RATE_BUCKETS.clear()
    from app.services.chat_guest_mail_budget import ensure_budget_schema
    ensure_budget_schema(engine)
    app=FastAPI();app.include_router(chat_router);app.include_router(router)
    def dep():
        with Session(engine) as db:yield db
    app.dependency_overrides[get_db]=dep
    # No actual email or network; the exact production endpoint and HTTP client
    # code run with deterministic synthetic transports only.
    config={"key":b"x"*32,"host":"smtp.example.test","port":465,"from":"fixture@example.test","user":"fixture","password":"synthetic"}
    monkeypatch.setattr(chat_guest,"_config",lambda:config)
    mail=[];monkeypatch.setattr(chat_guest,"_send_code",lambda conf,email,code:mail.append((email,code)))
    monkeypatch.setattr(p,"bridge_config",lambda:("http://127.0.0.1:18800","a"*64,"fixture-secret"))
    seen=[]
    real_client=httpx.Client
    def mock(request):
        assert request.url==httpx.URL("http://127.0.0.1:18800/internal/passport-comment")
        assert request.headers["x-eysnter-passport-bridge"]=="fixture-secret"
        body=json.loads(request.content);seen.append(body)
        assert "email" not in repr(body).lower() and "token" not in repr(body).lower()
        assert body["author"]["kind"]=="verified_guest" and body["comment"]["path"]=="/guestbook/"
        return httpx.Response(200,json={"ok":True,"comment_id":32,"status":"waiting","secret":"not returned"})
    monkeypatch.setattr(p.httpx,"Client",lambda **kw:real_client(transport=httpx.MockTransport(mock),**kw))
    origin={"Origin":"http://127.0.0.1:13471"}
    base="/public/chat"
    with TestClient(app) as c:
        assert c.get(base+"/passport/config").json()["comment_bridge_enabled"]
        assert c.get(base+"/passport/me").status_code==401
        old=c.post(base+"/session",json={"nickname":"Unverified"}).json()
        assert c.get(base+"/passport/me",headers={"Authorization":"Bearer "+old["token"]}).status_code==403
        start_response=c.post(base+"/guest/challenge",headers=origin,json={"email":"fictional@example.test"});assert start_response.status_code==200,start_response.text
        start=start_response.json()
        checked=c.post(base+"/guest/verify",headers=origin,json={"challenge_id":start["challenge_id"],"code":mail[0][1],"nickname":"Island guest"})
        assert checked.status_code==200,checked.text
        token=checked.json()["token"];cookie=checked.headers["set-cookie"].split(";")[0]
        h={**origin,"Authorization":"Bearer "+token}
        before=c.get(base+"/passport/me",headers=h);assert before.status_code==200,before.text
        assert before.headers["cache-control"]=="private, no-store"
        public_id=before.json()["identity"]["public_id"]
        r=c.patch(base+"/passport/me",headers=h,json={"nickname":"Paper Rabbit","avatar_animal":"rabbit","website_name":"Island home","website_url":"https://example.com"})
        assert r.status_code==200,r.text
        assert r.json()["identity"]["public_id"]==public_id and r.json()["avatar_animal"]=="rabbit"
        assert c.patch(base+"/passport/me",headers={**h,"Origin":"https://evil.invalid"},json={"nickname":"forgery"}).status_code==403
        r=c.post(base+"/passport/comment",headers=h,json={"path":"/guestbook/","comment":"Hello"})
        assert r.status_code==200,r.text
        assert r.json()=={"ok":True,"comment_id":32,"status":"waiting"}
        assert seen[0]["author"]["nickname"]=="Paper Rabbit" and seen[0]["author"]["public_id"]==public_id
        assert c.post(base+"/passport/comment",headers=h,json={"path":"/guestbook/","comment":"Hello","nick":"impersonation"}).status_code==422
        fresh=c.post(base+"/guest/refresh",headers={**origin,"Cookie":cookie},json={})
        assert fresh.status_code==200,fresh.text
        assert fresh.json()["identity"]["public_id"]==public_id
        assert fresh.json()["identity"]["avatar_url"]=="/assets/island-passport/avatars/rabbit.svg"
        assert c.post(base+"/guest/logout",headers={**origin,"Cookie":cookie},json={}).status_code==200
        assert c.get(base+"/passport/me",headers=h).status_code==401
        assert len(seen)==1
    engine.dispose()

def test_passport_migration_single_head_and_no_backfill():
    from alembic.config import Config
    from alembic.script import ScriptDirectory
    from alembic.migration import MigrationContext
    from alembic.operations import Operations
    from app.models.chat import ChatIdentity
    from sqlalchemy import inspect
    cfg=Config();cfg.set_main_option("script_location","alembic")
    scripts=ScriptDirectory.from_config(cfg);assert len(scripts.get_heads())==1
    assert scripts.get_revision("f5a82c7d0e1c").down_revision=="f5a82c7d0e1b"
    engine=create_engine("sqlite://")
    ChatIdentity.__table__.create(engine)
    with engine.begin() as conn,Operations.context(MigrationContext.configure(conn)):
        rev=scripts.get_revision("f5a82c7d0e1c").module
        rev.upgrade();rev.upgrade()
        assert conn.exec_driver_sql("SELECT COUNT(*) FROM island_passports").scalar()==0
        assert "website_customized" in {x["name"] for x in inspect(conn).get_columns("island_passports")}
    engine.dispose()
