"""Waline login bridge tests, all provider traffic mocked and no live database."""
from datetime import timedelta
import base64
import hashlib
import json
from sqlalchemy.orm import Session
import httpx
from tests.test_chat_core import fixture, headers, url, send, login
from app.models.chat import ChatIdentity, ChatRoom
from app.models.chat_account import ChatMemberAccount, ChatMemberSession
from app.services.chat_service import utcnow

def _b64(value: bytes):
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")

def _token(name,subject=1,alg="HS256"):
    """Syntactically provider-shaped but unsigned fixture; HTTP mock validates."""
    return ".".join((_b64(json.dumps({"alg":alg},separators=(",",":")).encode()),_b64(json.dumps(subject,separators=(",",":")).encode()),_b64(hashlib.sha256(name.encode()).digest())))

def test_waline_rejects_nonprovider_tokens_without_network(fixture,monkeypatch):
    from app.services import chat_waline
    c,e=fixture
    monkeypatch.setenv("WALINE_INTERNAL_ORIGIN","http://127.0.0.1:18390")
    monkeypatch.setenv("WALINE_PUBLIC_URL","/waline")
    called=[]
    def unexpected(*args,**kwargs):
        called.append(True)
        raise AssertionError("Invalid credential must not reach provider")
    monkeypatch.setattr(chat_waline.httpx,"Client",unexpected)
    bad_tokens=[
        _token("native-access",{"exp":123456,"sub":"synthetic","type":"access","uid":1,"sid":"fake"}),
        _token("native-refresh",{"exp":123456,"sub":"synthetic","type":"refresh","jti":"fake"}),
        "eychat_"+"x"*43, "garbage", "x.y."+"z"*43,
        _token("zero",0), _token("negative",-1), _token("string","1"),
        _token("overflow",4294967296), _token("alg",1,"none"), _token("array",[1]),
        _token("float",1.0), _token("boolean",True),
    ]
    for token in bad_tokens:
        assert c.post(url("/account/waline"),json={"token":token}).status_code==401
    assert not called

def test_waline_disabled_by_default(fixture, monkeypatch):
    c,e=fixture
    monkeypatch.delenv("WALINE_INTERNAL_ORIGIN", raising=False)
    monkeypatch.delenv("WALINE_PUBLIC_URL", raising=False)
    assert c.get(url("/account/waline/config")).json()=={"enabled":False,"server_url":None}
    assert c.post(url("/account/waline"),json={"token":"notreal"}).status_code==503

def test_waline_verified_stable_member(fixture,monkeypatch):
    from app.services import chat_waline
    from app.models.chat_account import ChatWalineAccount
    c,e=fixture
    native=c.post(url("/account/register"),json={"username":"existing_member","password":"Existing123!","nickname":"Flower"}).json()
    monkeypatch.setenv("WALINE_INTERNAL_ORIGIN","http://127.0.0.1:18390")
    monkeypatch.setenv("WALINE_PUBLIC_URL","/waline")
    assert c.get(url("/account/waline/config")).json()=={"enabled":True,"server_url":"/waline"}
    guest=login(c,"Flower")
    seen=[]
    def provider(req):
        seen.append(req)
        assert str(req.url)=="http://127.0.0.1:18390/api/token"
        assert not req.headers.get("cookie")
        token=req.headers["authorization"]
        if token=="Bearer "+_token("invalid",1):
            return httpx.Response(200,json={"errno":0,"data":{}})
        if token=="Bearer "+_token("mismatched",9):
            return httpx.Response(200,json={"errno":0,"data":{"objectId":8,"type":"guest"}})
        if token=="Bearer "+_token("blocked",3):
            return httpx.Response(200,json={"errno":0,"data":{"objectId":3,"type":"forbidden","display_name":"Bad"}})
        if token=="Bearer "+_token("redirected",1):
            return httpx.Response(302,headers={"Location":"https://not-the-provider.invalid/"})
        if token=="Bearer "+_token("oversized",1):
            return httpx.Response(200,content=b" "*70000)
        subject=1 if token in ("Bearer "+_token("valid1",1),"Bearer "+_token("valid2",1)) else 2
        return httpx.Response(200,json={"errno":0,"data":{"objectId":subject,"display_name":"Flower","email":"same@example.test","role":"admin","type":"administrator","avatar":"https://evil.invalid/"}})
    original=httpx.Client
    def mock_client(*args,**kwargs):
        assert kwargs["follow_redirects"] is False and kwargs["trust_env"] is False
        return original(*args,transport=httpx.MockTransport(provider),**kwargs)
    monkeypatch.setattr(chat_waline.httpx,"Client",mock_client)
    def exchange(token,**extra):
        return c.post(url("/account/waline"),json={"token":token,**extra})
    assert exchange(_token("invalid",1)).status_code==401
    assert exchange(_token("blocked",3)).status_code==401
    assert exchange(_token("redirected",1)).status_code==503
    assert exchange(_token("oversized",1)).status_code==503
    assert exchange(_token("valid1",1),objectId=99).status_code==422
    assert exchange(_token("mismatched",9)).status_code==401
    assert len(seen)==5
    a=exchange(_token("valid1",1));assert a.status_code==200,a.text
    assert "no-store" in a.headers["cache-control"]
    aa=a.json();bb=exchange(_token("valid2",1)).json();cc=exchange(_token("other",2)).json()
    assert aa["identity"]==bb["identity"] and aa["token"]!=bb["token"]
    assert cc["identity"]["id"]!=aa["identity"]["id"]
    assert aa["identity"]["id"] not in (native["identity"]["id"],guest["identity"]["id"])
    assert aa["identity"]["role"]=="member" and aa["identity"]["source"]=="local" and aa["provider"]=="waline"
    assert aa["identity"]["avatar_url"] is None
    assert "same@example.test" not in a.text and "valid1" not in a.text
    send(c,aa,"waline member chat")
    with Session(e) as db:
        assert db.query(ChatWalineAccount).count()==2
        row=db.get(ChatIdentity,aa["identity"]["id"])
        assert row.admin_user_id is None
        account=db.query(ChatMemberAccount).filter_by(identity_id=row.id).one()
        assert not account.password_hash.startswith("pbkdf2")
        assert account.username.startswith("waline_");account_username=account.username
        assert db.query(ChatMemberSession).filter_by(account_id=account.id).count()==2
        db.add(ChatRoom(slug="private",title="Private",is_public=False));db.commit()
        private=db.query(ChatRoom).filter_by(slug="private").one().id
    assert c.get(url(f"/rooms/{private}/messages"),headers=headers(aa)).status_code==403
    assert c.post(url("/account/login"),json={"username":account_username,"password":"valid1"}).status_code==401
    assert c.post(url("/account/register"),json={"username":"waline_aname","password":"LongPass123!","nickname":"Unused"}).status_code==403
    assert c.post(url("/account/logout"),headers=headers(aa)).status_code==200
    assert c.get(url("/account/me"),headers=headers(aa)).status_code==401
    assert c.get(url("/account/me"),headers=headers(bb)).json()["provider"]=="waline"
    with Session(e) as db:
        row=db.get(ChatIdentity,aa["identity"]["id"]);row.is_active=False;db.commit()
    assert exchange(_token("valid2",1)).status_code==401
    assert c.get(url("/account/me"),headers=headers(bb)).status_code==401
    monkeypatch.setenv("WALINE_AUTH_ISSUER","another-owned-database")
    shifted=exchange(_token("valid2",1)).json()
    assert shifted["identity"]["id"] not in (native["identity"]["id"],guest["identity"]["id"],aa["identity"]["id"],cc["identity"]["id"])
    assert c.get(url("/account/me"),headers=headers(native)).status_code==200

def test_bad_config_rejected_without_network(fixture,monkeypatch):
    c,e=fixture
    for server,public in (("http://not-local.example.test","/waline"),("http://127.0.0.1:18390","//evil.invalid"),("https://user:password@host.invalid","/waline")):
        monkeypatch.setenv("WALINE_INTERNAL_ORIGIN",server);monkeypatch.setenv("WALINE_PUBLIC_URL",public)
        assert c.get(url("/account/waline/config")).json()["enabled"] is False
        assert c.post(url("/account/waline"),json={"token":"fake"}).status_code==503

def test_provider_avatar_sync_and_override(fixture,monkeypatch):
    from app.services import chat_waline
    from app.models.chat_account import ChatWalineAccount
    c,e=fixture
    monkeypatch.setenv("WALINE_INTERNAL_ORIGIN","http://127.0.0.1:18390")
    monkeypatch.setenv("WALINE_PUBLIC_URL","/waline")
    source={"avatar":"https://lh3.googleusercontent.com/a/fixture_image01=s96-c","display_name":"Flower"}
    def provider(req):
        assert str(req.url)=="http://127.0.0.1:18390/api/token"
        return httpx.Response(200,json={"errno":0,"data":{"objectId":1,"type":"guest",**source}})
    original=httpx.Client
    monkeypatch.setattr(chat_waline.httpx,"Client",lambda *a,**kw: original(*a,transport=httpx.MockTransport(provider),**kw))
    def exchange():
        r=c.post(url("/account/waline"),json={"token":_token("fixture",1)})
        assert r.status_code==200,r.text
        return r.json()
    first=exchange()
    assert first["identity"]["avatar_url"]==source["avatar"]
    # Simulate the exact legacy mapped record: no source columns populated,
    # no selected avatar, existing manually chosen nickname.
    with Session(e) as db:
        mapping=db.query(ChatWalineAccount).one()
        mapping.source_avatar=None
        mapping.source_nickname=None
        identity=db.get(ChatIdentity,first["identity"]["id"])
        identity.avatar_url=None
        identity.nickname="Legacy nickname"
        db.commit()
    source["avatar"]="https://thirdqq.qlogo.cn/FixtureRealm01/OpaqueAvatarKey0123456789/100"
    second=exchange()
    assert second["identity"]["nickname"]=="Legacy nickname"
    assert second["identity"]["avatar_url"]==source["avatar"]
    with Session(e) as db:
        identity=db.get(ChatIdentity,first["identity"]["id"])
        identity.avatar_url="/images/design-preview-avatar-2.svg"
        identity.nickname="Manual Nick"
        db.commit()
    source["avatar"]="https://lh3.googleusercontent.com/a/fixture_image02=s96-c"
    source["display_name"]="New source"
    third=exchange()
    assert third["identity"]["avatar_url"]=="/images/design-preview-avatar-2.svg"
    assert third["identity"]["nickname"]=="Manual Nick"
    source["avatar"]="https://localhost/private"
    fourth=exchange()
    assert fourth["identity"]["avatar_url"]==third["identity"]["avatar_url"]
    from app.api.v1.chat_profile import router as profile_router
    from app.models.chat_profile import ensure_chat_profile_schema
    ensure_chat_profile_schema(e)
    c.app.include_router(profile_router)
    profile=url("/profile/me?room_id=1")
    r=c.get(profile,headers=headers(fourth));assert r.status_code==200,r.text
    assert r.json()["source_avatar_available"] is True
    restored=c.patch(profile,headers=headers(fourth),json={"use_source_avatar":True})
    assert restored.status_code==200,restored.text
    assert restored.json()["identity"]["avatar_url"]=="https://lh3.googleusercontent.com/a/fixture_image02=s96-c"
    malicious=c.patch(profile,headers=headers(fourth),json={"avatar_url":"https://lh3.googleusercontent.com/a/attacker"})
    assert malicious.status_code==422
    custom=c.patch(profile,headers=headers(fourth),json={"avatar_url":None})
    assert custom.status_code==200
    source["avatar"]="https://avatars.githubusercontent.com/u/123?v=4"
    fifth=exchange()
    assert fifth["identity"]["avatar_url"] is None

def test_provider_avatar_public_url_rules():
    from app.services.chat_avatar import provider_avatar
    good=["https://avatars.githubusercontent.com/u/123?v=4","https://lh3.googleusercontent.com/a-/Abcd_ef=s96-c","https://thirdqq.qlogo.cn/qqapp/123/abcdef012345/100","https://q.qlogo.cn/g?b=oidb&k=abcdef012345&s=100","https://thirdqq.qlogo.cn/g?b=sdk&k=fixtureOpaqueAvatar1234&s=100&t=1234567890"]
    for value in good:assert provider_avatar(value)==value
    for value in (None,"https://localhost/avatar","http://avatars.githubusercontent.com/u/1","https://avatars.githubusercontent.com.evil.test/u/1","https://lh3.googleusercontent.com/a/x?access_token=secret","https://lh3.googleusercontent.com/a/x/", "https://lh3.googleusercontent.com/a/x\\n","https://q.qlogo.cn/g?b=qq&nk=12345&s=100", "https://user@lh3.googleusercontent.com/a/x", "https://lh3.googleusercontent.com:443/a/x", "https://lh3.googleusercontent.com/a/%2e%2e","https://thirdqq.qlogo.cn/g?b=sdk&k=1234567890123456&s=100&t=1234567890","https://thirdqq.qlogo.cn/g?b=sdk&k=fixtureOpaqueAvatar1234&s=100&t=x","https://thirdqq.qlogo.cn/g?b=sdk&k=fixtureOpaqueAvatar1234&s=100&t=1234567890&nk=123"):assert provider_avatar(value) is None

def test_legacy_avatar_schema_is_additive_and_idempotent():
    from sqlalchemy import create_engine,inspect,text
    from app.services.chat_waline import ensure_chat_waline_schema
    engine=create_engine("sqlite://")
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE chat_waline_accounts (id INTEGER PRIMARY KEY, issuer_hash VARCHAR(64), subject_hash VARCHAR(64), account_id INTEGER)"))
        conn.execute(text("INSERT INTO chat_waline_accounts VALUES (1,'fixture-issuer','fixture-subject',2)"))
    ensure_chat_waline_schema(engine)
    ensure_chat_waline_schema(engine)
    with engine.connect() as conn:
        assert conn.execute(text("SELECT issuer_hash,source_avatar,source_nickname,avatar_customized,nickname_customized FROM chat_waline_accounts")).one()==("fixture-issuer",None,None,0,0)
    engine.dispose()

def test_alembic_avatar_migration_both_startup_orders():
    from sqlalchemy import create_engine,inspect,text
    from alembic.migration import MigrationContext
    from alembic.operations import Operations
    import importlib.util
    from pathlib import Path
    from app.services.chat_waline import ensure_chat_waline_schema
    revision=Path(__file__).resolve().parents[1]/"alembic"/"versions"/"0a8c7e2d19b4_chat_waline_avatar_sync.py"
    spec=importlib.util.spec_from_file_location("fixture_avatar_revision",revision)
    migration=importlib.util.module_from_spec(spec);spec.loader.exec_module(migration)
    assert migration.down_revision=="f1026ab2c9e0"
    for startup_first in (False,True):
        engine=create_engine("sqlite://")
        with engine.begin() as conn:
            conn.execute(text("CREATE TABLE chat_waline_accounts (id INTEGER PRIMARY KEY, issuer_hash VARCHAR(64), subject_hash VARCHAR(64), account_id INTEGER)"))
            conn.execute(text("INSERT INTO chat_waline_accounts VALUES (1,'issuer','subject',2)"))
            conn.execute(text("CREATE TABLE chat_profiles (id INTEGER PRIMARY KEY, website_url VARCHAR(512))"))
            conn.execute(text("INSERT INTO chat_profiles VALUES (1,'https://example.test/')"))
            if startup_first:ensure_chat_waline_schema(conn)
            with Operations.context(MigrationContext.configure(conn)):
                migration.upgrade();migration.upgrade()
            ensure_chat_waline_schema(conn)
            assert conn.execute(text("SELECT issuer_hash,source_avatar,source_nickname,avatar_customized,nickname_customized FROM chat_waline_accounts")).one()==("issuer",None,None,0,0)
            assert conn.execute(text("SELECT website_url FROM chat_profiles")).scalar()=="https://example.test/"
            with Operations.context(MigrationContext.configure(conn)):
                migration.downgrade()
            assert {"source_avatar","source_nickname","avatar_customized","nickname_customized"}.isdisjoint({col["name"] for col in inspect(conn).get_columns("chat_waline_accounts")})
            assert conn.execute(text("SELECT issuer_hash FROM chat_waline_accounts")).scalar()=="issuer"
            assert conn.execute(text("SELECT website_url FROM chat_profiles")).scalar()=="https://example.test/"
        engine.dispose()
def test_qq_avatar_canonical_official_paths_reject_raw_qq_numbers_and_plaintext():
    from app.services.chat_avatar import provider_avatar
    opaque="ABCDEF0123456789ABCDEF0123456789"
    for value in (
        "https://q.qlogo.cn/qqapp/123456/"+opaque+"/40",
        "https://qzapp.qlogo.cn/qzapp/123456/"+opaque+"/30",
        "https://qzapp.qlogo.cn/qzapp/123456/"+opaque+"/50",
        "https://qzapp.qlogo.cn/qzapp/123456/"+opaque+"/100",
    ):
        assert provider_avatar(value)==value
    for value in (
        "http://q.qlogo.cn/qqapp/123456/"+opaque+"/100",
        "https://q.qlogo.cn/qqapp/123456/1234567890/100",
        "https://qzapp.qlogo.cn/qzapp/123456/12345678901234567890123456789012/100",
        "https://qzapp.qlogo.cn.evil.test/qzapp/123456/"+opaque+"/100",
        "https://qzapp.qlogo.cn/qzapp/123456/"+opaque+"/100?access_token=synthetic",
        "https://q.qlogo.cn/g?b=oidb&k=1234567890&s=100",
    ):
        assert provider_avatar(value) is None




def test_qq_three_segment_avatar_url():
    from app.services.chat_avatar import provider_avatar
    value = 'https://thirdqq.qlogo.cn/FixtureRealm01/OpaqueAvatarKey0123456789/100'
    assert provider_avatar(value) == value
    for bad in (value+'?token=secret', value+'#secret', value.replace('FixtureRealm01','123456789'), value.replace('OpaqueAvatarKey0123456789','123456789'), value.replace('thirdqq.qlogo.cn','thirdqq.qlogo.cn.evil.invalid'), value.replace('FixtureRealm01','..'), value.replace('https:','http:')):
        assert provider_avatar(bad) is None