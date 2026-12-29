"""Phase 03 API contracts: isolated application routes and SQL state."""
from app.api.deps import get_current_active_superuser
from fastapi.routing import APIRoute
from main import app
from tests.test_admin_management_audit import isolated_admin


def test_main_has_new_admin_routes_and_public_boundaries():
    paths = app.openapi()["paths"]
    for path in ("/api/v1/comments", "/api/v1/bills", "/api/v1/changelogs"):
        assert path in paths
        assert paths[path]["get"].get("security")
    assert "/public/comments" in paths
    assert "/articles" in paths
    assert paths["/api/v1/md-files/public"]["get"].get("security")
    for path in ("/api/v1/games/", "/api/v1/links/random"):
        assert path in paths
        assert not paths[path]["get"].get("security")


def test_partition_keeps_brand_and_rejects_stale_revision(isolated_admin):
    c,_,_=isolated_admin
    assert c.post("/site-config/",json={"site_name":"fixture","is_active":True,"appearance_settings":{"island":{"x":1},"admin":{"brandName":"old"}}}).status_code==200
    first=c.get("/site-config/appearance").json()
    rev=first["revision"]
    assert c.put("/site-config/admin-branding",json={"brandName":"new"}).status_code==200
    assert c.put("/site-config/admin-ui",json={"patch":{"bgMode":"gradient"}}).status_code==200
    response=c.put("/site-config/appearance",json={"settings":{"island":{"x":2},"admin":{"brandName":"old"},"adminUi":{"bgMode":"default"}},"expected_revision":rev})
    assert response.status_code==200,response.text
    assert response.json()["settings"]["admin"]["brandName"]=="new"
    assert response.json()["settings"]["adminUi"]["bgMode"]=="gradient"
    assert c.put("/site-config/appearance",json={"settings":{"island":{"x":3}},"expected_revision":rev}).status_code==409
    next_rev=response.json()["revision"]
    result=c.patch("/site-config/appearance",json={"patch":{"theme":{"defaultMode":"dark"}},"expected_revision":next_rev})
    assert result.status_code==200,result.text
    assert result.json()["settings"]["island"]["x"]==2
    assert result.json()["settings"]["admin"]["brandName"]=="new"


def test_generic_legacy_payload_does_not_replace_brand(isolated_admin):
    c,_,_=isolated_admin
    r=c.post("/site-config/",json={"site_name":"fixture","is_active":True,"appearance_settings":{"admin":{"brandName":"current"},"island":{"x":1}}})
    id=r.json()["id"]
    r=c.put(f"/site-config/{id}",json={"appearance_settings":{"admin":{"brandName":"stale"},"island":{"x":2}}})
    assert r.status_code==200,r.text
    assert r.json()["appearance_settings"]["admin"]["brandName"]=="current"

def test_schema_bootstrap_empty_only_and_preserves_existing(tmp_path):
    from sqlalchemy import create_engine, inspect, text
    from app.services.schema_prepare import bootstrap_empty, assert_schema
    from pytest import raises
    eng=create_engine(f"sqlite:///{tmp_path/'fresh.sqlite'}")
    bootstrap_empty(eng)
    assert_schema(eng)
    with eng.begin() as con:
        con.execute(text("INSERT INTO users (username,email,hashed_password,is_active,is_superuser,created_at,updated_at) VALUES ('fixture','fixture@example.invalid','not-a-real-password',1,0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)"))
    with raises(RuntimeError,match="not empty"):
        bootstrap_empty(eng)
    with eng.connect() as con:
        assert con.execute(text("SELECT username FROM users")).scalar_one()=="fixture"
    assert inspect(eng).has_table("island_passports")
    eng.dispose()
def test_existing_revision_upgrade_adds_consent_without_data_loss(tmp_path):
    from sqlalchemy import create_engine, text, inspect
    from app.services.schema_prepare import bootstrap_empty, upgrade_existing, assert_schema
    eng=create_engine(f"sqlite:///{tmp_path/'upgrade.sqlite'}")
    bootstrap_empty(eng)
    with eng.begin() as con:
        con.execute(text("INSERT INTO chat_room_participants (room_id,identity_id,listed,public_listed,choice_made,activity_day) VALUES (1,2,1,0,1,'2026-01-02')"))
        con.execute(text("ALTER TABLE chat_room_participants DROP COLUMN public_listed"))
        con.execute(text("UPDATE alembic_version SET version_num='f5a82c7d0e1e'"))
    upgrade_existing(eng)
    assert_schema(eng)
    with eng.connect() as con:
        assert tuple(con.execute(text("SELECT listed,public_listed,choice_made FROM chat_room_participants")).one())==(1,0,1)
    eng.dispose()


def test_real_entrypoint_permissions_match(isolated_admin):
    from app.core.database import get_db
    from app.core.security import get_password_hash
    from app.services.auth import AuthService
    from app.models.user import User
    from app.models.refresh_session import RefreshSession
    from sqlalchemy import inspect
    from fastapi.testclient import TestClient
    from blog_api import app as deployed
    c,Session,_=isolated_admin
    eng=Session.kw["bind"]
    User.__table__.create(eng,checkfirst=True)
    RefreshSession.__table__.create(eng,checkfirst=True)
    with Session.begin() as db:
        member=User(username="fixture-member",email="fixture@example.invalid",hashed_password=get_password_hash("long-test-password"),is_active=True,is_superuser=False)
        owner=User(username="fixture-owner",email="owner@example.invalid",hashed_password=get_password_hash("long-test-password"),is_active=True,is_superuser=True)
        db.add_all([member,owner]);db.flush()
        def headers(user):
            refresh=AuthService.issue_refresh_token(db,user)
            return {"Authorization":"Bearer "+AuthService.issue_access_token(user,refresh)}
        normal,admin=headers(member),headers(owner)
    def db_override():
        with Session() as db:yield db
    for entry in (app,deployed):
        previous=entry.dependency_overrides.copy()
        try:
            entry.dependency_overrides[get_db]=db_override
            client=TestClient(entry)
            for path in ("/api/v1/comments","/api/v1/bills","/api/v1/changelogs","/api/v1/md-files/public","/api/v1/diaries/manage"):
                assert client.get(path).status_code==401,path
                assert client.get(path,headers=normal).status_code==403,path
            assert client.get("/api/v1/comments",headers=admin).status_code==200
            assert client.get("/api/v1/links/random").status_code==200
            assert client.get("/api/v1/links/999999").status_code==401
            assert client.get("/api/v1/links/999999",headers=admin).status_code==404
            assert client.get("/api/v1/site-config/public").status_code in {200,404}
            client.close()
        finally:
            entry.dependency_overrides.clear()
            entry.dependency_overrides.update(previous)
def test_schema_adoption_refuses_incomplete_and_verifies_complete(tmp_path):
    from sqlalchemy import create_engine,text
    from app.services.schema_prepare import bootstrap_empty,adopt_verified_existing,assert_schema
    from pytest import raises
    eng=create_engine(f"sqlite:///{tmp_path/'adopt.sqlite'}")
    with eng.begin() as con:con.execute(text("CREATE TABLE unrelated(id INTEGER PRIMARY KEY)"))
    with raises(RuntimeError,match="Schema not ready"):
        adopt_verified_existing(eng)
    with eng.begin() as con:con.execute(text("DROP TABLE unrelated"))
    bootstrap_empty(eng)
    with eng.begin() as con:con.execute(text("DROP TABLE alembic_version"))
    adopt_verified_existing(eng)
    assert_schema(eng)
    with raises(RuntimeError,match="already"):
        adopt_verified_existing(eng)
    eng.dispose()


def test_production_lifespan_does_not_execute_ddl(tmp_path,monkeypatch):
    import asyncio
    from sqlalchemy import create_engine,event
    from unittest.mock import AsyncMock
    from app.services.schema_prepare import bootstrap_empty
    from app.core.config import settings
    from blog_api import app as deployed
    import blog_api
    eng=create_engine(f"sqlite:///{tmp_path/'runtime.sqlite'}")
    bootstrap_empty(eng)
    seen=[]
    def ddl_guard(connection,cursor,statement,parameters,context,executemany):
        if statement.lstrip().upper().startswith(("CREATE ","ALTER ","DROP ")):
            seen.append(statement)
            raise AssertionError("Production runtime must not execute DDL")
    event.listen(eng,"before_cursor_execute",ddl_guard)
    monkeypatch.setattr(blog_api,"engine",eng)
    monkeypatch.setattr(settings,"ENVIRONMENT","production")
    monkeypatch.setattr(blog_api,"register_all_tasks",lambda scheduler:None)
    monkeypatch.setattr(blog_api.scheduler,"start",AsyncMock())
    monkeypatch.setattr(blog_api.scheduler,"stop",AsyncMock())
    for name in ("CHAT_MATRIX_ACCESS_TOKEN","CHAT_MATRIX_ALLOWED_HOST","WALINE_AI_HOOK_SECRET"):
        monkeypatch.delenv(name,raising=False)
    async def exercise():
        async with blog_api.lifespan(deployed):pass
    asyncio.run(exercise())
    assert not seen
    eng.dispose()
