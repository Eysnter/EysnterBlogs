"""Isolated search, room ACL and context regressions (never production history)."""
from datetime import datetime
from uuid import uuid4
from sqlalchemy.orm import Session
from app.models.chat import ChatIdentity, ChatMessage, ChatModeration, ChatRoom
from tests.test_chat_core import fixture, headers, login, url


def seed(fixture):
    client, engine = fixture
    cat = login(client, "岛民小猫")
    dog = login(client, "岛民小狗")
    with Session(engine) as db:
        other_room = ChatRoom(slug="secret-tea", title="Secret Tea", is_public=False)
        db.add(other_room); db.flush()
        private_id = other_room.id
        records = [
            (1, cat, "茶杯 100% 上一天", datetime(2026, 12, 25, 15, 59, 59)),
            (1, cat, "茶杯 100% 当日零点", datetime(2026, 12, 25, 16)),
            (1, dog, "茶杯 100% 当日清晨", datetime(2026, 12, 26, 2)),
            (private_id, cat, "茶杯 私人房间", datetime(2026, 12, 26, 3)),
            (1, cat, "茶杯 已撤回秘密", datetime(2026, 12, 26, 4)),
            (1, cat, "茶杯 100% 当日末尾", datetime(2026, 12, 26, 15, 59, 59)),
            (1, cat, "茶杯 100% 下一天", datetime(2026, 12, 26, 16)),
        ]
        rows = []
        for room_id, person, text, created_at in records:
            row = ChatMessage(room_id=room_id, identity_id=person["identity"]["id"], client_id=str(uuid4()), text=text, created_at=created_at, retracted_at=created_at if "已撤回" in text else None)
            db.add(row); db.flush(); rows.append(row.id)
        db.commit()
    return client, engine, cat, dog, private_id, rows


def test_filters_utc8_boundaries_and_cursor(fixture):
    client, _, cat, _, _, ids = seed(fixture)
    path = url("/rooms/1/messages")
    read = lambda p: client.get(path, params=p, headers=headers(cat))
    params = {"q": "茶杯 100%", "nickname": "小猫", "start_date": "2026-12-26", "end_date": "2026-12-26", "limit": 1}
    first = read(params)
    assert first.status_code == 200, first.text
    assert "no-store" in first.headers["cache-control"]
    assert [x["id"] for x in first.json()["items"]] == [ids[5]]
    assert first.json()["has_more"] and first.json()["next_before"] == ids[5]
    second = read({**params, "before": first.json()["next_before"]}).json()
    assert [x["id"] for x in second["items"]] == [ids[1]] and not second["has_more"]
    assert [x["id"] for x in read({"nickname":"小狗"}).json()["items"]] == [ids[2]]
    assert [x["id"] for x in read({"start_date":"2026-12-27"}).json()["items"]] == [ids[6]]
    assert [x["id"] for x in read({"end_date":"2026-12-25"}).json()["items"]] == [ids[0]]
    assert [x["id"] for x in read({"start_date":"2026-12-26","end_date":"2026-12-26"}).json()["items"]] == [ids[1],ids[2],ids[5]]
    assert read({"nickname":"%"}).json()["items"] == []
    assert read({"q":"_"}).json()["items"] == []
    assert read({"nickname":"' OR 1=1 --"}).json()["items"] == []
    assert ids[4] in [x["id"] for x in read({}).json()["items"]]  # legacy timeline retains withdrawal marker
    assert ids[4] not in [x["id"] for x in read({"nickname":"小猫"}).json()["items"]]


def test_context_is_room_local_and_withdrawal_redacted(fixture):
    client, engine, cat, _, private_id, ids = seed(fixture)
    target = url(f"/rooms/1/messages/{ids[2]}/context")
    res = client.get(target, headers=headers(cat))
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["target_id"] == ids[2]
    assert [x["id"] for x in data["items"]] == [ids[0],ids[1],ids[2],ids[4],ids[5],ids[6]]
    assert data["items"][3]["text"] == "" and data["items"][3]["retracted_at"]
    assert "token_hash" not in res.text and "email" not in res.text and "私人房间" not in res.text
    assert client.get(url(f"/rooms/1/messages/{ids[3]}/context"), headers=headers(cat)).status_code == 404
    assert client.get(url(f"/rooms/{private_id}/messages/{ids[3]}/context"),headers=headers(cat)).status_code == 403
    assert client.get(url(f"/rooms/{private_id}/messages"),params={"nickname":"小猫"},headers=headers(cat)).status_code == 403
    with Session(engine) as db:
        db.add(ChatModeration(identity_id=cat["identity"]["id"],kind="ban",room_id=1,is_active=True));db.commit()
    assert client.get(target,headers=headers(cat)).status_code == 403
    assert client.get(url("/rooms/1/messages"),params={"nickname":"小猫"},headers=headers(cat)).status_code == 403


def test_invalid_search_dates_rejected(fixture):
    client, _, cat, _, _, _ = seed(fixture)
    path=url("/rooms/1/messages")
    for params in ({"start_date":"2026-02-30"},{"end_date":"2026-12-1"},{"start_date":"2026-12-26T00:00:00Z"},{"start_date":"2026-12-27","end_date":"2026-12-26"},{"start_date":"0001-01-01"},{"end_date":"9999-12-31"},{"nickname":"x"*41}):
        assert client.get(path,params=params,headers=headers(cat)).status_code == 422, params

def test_context_window_bounded(fixture):
    client, engine, cat, _, _, _ = seed(fixture)
    with Session(engine) as db:
        rows=[]
        for i in range(45):
            row=ChatMessage(room_id=1,identity_id=cat["identity"]["id"],client_id=str(uuid4()),text=f"context {i}")
            db.add(row);db.flush();rows.append(row.id)
        db.commit()
    response=client.get(url(f"/rooms/1/messages/{rows[22]}/context"),headers=headers(cat))
    assert response.status_code==200 and "no-store" in response.headers["cache-control"]
    result=response.json();assert result["target_id"]==rows[22]
    assert [x["id"] for x in result["items"]]==rows[7:38]