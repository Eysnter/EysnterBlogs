"""Offline WebSocket-only poke regressions: no real room, external federation or messages."""
from contextlib import contextmanager
from uuid import uuid4
from sqlalchemy.orm import Session
from app.models.chat import ChatIdentity, ChatMessage, ChatModeration, ChatRoom
from tests.test_chat_core import fixture, login, url, ORIGIN, headers

@contextmanager
def peer(c,s,room=1):
    with c.websocket_connect(url("/ws"),headers={"origin":ORIGIN}) as ws:
        ws.send_json({"type":"auth","token":s["token"],"room_id":room})
        assert ws.receive_json()["type"]=="ready"
        assert ws.receive_json()["type"]=="presence"
        yield ws

def poke(ws,target,room=1,**extra):
    request=str(uuid4())
    ws.send_json({"type":"poke","target_id":target,"room_id":room,"request_id":request,**extra})
    result=ws.receive_json()
    assert result["type"]=="poke_result",result
    assert result["request_id"]==request
    return result

def ping(ws):
    ws.send_json({"type":"ping"})
    assert ws.receive_json()["type"]=="pong"

def test_direct_target_only_no_history_or_federation(fixture,monkeypatch):
    c,e=fixture
    sender,receiver,bystander,other=[login(c,x) for x in ("发送者","茶友","旁观者","其他房间")]
    with Session(e) as db:
        r=ChatRoom(slug="other-poke",title="其他房间",is_public=True,is_active=True);db.add(r);db.flush();rid=r.id;db.commit()
    with peer(c,sender) as ws,peer(c,receiver) as target:
        assert ws.receive_json()["type"]=="presence"
        with peer(c,bystander) as observer:
            assert ws.receive_json()["type"]=="presence"
            assert target.receive_json()["type"]=="presence"
            with peer(c,other,rid) as distant:
                result=poke(ws,receiver["identity"]["id"])
                assert result["ok"] is True and result["target_id"]==receiver["identity"]["id"]
                event=target.receive_json()
                assert event["type"]=="poke" and event["sender_id"]==sender["identity"]["id"] and event["target_id"]==receiver["identity"]["id"]
                assert set(event)=={"type","room_id","event_id","sender_id","sender_name","target_id"}
                assert event["sender_name"]=="发送者"
                ping(observer);ping(distant)
                assert poke(ws,receiver["identity"]["id"])["code"]=="rate_limit"
                assert poke(ws,other["identity"]["id"])["code"]=="poke_unavailable"
                assert poke(ws,sender["identity"]["id"])["code"]=="poke_self"
                assert poke(ws,bystander["identity"]["id"],room=rid)["code"]=="poke_room_changed"
                # Unknown fields cannot disguise messages, identities, or arbitrary bridge actions.
                assert poke(ws,bystander["identity"]["id"],bridge_opt_in=True)["code"]=="invalid_payload"
                ping(observer);ping(distant);ping(target)
                with Session(e) as db:
                    assert db.query(ChatMessage).count()==0
                assert c.get(url("/rooms/1/messages"),headers=headers(sender)).json()["items"]==[]

def test_target_and_sender_access_checked_at_click(fixture):
    c,e=fixture;sender=login(c,"发起者");receiver=login(c,"接收者");target_id=receiver["identity"]["id"]
    with peer(c,sender) as ws,peer(c,receiver) as target:
        assert ws.receive_json()["type"]=="presence"
        with Session(e) as db:
            ban=ChatModeration(identity_id=target_id,kind="ban",room_id=1,is_active=True);db.add(ban);db.commit()
        assert poke(ws,target_id)["code"]=="poke_unavailable"
        with Session(e) as db:
            db.query(ChatModeration).delete()
            db.add(ChatModeration(identity_id=sender["identity"]["id"],kind="mute",room_id=1,is_active=True))
            db.commit()
        assert poke(ws,target_id)["code"]=="muted"
        ping(target)
        with Session(e) as db:
            assert db.query(ChatMessage).count()==0

def test_sender_attempt_limit_and_offline_targets(fixture):
    c,e=fixture;sender=login(c,"限频测试");target=login(c,"离线茶友")
    with peer(c,sender) as ws:
        for _ in range(6):
            assert poke(ws,target["identity"]["id"])["code"]=="poke_unavailable"
        assert poke(ws,target["identity"]["id"])["code"]=="rate_limit"