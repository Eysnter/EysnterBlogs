from datetime import timedelta
from uuid import uuid4
import pytest
from sqlalchemy.orm import Session
from starlette.websockets import WebSocketDisconnect
from tests.test_chat_core import fixture,login,headers,url,send,ORIGIN
from app.models.chat import ChatIdentity,ChatSettings,ChatRoom
from app.services.chat_service import utcnow

def register(c,name="flower_01"):
    r=c.post(url("/account/register"),json={"username":name,"password":"LongPass123!","nickname":"Flower"})
    assert r.status_code==200,r.text
    return r.json()

def account_login(c,name="flower_01",password="LongPass123!"):
    return c.post(url("/account/login"),json={"username":name,"password":password})

def test_member_stable_sessions_and_guest_switches(fixture):
    c,e=fixture;guest=login(c);a=register(c)
    assert a["identity"]["role"]=="member" and a["identity"]["source"]=="local"
    b=account_login(c,"FLOWER_01").json()
    assert b["token"]!=a["token"] and b["identity"]==a["identity"]
    msg,_=send(c,a,"member message")
    c.post(url(f"/rooms/1/messages/{msg['id']}/favorite"),headers=headers(a),json={"active":True})
    assert c.get(url("/rooms/1/favorites"),headers=headers(b)).json()["items"][0]["id"]==msg["id"]
    with Session(e) as db:
        row=db.get(ChatSettings,1);row.allow_guest_read=False;row.allow_guest_write=False
        db.add(ChatRoom(slug="private",title="private",is_public=False));db.commit()
        rid=db.query(ChatRoom).filter_by(slug="private").one().id
    assert c.get(url("/rooms"),headers=headers(guest)).json()["items"]==[]
    assert c.get(url("/rooms/1/messages"),headers=headers(guest)).status_code==403
    assert len(c.get(url("/rooms"),headers=headers(a)).json()["items"])==1
    send(c,b,"still permitted")
    assert c.get(url(f"/rooms/{rid}/messages"),headers=headers(a)).status_code==403
    me=c.get(url("/account/me"),headers=headers(b)).json()
    assert me["identity"]==a["identity"] and me["username"]=="flower_01"
    assert c.post(url("/account/logout"),headers=headers(a)).json()=={"ok":True}
    assert c.get(url("/account/me"),headers=headers(a)).status_code==401
    assert c.get(url("/account/me"),headers=headers(b)).status_code==200

def test_member_registration_strict_and_login_errors(fixture):
    c,e=fixture
    assert c.post(url("/account/register"),json={"username":"flower","password":"short","nickname":"x"}).status_code==422
    assert c.post(url("/account/register"),json={"username":"flower","password":"LongPass123!","nickname":"x","role":"admin"}).status_code==422
    a=register(c)
    duplicate=c.post(url("/account/register"),json={"username":"FLOWER_01","password":"LongPass123!","nickname":"Flowers"})
    assert duplicate.status_code==409 and duplicate.json()["detail"]["code"]=="username_taken"
    wrong=account_login(c,password="WrongPass123!");missing=account_login(c,"noaccount","WrongPass123!")
    assert wrong.status_code==missing.status_code==401 and wrong.json()==missing.json()
    guest=login(c)
    assert c.get(url("/account/me"),headers=headers(guest)).status_code==403
    assert c.post(url("/account/logout"),headers=headers(guest)).status_code==403

def test_logout_disconnects_only_current_member_socket(fixture):
    c,e=fixture;a=register(c);b=account_login(c).json()
    with c.websocket_connect(url("/ws"),headers={"origin":ORIGIN}) as ws1:
        ws1.send_json({"type":"auth","token":a["token"],"room_id":1})
        assert ws1.receive_json()["type"]=="ready"
        assert ws1.receive_json()["type"]=="presence"
        with c.websocket_connect(url("/ws"),headers={"origin":ORIGIN}) as ws2:
            ws2.send_json({"type":"auth","token":b["token"],"room_id":1})
            assert ws2.receive_json()["type"]=="ready"
            assert ws2.receive_json()["type"]=="presence"
            assert ws1.receive_json()["type"]=="presence"
            assert c.post(url("/account/logout"),headers=headers(a)).status_code==200
            with pytest.raises(WebSocketDisconnect):ws1.receive_json()
            ws2.send_json({"type":"ping"})
            assert ws2.receive_json()["type"]=="presence"
            assert ws2.receive_json()["type"]=="pong"


def test_stored_credentials_device_expiration_and_profile_route(fixture):
    import hashlib
    from app.models.chat_account import ChatMemberAccount,ChatMemberSession
    c,e=fixture
    a=register(c,"first_01");b=register(c,"second_01")
    with Session(e) as db:
        aa=db.query(ChatMemberAccount).filter_by(username="first_01").one()
        bb=db.query(ChatMemberAccount).filter_by(username="second_01").one()
        assert aa.password_hash.startswith("pbkdf2-sha256$600000$")
        assert aa.password_hash!=bb.password_hash and "LongPass123!" not in aa.password_hash
        cred=db.query(ChatMemberSession).filter_by(account_id=aa.id).one()
        assert cred.token_hash==hashlib.sha256(a["token"].encode()).hexdigest()
        ident=db.get(ChatIdentity,aa.identity_id)
        assert ident.admin_user_id is None and ident.token_hash!=cred.token_hash
        cred.expires_at=utcnow()-timedelta(seconds=1);db.commit()
    assert c.get(url("/account/me"),headers=headers(a)).status_code==401
    assert c.get(url("/rooms/1/messages"),headers=headers(a)).status_code==401
    resumed=account_login(c,"first_01").json()
    assert resumed["identity"]==a["identity"]
    assert c.post(url("/session"),headers=headers(resumed),json={"nickname":"new"}).status_code==409
    with Session(e) as db:
        assert db.query(ChatMemberSession).filter_by(token_hash=hashlib.sha256(a["token"].encode()).hexdigest()).first() is None
    assert b["identity"]["id"]!=a["identity"]["id"]

def test_account_migration_idempotent_without_disturbing_legacy(fixture):
    from app.models.chat_account import ChatMemberAccount,ChatMemberSession
    from app.services.chat_account import ensure_chat_account_schema
    c,e=fixture
    guest=login(c)
    a=register(c)
    ensure_chat_account_schema(e);ensure_chat_account_schema(e)
    assert c.get(url("/rooms"),headers=headers(guest)).status_code==200
    assert c.get(url("/account/me"),headers=headers(a)).status_code==200
    with Session(e) as db:
        assert db.query(ChatMemberAccount).count()==1
        assert db.query(ChatMemberSession).count()==1
        assert db.query(ChatIdentity).count()==2
