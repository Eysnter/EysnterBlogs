"""Dual-proof guest-to-Waline linking, isolated REST fixtures only."""
from sqlalchemy.orm import Session
import httpx

from tests.test_chat_core import fixture, headers, url, send, login, ORIGIN
from tests.test_chat_waline import _token
from app.models.chat import ChatIdentity, ChatMessage, ChatModeration
from app.models.chat_account import ChatMemberAccount, ChatWalineAccount
from app.models.chat_guest import ChatVerifiedGuest, ChatGuestDevice, ChatGuestAccess
from app.models.chat_profile import ChatProfile
from app.services import chat_guest, chat_waline


def configure_fixture(fixture, monkeypatch):
    c, engine = fixture
    config = {"key": b"x" * 32, "host": "smtp.example.test", "port": 465, "from": "fixture@example.test",
              "user": "fixture", "password": "synthetic"}
    monkeypatch.setattr(chat_guest, "_config", lambda: config)
    monkeypatch.setenv("CHAT_GUEST_EMAIL_REQUIRED", "false")
    monkeypatch.setenv("WALINE_INTERNAL_ORIGIN", "http://127.0.0.1:18390")
    monkeypatch.setenv("WALINE_PUBLIC_URL", "/waline")
    monkeypatch.setenv("WALINE_AUTH_ISSUER", "isolated-unified-fixture")
    mails = []
    monkeypatch.setattr(chat_guest, "_send_code", lambda _, address, code: mails.append((address, code)))
    profiles = {1: {"email": "same@example.test"}, 2: {"email": "different@example.test"},
                3: {"email": "same@example.test"}, 4: {}}

    def provider(request):
        # The exact issuer verifies a bearer, not browser-supplied profile fields.
        raw = request.headers["authorization"].split(" ", 1)[1]
        subject = int(chat_waline._waline_token_subject(raw))
        assert str(request.url) == "http://127.0.0.1:18390/api/token"
        return httpx.Response(200, json={"errno": 0, "data": {
            "objectId": subject, "type": "administrator", "display_name": "Provider nickname",
            "avatar": "https://avatars.githubusercontent.com/u/123?v=4", **profiles[subject]}})
    original = httpx.Client
    monkeypatch.setattr(chat_waline.httpx, "Client",
                        lambda *a, **kw: original(*a, transport=httpx.MockTransport(provider), **kw))
    return c, engine, mails, profiles


def prove(c, mails, email="same@example.test", legacy=None, nickname="My guest"):
    response=c.post(url("/guest/challenge"),headers={"Origin":ORIGIN},json={"email":email})
    assert response.status_code==200,response.text
    code=mails[-1][1]
    response=c.post(url("/guest/verify"),headers=headers(legacy) if legacy else {"Origin":ORIGIN},
                    json={"challenge_id":response.json()["challenge_id"],"code":code,
                          "nickname":nickname,"website_url":"https://visitor.example.test/"})
    return response


def exchange(c, subject=1, guest=None, origin=True, **extra):
    request_headers=headers(guest) if guest else {"Origin":ORIGIN}
    if not origin: request_headers.pop("Origin",None)
    return c.post(url("/account/waline"),headers=request_headers,json={"token":_token("fixture",subject),**extra})


def test_dual_proof_upgrades_same_identity_history_and_retires_guest_credentials(fixture,monkeypatch):
    c,e,mails,profiles=configure_fixture(fixture,monkeypatch)
    temporary=login(c)
    send(c,temporary,"preserve this guest history")
    p=prove(c,mails,legacy=temporary)
    assert p.status_code==200,p.text
    guest=p.json()
    first_cookie=p.headers["set-cookie"].split(";",1)[0]
    second=c.post(url("/guest/refresh"),headers={"Origin":ORIGIN,"Cookie":first_cookie},json={}).json()
    renewed=c.post(url("/session"),headers=headers(guest),json={"nickname":"My guest"}).json()
    assert renewed["guest_verified"] is True and renewed["expires_at"]==guest["expires_at"]
    old_id=guest["identity"]["id"]
    with Session(e) as db:
        identity=db.get(ChatIdentity,old_id)
        identity.avatar_url="/api/chat/guest/avatars/"+str(old_id)
        db.query(ChatVerifiedGuest).filter_by(identity_id=old_id).one().avatar_blob=b"fixture-image"
        db.add(ChatModeration(identity_id=old_id,room_id=1,kind="mute",is_active=True))
        db.commit()
    result=exchange(c,guest=guest)
    assert result.status_code==200,result.text
    member=result.json()
    assert member["identity"]["id"]==old_id and member["identity"]["public_id"]==guest["identity"]["public_id"]
    assert member["identity"]["role"]=="member" and member["identity"]["nickname"]=="My guest"
    assert member["provider"]=="waline" and member["guest_upgraded"] is True
    assert "same@example.test" not in result.text and "eychat_guest_device=" in result.headers["set-cookie"]
    assert c.get(url("/guest/avatars/"+str(old_id))).content==b"fixture-image"
    with Session(e) as db:
        row=db.get(ChatIdentity,old_id)
        assert row.admin_user_id is None and row.source=="local"
        assert db.query(ChatIdentity).count()==1
        assert db.query(ChatMessage).filter_by(identity_id=old_id).count()==1
        assert db.query(ChatProfile).filter_by(identity_id=old_id).one().website_url=="https://visitor.example.test/"
        assert db.query(ChatModeration).filter_by(identity_id=old_id).count()==1
        assert db.query(ChatVerifiedGuest).filter_by(identity_id=old_id).count()==1
        assert db.query(ChatMemberAccount).filter_by(identity_id=old_id).count()==1
        assert db.query(ChatWalineAccount).count()==1
        assert db.query(ChatGuestDevice).count()==0 and db.query(ChatGuestAccess).count()==0
    for prior in (temporary,guest,second):
        assert c.get(url("/rooms/1/messages"),headers=headers(prior)).status_code==401
        assert c.get(url("/account/me"),headers=headers(prior)).status_code==401
    assert c.post(url("/guest/refresh"),headers={"Origin":ORIGIN,"Cookie":first_cookie},json={}).status_code==401
    assert c.get(url("/account/me"),headers=headers(member)).status_code==200
    plain=exchange(c).json()
    assert plain["identity"]["id"]==old_id and plain["identity"]["avatar_url"]=="/api/chat/guest/avatars/"+str(old_id)
    r=c.post(url("/rooms/1/messages"),headers=headers(member),json={"client_id":"12345678-1234-1234-1234-123456789001","text":"still muted"})
    assert r.status_code==403 and r.json()["detail"]["code"]=="muted"


def test_cannot_link_unproved_mismatched_or_existing_independent_identity(fixture,monkeypatch):
    c,e,mails,profiles=configure_fixture(fixture,monkeypatch)
    temporary=login(c)
    assert exchange(c,guest=temporary).status_code==403
    p=prove(c,mails,legacy=temporary);assert p.status_code==200,p.text
    guest=p.json()
    assert exchange(c,guest=guest,origin=False).status_code==403
    assert exchange(c,subject=2,guest=guest).status_code==409
    assert exchange(c,subject=4,guest=guest).status_code==409
    assert exchange(c,guest=guest,email="same@example.test").status_code==422
    member=exchange(c).json()
    conflict=exchange(c,guest=guest)
    assert conflict.status_code==409 and conflict.json()["detail"]["code"]=="waline_guest_conflict"
    # Failed proof never changes either existing account, deletes no history
    # and does not invalidate current device/session.
    with Session(e) as db:
        assert db.query(ChatIdentity).count()==2
        assert db.query(ChatWalineAccount).count()==1
        assert db.query(ChatGuestDevice).count()==1 and db.query(ChatGuestAccess).count()>=1
    assert c.get(url("/rooms/1/messages"),headers=headers(guest)).status_code==200
    assert c.get(url("/account/me"),headers=headers(member)).status_code==200


def test_mailbox_proof_cannot_recover_formal_member_or_upgrade_another_waline(fixture,monkeypatch):
    c,e,mails,profiles=configure_fixture(fixture,monkeypatch)
    verified=prove(c,mails).json()
    first=exchange(c,guest=verified)
    assert first.status_code==200,first.text
    assert exchange(c,subject=3,guest=verified).status_code==401
    from datetime import timedelta
    from app.models.chat_guest import ChatGuestChallenge
    from app.services.chat_service import utcnow
    with Session(e) as db:
        row=db.query(ChatGuestChallenge).one();row.issued_at=utcnow()-timedelta(minutes=2);db.commit()
    consumed=prove(c,mails)
    assert consumed.status_code==409 and consumed.json()["detail"]["code"]=="guest_linked_member"
    assert "same@example.test" not in consumed.text
    with Session(e) as db:
        assert db.query(ChatGuestChallenge).one().consumed
        assert db.query(ChatIdentity).count()==1
        assert db.query(ChatGuestDevice).count()==0
        assert db.query(ChatMemberAccount).count()==1
    assert c.get(url("/account/me"),headers=headers(first.json())).status_code==200

def test_upgrade_disconnects_live_guest_websocket_and_preserves_passport_authority(fixture,monkeypatch):
    from fastapi import WebSocketDisconnect
    import pytest
    from app.api.v1.island_passport import router
    from app.models.island_passport import ensure_passport_schema
    from app.models.island_passport_rbac import ensure_island_passport_rbac_schema, IslandPassportAuthorization
    c,e,mails,profiles=configure_fixture(fixture,monkeypatch)
    ensure_passport_schema(e);ensure_island_passport_rbac_schema(e);c.app.include_router(router)
    guest=prove(c,mails).json()
    identity_id=guest["identity"]["id"]
    with Session(e) as db:
        db.add(IslandPassportAuthorization(identity_id=identity_id,verified_badge=True,grants=[{"role":"chat_moderator","scope":"room:1"}],revision=3));db.commit()
    before=c.get(url("/passport/me"),headers=headers(guest)).json()
    assert before["kind"]=="verified_guest" and before["verified_email"] is True
    with c.websocket_connect(url("/ws"),headers={"origin":ORIGIN}) as ws:
        ws.send_json({"type":"auth","token":guest["token"],"room_id":1})
        assert ws.receive_json()["type"]=="ready";assert ws.receive_json()["type"]=="presence"
        response=exchange(c,guest=guest);assert response.status_code==200,response.text
        member=response.json()
        with pytest.raises(WebSocketDisconnect) as err:ws.receive_json()
        assert err.value.code==4401
    after=c.get(url("/passport/me"),headers=headers(member)).json()
    assert after["kind"]=="waline" and after["verified_email"] is True
    assert after["identity"]["id"]==identity_id and after["website_url"]==before["website_url"]
    assert after["authorization"]["roles"]==before["authorization"]["roles"]==["chat_moderator"]
    assert after["authorization"]["verified_badge"] is True
    assert c.get(url("/passport/me"),headers=headers(guest)).status_code==401
    with c.websocket_connect(url("/ws"),headers={"origin":ORIGIN}) as ws:
        ws.send_json({"type":"auth","token":member["token"],"room_id":1})
        details=ws.receive_json();assert details["type"]=="ready"
        assert details["identity"]["role"]=="member" and details["identity"]["id"]==identity_id