"""Opt-in real Waline fixture check; never contacts a normal deployed service."""
from pathlib import Path
import json
import os
import pytest
from sqlalchemy.orm import Session
from tests.test_chat_core import fixture, headers, url, send
from app.models.chat import ChatIdentity, ChatRoom
from app.models.chat_account import ChatWalineAccount

def test_real_waline_fixture(fixture,monkeypatch):
    if os.getenv("CHAT_WALINE_ISOLATED_TEST")!="1":pytest.skip("isolated service fixture required")
    root=Path(__file__).resolve().parents[2]
    payload=json.loads((root/".local"/"waline-fixture-tokens.json").read_text(encoding="utf-8-sig"))
    assert payload["origin"]=="http://127.0.0.1:18391"
    c,e=fixture
    monkeypatch.setenv("WALINE_INTERNAL_ORIGIN",payload["origin"])
    monkeypatch.setenv("WALINE_PUBLIC_URL","/waline")
    monkeypatch.setenv("WALINE_AUTH_ISSUER","isolated-waline-fixture")
    def exchange(key):
        response=c.post(url("/account/waline"),json={"token":payload[key]})
        assert response.status_code==200
        return response.json()
    assert c.post(url("/account/waline"),json={"token":"invalid-real-fixture"}).status_code==401
    a=exchange("memberToken")
    b=exchange("memberToken")
    admin=exchange("adminToken")
    assert a["identity"]==b["identity"] and a["token"]!=b["token"]
    assert a["identity"]["role"]==admin["identity"]["role"]=="member"
    assert a["provider"]==admin["provider"]=="waline"
    assert a["identity"]["id"]!=admin["identity"]["id"]
    send(c,a,"provider-isolated-test")
    with Session(e) as db:
        assert db.query(ChatWalineAccount).count()==2
        assert all(x.admin_user_id is None for x in db.query(ChatIdentity).all())
        db.add(ChatRoom(slug="secret-room",title="Secret",is_public=False));db.commit()
        rid=db.query(ChatRoom).filter_by(slug="secret-room").one().id
    assert c.get(url(f"/rooms/{rid}/messages"),headers=headers(admin)).status_code==403
    assert c.post(url("/account/logout"),headers=headers(a)).status_code==200
    assert c.get(url("/account/me"),headers=headers(a)).status_code==401
    assert c.get(url("/account/me"),headers=headers(b)).status_code==200
    assert exchange("memberToken")["identity"]==a["identity"]
