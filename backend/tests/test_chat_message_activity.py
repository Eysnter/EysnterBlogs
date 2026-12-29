from datetime import timedelta
from uuid import uuid4
import json
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from app.models.chat import ChatRoom, ChatIdentity, ChatMessage, ChatReaction, ChatReadReceipt, ChatModeration
from app.models.chat_members import ChatRoomParticipant
from app.services.chat_service import ensure_chat_schema, utcnow, ChatError
from app.services.chat_message_activity import message_activity, LIST_LIMIT


@pytest.fixture
def fixture():
    from sqlalchemy.pool import StaticPool
    engine=create_engine("sqlite://",connect_args={"check_same_thread":False},poolclass=StaticPool)
    ensure_chat_schema(engine)
    with Session(engine) as db:
        room=db.get(ChatRoom,1)
        other=ChatRoom(slug="other-test",title="Other test",is_public=True,is_active=True,kind="text")
        db.add(other)
        people=[]
        for i in range(8):
            person=ChatIdentity(public_id=str(uuid4()),nickname=f"Identity-{i}",role="member",source="local",
                token_hash=str(i+1)*64,expires_at=utcnow()+timedelta(days=1),is_active=True)
            people.append(person);db.add(person)
        db.flush()
        author, listed, anonymous, opted_out, expired, banned, from_elsewhere, viewer = people
        expired.expires_at=utcnow()-timedelta(days=1)
        for person in [listed,expired,banned]:
            db.add(ChatRoomParticipant(room_id=room.id,identity_id=person.id,listed=True,choice_made=True,activity_day=utcnow().date()))
        db.add(ChatRoomParticipant(room_id=room.id,identity_id=opted_out.id,listed=False,choice_made=True,activity_day=utcnow().date()))
        db.add(ChatRoomParticipant(room_id=other.id,identity_id=from_elsewhere.id,listed=True,choice_made=True,activity_day=utcnow().date()))
        db.add(ChatModeration(identity_id=banned.id,room_id=room.id,kind="ban",is_active=True))
        msg=ChatMessage(identity_id=author.id,room_id=room.id,client_id=str(uuid4()),text="test")
        db.add(msg);db.flush()
        for who in people[:-1]:
            db.add(ChatReadReceipt(identity_id=who.id,room_id=room.id,message_id=msg.id))
            db.add(ChatReaction(identity_id=who.id,message_id=msg.id,emoji="👍"))
        db.add(ChatReadReceipt(identity_id=viewer.id,room_id=other.id,message_id=msg.id+999))
        db.commit()
        yield db, room, other, msg, people
    engine.dispose()


def test_activity_minimum_disclosure(fixture):
    db, room, other, msg, people=fixture
    author,listed,anonymous,opted_out,expired,banned,from_elsewhere,viewer=people
    result=message_activity(db,author,room,msg.id)
    assert result["readers"]["total"]==6 and result["readers"]["hidden"]==5
    assert [item["identity"]["id"] for item in result["readers"]["items"]]==[listed.id]
    assert result["reactions"][0]["total"]==7
    assert set(i["identity"]["id"] for i in result["reactions"][0]["items"])=={author.id,listed.id}
    encoded=json.dumps(result,ensure_ascii=False)
    for person in [anonymous,opted_out,expired,banned,from_elsewhere]:
        assert person.nickname not in encoded and person.public_id not in encoded and person.token_hash not in encoded
    for group in [result["readers"],result["reactions"][0]]:
        for item in group["items"]:
            assert len(item["day"])==10 and set(item["identity"])=={"id","nickname","avatar_url","role"}
    # Opted-out member only sees own reaction, never receives another person's reader list.
    self_result=message_activity(db,opted_out,room,msg.id)
    assert self_result["readers"] is None
    assert set(i["identity"]["id"] for i in self_result["reactions"][0]["items"])=={opted_out.id,listed.id}
    # UI is allowed to display aggregates only for the others.
    assert self_result["reactions"][0]["hidden"]==5


def test_activity_room_access_and_revocation(fixture):
    db, room, other, msg, people=fixture
    author,listed,anonymous,opted_out,expired,banned,from_elsewhere,viewer=people
    for who,where,code in [(None,room,401),(banned,room,403),(expired,room,401),(author,other,404)]:
        with pytest.raises(ChatError) as caught:
            message_activity(db,who,where,msg.id)
        assert caught.value.status==code
    room.is_public=False;db.commit()
    with pytest.raises(ChatError) as caught: message_activity(db,viewer,room,msg.id)
    assert caught.value.status==403
    room.is_public=True;room.is_active=False;db.commit()
    with pytest.raises(ChatError) as caught:message_activity(db,author,room,msg.id)
    assert caught.value.status==404
    room.is_active=True;msg.retracted_at=utcnow();db.commit()
    with pytest.raises(ChatError) as caught:message_activity(db,author,room,msg.id)
    assert caught.value.status==404


def test_activity_opt_out_immediately_respected(fixture):
    db, room, other, msg, people=fixture
    author,listed,*_=people
    row=db.query(ChatRoomParticipant).filter_by(room_id=room.id,identity_id=listed.id).one()
    row.listed=False;db.commit()
    result=message_activity(db,author,room,msg.id)
    assert result["readers"]["items"]==[] and result["readers"]["hidden"]==6
    assert result["reactions"][0]["hidden"]==6

def test_http_activity_route_origin_bearer_cache_and_id_binding(fixture):
    from pathlib import Path
    import importlib.util
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from app.core.database import get_db
    from app.services.chat_service import _token
    db,room,other,msg,people=fixture
    author,listed,*_=people
    token="eychat_"+"A"*43
    author.role="guest";author.token_hash=_token(token);db.commit()
    # Use integrated route once it is applied, otherwise exercise the reviewed
    # candidate route without modifying the shared public router.
    path=Path("app/api/v1/chat_public.py")
    if '/messages/{message_id}/activity' not in path.read_text(encoding="utf-8"):
        path=Path("../web/.local/chat-message-activity-stage/backend/app/api/v1/chat_public.py")
    spec=importlib.util.spec_from_file_location("message_activity_route_candidate",path)
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    app=FastAPI();app.include_router(module.router)
    def override():
        with Session(db.get_bind()) as request_db: yield request_db
    app.dependency_overrides[get_db]=override
    with TestClient(app) as client:
        url=f"/public/chat/rooms/{room.id}/messages/{msg.id}/activity"
        auth={"Authorization":"Bearer "+token,"Origin":"http://127.0.0.1:13471"}
        assert client.get(url).status_code==401
        assert client.get(url,headers={**auth,"Origin":"https://evil.invalid"}).status_code==403
        assert client.get(url+"?token=fixture",headers=auth).status_code==400
        assert client.post(url,headers=auth).status_code==405
        assert client.get(f"/public/chat/rooms/{other.id}/messages/{msg.id}/activity",headers=auth).status_code==404
        good=client.get(url,headers=auth)
        assert good.status_code==200 and "no-store" in good.headers["cache-control"]
        assert good.json()["readers"]["items"][0]["identity"]["id"]==listed.id
