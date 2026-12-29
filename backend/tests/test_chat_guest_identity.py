"""P0 guest identity regressions; synthetic SMTP only, in-memory SQLite."""
from tests.test_chat_core import fixture,headers,url
from sqlalchemy.orm import Session
from app.models.chat import ChatIdentity
from app.services import chat_guest

def test_guest_challenge_disabled_and_native_registration_closed(fixture,monkeypatch):
    c,e=fixture
    monkeypatch.delenv("CHAT_GUEST_EMAIL_KEY",raising=False)
    monkeypatch.setenv("CHAT_GUEST_EMAIL_REQUIRED","true")
    assert c.get(url("/guest/config")).json()["enabled"] is False
    assert c.post(url("/guest/challenge"),headers={"Origin":"http://127.0.0.1:13471"},json={"email":"fixture@example.test"}).status_code==503
    assert c.post(url("/session"),json={"nickname":"Fallback guest"}).status_code==200
    monkeypatch.setenv("CHAT_NATIVE_REGISTRATION_DISABLED","true")
    assert c.post(url("/account/register"),json={"nickname":"New","username":"fixture","password":"TestFixture123!"}).status_code==403

def test_verified_guest_stable_device_logout(fixture,monkeypatch):
    c,e=fixture
    config={"key":b"x"*32,"host":"smtp.example.test","port":465,"from":"fixture@example.test","user":"fixture","password":"synthetic"}
    monkeypatch.setattr(chat_guest,"_config",lambda:config)
    monkeypatch.setenv("CHAT_GUEST_EMAIL_REQUIRED","true")
    assert c.post(url("/session"),json={"nickname":"Legacy new"}).status_code==403
    mail=[]
    monkeypatch.setattr(chat_guest,"_send_code",lambda conf,email,code:mail.append((email,code)))
    h={"Origin":"http://127.0.0.1:13471"}
    start=c.post(url("/guest/challenge"),headers=h,json={"email":"member@example.test"})
    assert start.status_code==200,start.text
    challenge=start.json()["challenge_id"]
    assert len(mail)==1 and "member@example.test" not in start.text
    data={"challenge_id":challenge,"code":mail[0][1],"nickname":"自定昵称"}
    verify=c.post(url("/guest/verify"),headers=h,json=data)
    assert verify.status_code==200,verify.text
    first=verify.json();assert first["identity"]["nickname"]=="自定昵称" and first["identity"]["role"]=="guest"
    assert "member@example.test" not in verify.text
    assert c.post(url("/guest/verify"),headers=h,json=data).status_code==401
    cookie=verify.headers["set-cookie"].split(";",1)[0]
    cookie_h={**h,"Cookie":cookie}
    fresh=c.post(url("/guest/refresh"),headers=cookie_h,json={})
    assert fresh.status_code==200,fresh.text
    assert fresh.json()["identity"]["id"]==first["identity"]["id"]
    assert fresh.json()["token"]!=first["token"]
    assert c.post(url("/guest/logout"),headers=cookie_h,json={}).status_code==200
    assert c.post(url("/guest/refresh"),headers=cookie_h,json={}).status_code==401
    assert c.get(url("/rooms/1/messages"),headers=headers(first)).status_code==401

def test_guest_upgrade_and_no_account_merge(fixture,monkeypatch):
    from tests.test_chat_core import send
    from app.models.chat_guest import ChatVerifiedGuest,ChatGuestChallenge
    from app.services import chat_guest_avatar
    c,e=fixture
    legacy=c.post(url("/session"),json={"nickname":"Old visitor"}).json()
    existing_member=c.post(url("/account/register"),json={"nickname":"Member","username":"old_member","password":"FixturePassword123!"}).json()
    send(c,legacy,"old message retained")
    config={"key":b"y"*32,"host":"smtp.example.test","port":465,"from":"fixture@example.test","user":"fixture","password":"synthetic"}
    monkeypatch.setattr(chat_guest,"_config",lambda:config)
    monkeypatch.setenv("CHAT_GUEST_EMAIL_REQUIRED","true")
    monkeypatch.setenv("CHAT_GUEST_GRAVATAR_ENABLED","true")
    mails=[];looks=[]
    monkeypatch.setattr(chat_guest,"_send_code",lambda conf,email,code:mails.append((email,code)))
    monkeypatch.setattr(chat_guest_avatar,"fetch",lambda email:looks.append(email) or b"synthetic-reencoded-webp")
    h={"Origin":"http://127.0.0.1:13471"}
    start=c.post(url("/guest/challenge"),headers=h,json={"email":"guest@example.test"})
    assert start.status_code==200
    assert c.post(url("/guest/challenge"),headers=h,json={"email":"guest@example.test"}).status_code==429
    challenge=start.json()["challenge_id"]
    code=mails[0][1]
    wrong="123456" if code!="123456" else "654321"
    payload={"challenge_id":challenge,"code":wrong,"nickname":"自定昵称","avatar_email":"guest@example.test"}
    assert c.post(url("/guest/verify"),headers=headers(legacy),json=payload).status_code==401
    assert not looks
    payload["code"]=code
    denied=c.post(url("/guest/verify"),headers=headers(existing_member),json=payload);assert denied.status_code==403
    assert not looks
    payload["avatar_email"]="wrong@example.test"
    assert c.post(url("/guest/verify"),headers=headers(legacy),json=payload).status_code==422
    assert not looks
    payload["avatar_email"]="guest@example.test"
    response=c.post(url("/guest/verify"),headers=headers(legacy),json=payload)
    assert response.status_code==200,response.text
    data=response.json();assert data["identity"]["id"]==legacy["identity"]["id"]
    assert data["identity"]["avatar_url"]=="/api/chat/guest/avatars/"+str(legacy["identity"]["id"])
    assert looks==["guest@example.test"]
    assert "guest@example.test" not in response.text
    assert c.get(url("/guest/avatars/"+str(legacy["identity"]["id"]))).content==b"synthetic-reencoded-webp"
    assert c.get(url("/rooms/1/messages"),headers=headers(legacy)).status_code==401
    assert c.get(url("/account/me"),headers=headers(existing_member)).status_code==200
    with Session(e) as db:
        mapping=db.query(ChatVerifiedGuest).one()
        assert mapping.identity_id==legacy["identity"]["id"] and len(mapping.email_hash)==64
        assert "guest@example.test" not in mapping.email_hash
        row=db.query(ChatGuestChallenge).one();assert row.consumed and code not in row.code_hash

def test_native_legacy_migration_dual_proof(fixture,monkeypatch):
    from app.services import chat_waline
    from app.models.chat_account import ChatWalineAccount
    c,e=fixture
    a=c.post(url("/account/register"),json={"nickname":"Old member","username":"old_one","password":"FixturePassword123!"}).json()
    b=c.post(url("/account/register"),json={"nickname":"Second","username":"old_two","password":"FixturePassword456!"}).json()
    monkeypatch.setattr(chat_waline,"_config",lambda:("http://127.0.0.1:18390","/waline","a"*64))
    called=[]
    monkeypatch.setattr(chat_waline,"_verify",lambda server,token:called.append(token) or ("123","Official Name",None))
    h={"Origin":"http://127.0.0.1:13471"}
    migrate=lambda name,password:c.post(url("/account/legacy/migrate"),headers=h,json={"username":name,"password":password,"waline_token":"fixture-token"})
    assert c.post(url("/account/register"),json={"nickname":"No","username":"new_user","password":"FixturePassword123!"}).status_code==403
    assert migrate("old_one","Incorrect123!").status_code==401
    assert not called
    result=migrate("old_one","FixturePassword123!")
    assert result.status_code==200,result.text
    assert result.json()["identity"]["id"]==a["identity"]["id"] and result.json()["identity"]["nickname"]=="Old member"
    assert c.get(url("/account/me"),headers=headers(a)).status_code==401
    assert c.get(url("/account/me"),headers=headers(b)).status_code==200
    assert migrate("old_two","FixturePassword456!").status_code==409
    with Session(e) as db:assert db.query(ChatWalineAccount).count()==1

def test_public_avatar_image_transport_is_fixed_and_reencoded(monkeypatch):
    import io,httpx
    from PIL import Image
    from app.services import chat_guest_avatar as avatar
    raw=io.BytesIO();Image.new("RGB",(64,64),"green").save(raw,format="PNG")
    seen=[]
    def provider(req):
        seen.append(req)
        assert req.url.host=="8.8.8.8" and req.headers["host"]=="secure.gravatar.com"
        assert req.extensions.get("sni_hostname")=="secure.gravatar.com"
        assert req.url.query==b"d=404&s=128"
        assert "example.test" not in str(req.url) and "fixture@example.test" not in str(req.url)
        return httpx.Response(200,headers={"Content-Type":"image/png"},stream=httpx.ByteStream(raw.getvalue()))
    original=httpx.Client
    monkeypatch.setattr(avatar,"_addresses",lambda:["8.8.8.8"])
    def transport(*args,**kwargs):
        assert not kwargs["follow_redirects"] and not kwargs["trust_env"]
        return original(*args,transport=httpx.MockTransport(provider),**kwargs)
    monkeypatch.setattr(avatar.httpx,"Client",transport)
    result=avatar.fetch("fixture@example.test")
    assert result and len(result)<65536 and len(seen)==1
    assert Image.open(io.BytesIO(result)).format=="WEBP"
    def reject(req):
        return httpx.Response(302,headers={"Location":"https://example.test/unsafe"})
    monkeypatch.setattr(avatar.httpx,"Client",lambda *a,**kw:original(*a,transport=httpx.MockTransport(reject),**kw))
    assert avatar.fetch("fixture@example.test") is None
    monkeypatch.setattr(avatar,"_addresses",lambda:[])
    assert avatar.fetch("fixture@example.test") is None

def test_guest_migration_idempotent_additive():
    from sqlalchemy import create_engine,inspect
    from alembic.migration import MigrationContext
    from alembic.operations import Operations
    from pathlib import Path
    import importlib.util
    from app.services.chat_guest import ensure_chat_guest_schema
    engine=create_engine("sqlite://")
    ChatIdentity.__table__.create(engine)
    rev=Path(__file__).resolve().parents[1]/"alembic"/"versions"/"f5a82c7d0e19_chat_guest_verified_identity.py"
    spec=importlib.util.spec_from_file_location("fixture_guest_rev",rev);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
    assert m.down_revision=="cf973e2110ab"
    with engine.begin() as conn:
        ensure_chat_guest_schema(conn)
        with Operations.context(MigrationContext.configure(conn)):
            m.upgrade();m.upgrade()
            names=set(inspect(conn).get_table_names())
            assert {"chat_guest_challenges","chat_verified_guests","chat_guest_devices","chat_guest_access","chat_identities"}.issubset(names)
            m.downgrade()
        assert inspect(conn).get_table_names()==["chat_identities"]
    engine.dispose()

