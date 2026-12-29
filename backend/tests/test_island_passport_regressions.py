from datetime import timedelta
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.api.v1.chat_public import router as chat_router
from app.api.v1.chat_profile import router as profile_router
from app.api.v1.island_passport import router as passport_router
from app.core.database import get_db
from app.models.chat import ChatIdentity, ChatAttachment, ChatSettings
from app.models.chat_account import ChatMemberAccount, ChatWalineAccount
from app.models.chat_profile import ensure_chat_profile_schema
from app.models.island_passport import ensure_passport_schema
from app.services.chat_guest_mail_budget import ensure_budget_schema
from app.services import chat_account, chat_guest, chat_waline, island_passport
from app.services.chat_service import ensure_chat_schema, _RATE_BUCKETS

BASE = "/public/chat"
ORIGIN = {"Origin": "http://127.0.0.1:13471"}
ISSUER = "a" * 64


@pytest.fixture
def api(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    ensure_chat_schema(engine)
    ensure_chat_profile_schema(engine)
    ensure_passport_schema(engine)
    ensure_budget_schema(engine)
    _RATE_BUCKETS.clear()
    app = FastAPI()
    app.include_router(chat_router)
    app.include_router(profile_router)
    app.include_router(passport_router)
    def dep():
        with Session(engine) as db:
            yield db
    app.dependency_overrides[get_db] = dep
    mail = []
    monkeypatch.setattr(chat_guest, "_config", lambda: {"key": b"k"*32})
    monkeypatch.setattr(chat_guest, "_send_code", lambda conf, email, code: mail.append(code))
    with TestClient(app) as client:
        yield client, engine, mail
    engine.dispose()


def waline_identity(engine, avatar=None):
    with Session(engine) as db:
        identity = ChatIdentity(public_id=str(uuid4()), nickname="Fixture", avatar_url=avatar,
            role="member", source="local", token_hash=uuid4().hex*2,
            expires_at=chat_account.s.utcnow() + timedelta(days=1))
        db.add(identity); db.flush()
        account = ChatMemberAccount(identity_id=identity.id, username="fixture_waline", password_hash=chat_account.WALINE_PASSWORD_SENTINEL, is_active=True)
        db.add(account); db.flush()
        db.add(ChatWalineAccount(issuer_hash=ISSUER, subject_hash="b"*64, account_id=account.id, source_nickname="Fixture", source_avatar=avatar))
        session = chat_account._issue(db, account, identity)
        return identity.id, {**ORIGIN, "Authorization": "Bearer " + session["token"]}


def test_chat_website_update_is_shared_with_passport_comment_author(api):
    client, engine, _ = api
    identity_id, headers = waline_identity(engine)
    profile_path = BASE + "/profile/me?room_id=1"
    for url in ("https://example.test/", None):
        r = client.patch(profile_path, headers=headers, json={"website_url": url})
        assert r.status_code == 200, r.text
        with Session(engine) as db:
            author = island_passport.comment_author(db, db.get(ChatIdentity, identity_id), ISSUER)
            assert author["website_url"] == url
            assert author["sync_website"] is True


def test_clearing_animal_avatar_allows_later_provider_avatar(api):
    client, engine, _ = api
    identity_id, headers = waline_identity(engine)
    path = BASE + "/passport/me"
    assert client.patch(path, headers=headers, json={"avatar_animal": "fox"}).status_code == 200
    assert client.patch(path, headers=headers, json={"avatar_animal": None}).status_code == 200
    with Session(engine) as db:
        avatar = "https://avatars.githubusercontent.com/u/123?v=4"
        session = chat_waline._mapped(db, ISSUER, "b"*64, "Fixture", avatar)
        assert session["identity"]["avatar_url"] == avatar
    assert client.get(path, headers=headers).json()["identity"]["avatar_url"] == avatar


@pytest.mark.parametrize(('enabled','expected_status','expected_code'), [(False,503,'chat_disabled'),(True,403,'guest_read_disabled')])
def test_passport_guest_session_survives_closed_chat_and_room_permissions_remain(api,enabled,expected_status,expected_code):
    client, engine, mail = api
    with Session(engine) as db:
        settings = db.get(ChatSettings, 1)
        settings.enabled = enabled
        settings.allow_guest_read = settings.allow_guest_write = False
        db.add(ChatAttachment(id=1, identity_id=1, room_id=1, storage_key="f"*64, mime="image/webp", size=12,width=1,height=1))
        db.commit()
    start = client.post(BASE+"/guest/challenge", headers=ORIGIN, json={"email":"fixture@example.test"})
    assert start.status_code == 200, start.text
    assert client.post(BASE+"/guest/challenge",headers=ORIGIN,json={"email":"fixture@example.test"}).status_code == 429
    assert len(mail)==1
    verified = client.post(BASE+"/guest/verify", headers=ORIGIN, json={"challenge_id":start.json()["challenge_id"],"code":mail[0],"nickname":"Fixture"})
    assert verified.status_code == 200, verified.text
    headers = {**ORIGIN, "Authorization": "Bearer "+verified.json()["token"]}
    assert client.get(BASE+"/passport/me",headers=headers).status_code == 200
    cookie = verified.headers["set-cookie"].split(";")[0]
    refreshed = client.post(BASE+"/guest/refresh", headers={**ORIGIN,"Cookie":cookie},json={})
    assert refreshed.status_code == 200, refreshed.text
    refreshed_headers={**ORIGIN,"Authorization":"Bearer "+refreshed.json()["token"]}
    assert client.get(BASE+"/passport/me",headers=refreshed_headers).status_code == 200
    assert client.get(BASE+"/rooms/1/messages",headers=refreshed_headers).status_code == expected_status
    assert client.post(BASE+"/rooms/1/messages",headers=refreshed_headers,json={"client_id":str(uuid4()),"text":"fixture"}).status_code == expected_status
    assert client.get(BASE+"/rooms",headers=refreshed_headers).json()["items"] == []
    assert client.get(BASE+"/attachments/1",headers=refreshed_headers).status_code == expected_status
    assert client.post(BASE+"/attachments",headers=refreshed_headers,data={"room_id":1,"kind":"image"},files={"file":("fixture.webp",b"fake","image/webp")}).status_code == expected_status
    with client.websocket_connect(BASE+"/ws",headers=ORIGIN) as ws:
        ws.send_json({"type":"auth","token":refreshed.json()["token"],"room_id":1})
        assert ws.receive_json()["code"] == expected_code
    assert client.post(BASE+"/guest/logout",headers={**refreshed_headers,"Cookie":cookie},json={}).status_code == 200
    assert client.get(BASE+"/passport/me",headers=refreshed_headers).status_code == 401


def test_long_website_must_not_clear_waline_profile(api):
    client, engine, _ = api
    identity_id, headers = waline_identity(engine)
    r = client.patch(BASE+"/passport/me", headers=headers, json={"website_url":"https://example.test/"+"a"*280})
    assert r.status_code == 200, r.text
    with Session(engine) as db:
        author = island_passport.comment_author(db, db.get(ChatIdentity, identity_id), ISSUER)
        assert author["website_url"] is None
        assert author["sync_website"] is False

def test_global_passport_preserves_email_budget_when_chat_disabled(api, monkeypatch):
    client, engine, mail = api
    monkeypatch.setattr(chat_guest, "_config", lambda: {"key": b"k"*32,"total_limit":1,"daily_limit":1})
    with Session(engine) as db:
        db.get(ChatSettings, 1).enabled=False
        db.commit()
    one = client.post(BASE+"/guest/challenge", headers=ORIGIN, json={"email":"one@example.test"})
    two = client.post(BASE+"/guest/challenge", headers=ORIGIN, json={"email":"two@example.test"})
    assert one.status_code == 200
    assert two.status_code == 503
    assert two.json()["detail"]["code"] == "guest_mail_quota_exhausted"
    assert len(mail) == 1

def test_temporary_guest_login_website_and_avatar_are_self_owned(api, monkeypatch):
    client, engine, _ = api
    monkeypatch.setenv("CHAT_GUEST_EMAIL_REQUIRED","false")
    body={"nickname":"Website fixture","website_url":"https://example.test","avatar_url":"/assets/island-passport/avatars/fox.svg"}
    r=client.post(BASE+"/session",json=body)
    assert r.status_code==200,r.text
    session=r.json()
    assert session["identity"]["avatar_url"]==body["avatar_url"]
    headers={**ORIGIN,"Authorization":"Bearer "+session["token"]}
    profile=BASE+"/profile/me?room_id=1"
    assert client.get(profile,headers=headers).json()["website_url"]=="https://example.test/"
    other=client.post(BASE+"/session",json={"nickname":body["nickname"],"website_url":"https://other.test/"}).json()
    assert other["identity"]["id"]!=session["identity"]["id"]
    assert client.get(profile,headers=headers).json()["website_url"]=="https://example.test/"
    assert client.post(BASE+"/session",headers=headers,json={"nickname":"Renamed"}).status_code==200
    assert client.get(profile,headers=headers).json()["website_url"]=="https://example.test/"
    assert client.post(BASE+"/session",headers=headers,json={"nickname":"Renamed","website_url":None}).status_code==200
    assert client.get(profile,headers=headers).json()["website_url"] is None
    assert client.post(BASE+"/session",json={"nickname":"Fake","identity_id":session["identity"]["id"],"website_url":"https://evil.test/"}).status_code==422
    assert client.post(BASE+"/session",json={"nickname":"Fake","avatar_url":"/assets/island-passport/avatars/unknown.svg"}).status_code==422
    assert client.post(BASE+"/session",json={"nickname":"Fake","email":"private@example.test"}).status_code==422


@pytest.mark.parametrize("invalid",["javascript:alert(1)","http://127.0.0.1/","https://user:password@example.test/","https://example.test/\\x","http://localhost/"])
def test_guest_login_website_rejects_invalid_urls_before_any_identity_write(api,invalid):
    client,engine,_=api
    temp=client.post(BASE+"/session",json={"nickname":"Fixture","website_url":invalid})
    verify=client.post(BASE+"/guest/verify",headers=ORIGIN,json={"challenge_id":"a"*32,"code":"123456","nickname":"Fixture","website_url":invalid})
    assert temp.status_code==422
    assert verify.status_code==422
    with Session(engine) as db:
        assert db.query(ChatIdentity).count()==0


def test_verified_guest_website_requires_valid_otp_and_preserves_omitted_history(api):
    from app.models.chat_guest import ChatGuestChallenge
    client,engine,mail=api
    def issue():
        with Session(engine) as db:
            previous=db.query(ChatGuestChallenge).first()
            if previous:
                previous.issued_at=chat_account.s.utcnow()-timedelta(seconds=61)
                db.commit()
        r=client.post(BASE+"/guest/challenge",headers=ORIGIN,json={"email":"website-fixture@example.test"})
        assert r.status_code==200,r.text
        return {"challenge_id":r.json()["challenge_id"],"code":mail[-1],"nickname":"Fixture"}
    payload=issue()
    one=client.post(BASE+"/guest/verify",headers=ORIGIN,json={**payload,"website_url":"https://example.test"})
    assert one.status_code==200,one.text
    session=one.json()
    profile=BASE+"/passport/me"
    headers={**ORIGIN,"Authorization":"Bearer "+session["token"]}
    assert client.get(profile,headers=headers).json()["website_url"]=="https://example.test/"
    payload=issue()
    wrong="000000" if payload["code"]!="000000" else "111111"
    assert client.post(BASE+"/guest/verify",headers=ORIGIN,json={**payload,"code":wrong,"website_url":"https://evil.test/"}).status_code==401
    assert client.get(profile,headers=headers).json()["website_url"]=="https://example.test/"
    two=client.post(BASE+"/guest/verify",headers=ORIGIN,json=payload)
    assert two.status_code==200,two.text
    assert two.json()["identity"]["id"]==session["identity"]["id"]
    assert client.get(profile,headers=headers).json()["website_url"]=="https://example.test/"
    three=client.post(BASE+"/guest/verify",headers=ORIGIN,json={**issue(),"website_url":""})
    assert three.status_code==200,three.text
    assert client.get(profile,headers=headers).json()["website_url"] is None
    assert len(mail)==3

def test_all_fixed_guest_avatars_and_unsafe_paths(api,monkeypatch):
    from app.services.island_passport import ANIMALS
    client,_,_=api
    monkeypatch.setenv("CHAT_GUEST_EMAIL_REQUIRED","false")
    for animal in ANIMALS:
        url=f"/assets/island-passport/avatars/{animal}.svg"
        r=client.post(BASE+"/session",json={"nickname":"Fixture","avatar_url":url})
        assert r.status_code==200,r.text
        assert r.json()["identity"]["avatar_url"]==url
    for url in ("https://example.test/avatar.svg","data:image/svg+xml,anything",
                "/assets/island-passport/avatars/../fox.svg",
                "/assets/island-passport/avatars/fox.svg?extra=1",
                "//example.test/avatar.svg","/assets/island-passport/avatars/fox.png"):
        assert client.post(BASE+"/session",json={"nickname":"Fixture","avatar_url":url}).status_code==422
