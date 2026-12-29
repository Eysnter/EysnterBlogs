import asyncio
import time
from sqlalchemy import event
from sqlalchemy.orm import Session
from uuid import uuid4
from app.models.chat import ChatMessage
from app.services.chat_service import ChatHub
from tests.test_chat_core import fixture, login, headers, url

class Socket:
    def __init__(self, slow=False):
        self.slow=slow
        self.received=[]
        self.closed=False
    async def send_json(self,event):
        if self.slow: await asyncio.sleep(10)
        self.received.append(event)
    async def close(self,code=1000):
        self.closed=True

def test_slow_socket_does_not_delay_fast_fanout():
    async def scenario():
        hub=ChatHub()
        slow,fast=Socket(True),Socket()
        await hub.connect(slow,{"id":1},1)
        await hub.connect(fast,{"id":2},1)
        before=time.monotonic()
        await hub.broadcast(1,{"type":"typing","active":True})
        print("slow-peer fanout s:",time.monotonic()-before)
        assert time.monotonic()-before<0.2
        await asyncio.sleep(0.01)
        assert fast.received[-1]["active"] is True
        for _ in range(40): await hub.broadcast(1,{"type":"typing","active":True})
        await asyncio.sleep(.02)
        assert slow not in hub.peers
        await hub.disconnect(fast)
    asyncio.run(scenario())

def test_history_query_count_bounded(fixture):
    client,engine=fixture
    s=login(client)
    with Session(engine) as db:
        db.add_all([ChatMessage(room_id=1,identity_id=s["identity"]["id"],client_id=str(uuid4()),text=f"message {i}") for i in range(100)])
        db.commit()
    queries=[]
    def record(*args): queries.append(args[2])
    event.listen(engine,"before_cursor_execute",record)
    try:
        response=client.get(url("/rooms/1/messages"),params={"limit":100},headers=headers(s))
        assert response.status_code==200 and len(response.json()["items"])==100
        print("history SQL count:",len(queries))
        assert len(queries)<=24, len(queries)
    finally: event.remove(engine,"before_cursor_execute",record)


def test_rich_page_matches_single_serializer(fixture):
    from tests.test_chat_core import send
    from tests.test_chat_extensions import uploaded,png
    client,engine=fixture
    a=login(client,"Alice");b=login(client,"Bob")
    img=uploaded(client,a,png(),"image.png","image")
    root,_=send(client,a,"root",attachment_ids=[img["id"]])
    reply,_=send(client,b,"reply",reply_to_id=root["id"],thread_root_id=root["id"],mention_ids=[a["identity"]["id"]])
    poll,_=send(client,a,"",poll={"question":"Which?","options":["A","B"],"multiple":True})
    mid=poll["id"]
    option=poll["poll"]["options"][0]["id"]
    base=f"/rooms/1/messages/{mid}"
    client.post(url(base+"/poll/vote"),headers=headers(b),json={"option_ids":[option]})
    client.post(url(base+"/favorite"),headers=headers(b),json={"active":True})
    client.post(url(base+"/reactions"),headers=headers(b),json={"emoji":"ok","active":True})
    for auth in ({},headers(b),headers(a)):
        page=client.get(url("/rooms/1/messages"),headers=auth).json()["items"]
        for row in page:
            one=client.get(url(f"/rooms/1/messages/{row['id']}"),headers=auth).json()
            assert row==one

def test_100_peer_fanout_and_bounded_queues():
    import tracemalloc
    async def scenario():
        tracemalloc.start()
        hub=ChatHub();peers=[Socket() for _ in range(100)]
        for i,peer in enumerate(peers):await hub.connect(peer,{"id":i+1},1)
        started=time.perf_counter()
        for i in range(20):
            await hub.broadcast(1,{"type":"typing","id":i})
            await asyncio.sleep(.002)
        await asyncio.gather(*(hub.flush(p) for p in peers))
        elapsed=time.perf_counter()-started
        current,peak=tracemalloc.get_traced_memory();tracemalloc.stop()
        print("100 peer deliveries:",sum(len(p.received) for p in peers),"elapsed_s:",round(elapsed,3),"peak_bytes:",peak)
        assert sum(len(p.received) for p in peers)==2000
        assert len(hub.peers)==100
        assert all(p.queue.maxsize==32 for p in hub.peers.values())
        await hub.disconnect_room(1)
        await asyncio.sleep(.01)
        assert not hub.peers
        assert all(p.closed for p in peers)
    asyncio.run(scenario())

def test_upload_worker_capacity_returns_retryable_limit(fixture):
    from app.api.v1.chat_public import _UPLOAD_SLOTS
    from tests.test_chat_extensions import png
    client,engine=fixture
    actor=login(client)
    assert all(_UPLOAD_SLOTS.acquire(blocking=False) for _ in range(4))
    try:
        response=client.post(url("/attachments"),headers=headers(actor),data={"room_id":1},files={"file":("test.png",png(),"image/png")})
        assert response.status_code==429
        assert response.json()["detail"]["code"]=="upload_busy"
    finally:
        for _ in range(4):_UPLOAD_SLOTS.release()
    response=client.post(url("/attachments"),headers=headers(actor),data={"room_id":1},files={"file":("test.png",png(),"image/png")})
    assert response.status_code==200
