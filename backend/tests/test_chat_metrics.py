"""Admin-only, process-scoped observability; isolated synthetic fixtures."""
import unittest
from datetime import datetime,timedelta
from uuid import uuid4
from types import SimpleNamespace
from unittest.mock import patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine,event
from sqlalchemy.pool import StaticPool
from sqlalchemy.orm import sessionmaker
from app.api.v1 import chat_admin
from app.core.database import get_db,engine as operator_engine
from app.core.security import create_access_token
from app.models.user import User
from app.models.refresh_session import RefreshSession
from app.models.chat import ChatMessage,ChatRoom,ChatReport,ChatModeration
from app.services.chat_service import chat_hub
from app.services.chat_metrics import ProcessSampler

class ChatMetricsTest(unittest.TestCase):
    def setUp(self):
        self.engine=create_engine("sqlite://",connect_args={"check_same_thread":False},poolclass=StaticPool)
        for model in (User,RefreshSession,ChatRoom,ChatMessage,ChatReport,ChatModeration):model.__table__.create(self.engine)
        self.Session=sessionmaker(bind=self.engine)
        now=datetime.utcnow()
        with self.Session.begin() as db:
            for i,n,admin in ((1,"owner",True),(2,"limited",False)):
                db.add(User(id=i,username=n,email=n+"@example.invalid",hashed_password="fixture",is_active=True,is_superuser=admin))
                db.add(RefreshSession(user_id=i,jti=n+"-session",expires_at=now+timedelta(days=1)))
            db.add_all([ChatRoom(id=1,slug="a",title="private room"),ChatRoom(id=2,slug="b",title="hidden",is_active=False)])
            db.add_all([ChatMessage(id=i,room_id=1,identity_id=1,client_id=str(uuid4()),text="PRIVATE-DO-NOT-LEAK",created_at=now-timedelta(days=2) if i==2 else now,retracted_at=now if i==3 else None) for i in (1,2,3)])
        self.app=FastAPI()
        self.app.include_router(chat_admin.router,prefix="/api/v1/chat-admin")
        def isolated():
            with self.Session() as db:yield db
        self.app.dependency_overrides[get_db]=isolated
        self.client=TestClient(self.app)
        self.operator=patch.object(operator_engine,"connect",side_effect=AssertionError("operator DB forbidden"));self.operator.start()
        self.owner={"Authorization":"Bearer "+create_access_token("owner",user_id=1,refresh_jti="owner-session")}
        self.limited={"Authorization":"Bearer "+create_access_token("limited",user_id=2,refresh_jti="limited-session")}
        self.peers=patch.object(chat_hub,"peers",{
            object():SimpleNamespace(room_id=1,identity={"id":1,"nickname":"SECRET-NICK"}),
            object():SimpleNamespace(room_id=1,identity={"id":1,"nickname":"SECRET-NICK"}),
            object():SimpleNamespace(room_id=2,identity={"id":1,"nickname":"SECRET-NICK"}),
            object():SimpleNamespace(room_id=1,identity={"id":2,"nickname":"SECRET-NICK"}),
        });self.peers.start()
    def tearDown(self):
        self.peers.stop();self.operator.stop();self.client.close();self.engine.dispose()
    def test_metrics_real_jwt_summary_only_readonly(self):
        endpoint="/api/v1/chat-admin/metrics"
        self.assertEqual(self.client.get(endpoint).status_code,401)
        self.assertEqual(self.client.get(endpoint,headers=self.limited).status_code,403)
        self.assertEqual(self.client.get(endpoint,headers={"Authorization":"Bearer eychat_fixture"}).status_code,401)
        self.assertEqual(self.client.get("/public/chat/metrics").status_code,404)
        statements=[]
        @event.listens_for(self.engine,"before_cursor_execute")
        def capture(conn,cursor,stmt,*args):statements.append(stmt.strip().split()[0].upper())
        r=self.client.get(endpoint,headers=self.owner)
        self.assertEqual(r.status_code,200,r.text);x=r.json()
        self.assertEqual(x["scope"],"api_process")
        self.assertEqual(x["connections"],{"websockets":4,"unique_identities":2,"room_seats":3,"occupied_rooms":2})
        self.assertEqual(x["database"]["rooms"],2);self.assertEqual(x["database"]["active_rooms"],1)
        self.assertEqual(x["database"]["messages_total"],3);self.assertEqual(x["database"]["messages_24h"],2)
        self.assertEqual(x["database"]["messages_retracted"],1)
        self.assertGreaterEqual(x["database"]["query_ms"],0)
        self.assertIn("no-store",r.headers["cache-control"])
        self.assertNotIn("PRIVATE-DO-NOT-LEAK",r.text);self.assertNotIn("SECRET-NICK",r.text)
        self.assertEqual(set(statements),{"SELECT"})
    def test_cpu_sampler_baseline_and_nonnegative_delta(self):
        s=ProcessSampler()
        with patch("app.services.chat_metrics.time.monotonic",side_effect=[1.0,3.0,3.1]),patch("app.services.chat_metrics.time.process_time",side_effect=[2.0,3.0,3.1]),patch("app.services.chat_metrics.current_rss_bytes",return_value=1234):
            self.assertIsNone(s.sample()["cpu_percent_one_core"])
            self.assertEqual(s.sample()["cpu_percent_one_core"],50)
            self.assertEqual(s.sample()["cpu_percent_one_core"],50)
