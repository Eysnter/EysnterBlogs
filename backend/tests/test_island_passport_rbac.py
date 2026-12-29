import unittest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from app.models.user import User
from app.models.refresh_session import RefreshSession
from app.schemas.user import UserUpdate
from app.services.user import UserService
from app.core.exceptions import ForbiddenException
class LastOwnerTest(unittest.TestCase):
    def test_last_owner_cannot_be_deactivated(self):
        engine=create_engine("sqlite://")
        User.__table__.create(engine)
        RefreshSession.__table__.create(engine)
        Session=sessionmaker(bind=engine)
        with Session.begin() as db:
            db.add(User(id=1,username="fixture-owner",email="owner@example.org",hashed_password="fixture",is_superuser=True,is_active=True))
        with Session() as db:
            with self.assertRaises(ForbiddenException): UserService.update_user(db,1,UserUpdate(is_active=False))
        engine.dispose()

from datetime import datetime,timedelta
from uuid import uuid4
from unittest.mock import patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from app.core.database import get_db,engine as application_engine
from app.core.global_exceptions import register_exception_handlers
from app.models.base import Base
from app.models.chat import ChatIdentity,ChatRoom,ChatSettings,ChatMessage,ChatModeration
from app.models.chat_account import ChatMemberAccount,ChatMemberSession
from app.models.chat_guest import ChatVerifiedGuest
from app.models.island_passport_rbac import IslandPassportAuthorization,IslandPassportAudit
from app.services.auth import AuthService
from app.services.chat_service import _token
from app.services.island_passport_rbac import public_identity_authorization
from app.api.v1 import island_passport_admin,chat_public,users
# All fixtures are isolated and every privileged endpoint uses its real dependency.
class PassportRBACTest(unittest.TestCase):
    def setUp(self):
        self.engine=create_engine("sqlite://",connect_args={"check_same_thread":False},poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        self.Session=sessionmaker(bind=self.engine)
        self.raw="eychat_"+"m"*43
        now=datetime.utcnow()
        with self.Session.begin() as db:
            db.add_all([User(id=1,username="owner-fixture",email="owner@example.org",hashed_password="fixture",is_active=True,is_superuser=True),
                        User(id=2,username="ordinary-fixture",email="ordinary@example.org",hashed_password="fixture",is_active=True,is_superuser=False),
                        User(id=3,username="second-owner",email="other-owner@example.org",hashed_password="fixture",is_active=True,is_superuser=True)])
            db.add(ChatSettings(id=1,enabled=True,allow_guest_read=True,allow_guest_write=True))
            for i,public,active in ((1,True,True),(2,True,True),(3,False,True),(4,True,False)):
                db.add(ChatRoom(id=i,slug=f"fixture-{i}",title=f"Fixture room {i}",is_public=public,is_active=active))
            for i,role,adminid,active in [(1,"member",None,True),(2,"guest",None,True),(3,"admin",1,True),(4,"guest",None,True),(5,"member",None,False),(6,"member",None,True)]:
                db.add(ChatIdentity(id=i,public_id=str(uuid4()),nickname=f"fixture-identity-{i}",role=role,source="local",admin_user_id=adminid,token_hash=(str(i)*64),expires_at=now+timedelta(days=1),is_active=active))
            db.flush()
            db.add_all([ChatMemberAccount(id=1,identity_id=1,username="member-fixture",password_hash="fixture",is_active=True),ChatMemberAccount(id=5,identity_id=5,username="inactive-fixture",password_hash="fixture",is_active=False),ChatVerifiedGuest(identity_id=4,email_hash="a"*64)])
            db.add(ChatMemberSession(account_id=1,token_hash=_token(self.raw),expires_at=now+timedelta(hours=1)))
            for message,room,author in [(1,1,2),(2,2,2),(3,1,3),(4,3,2),(5,1,2),(6,1,2)]:
                db.add(ChatMessage(id=message,room_id=room,identity_id=author,client_id=str(uuid4()),text="fixture-content",created_at=now-timedelta(hours=1)))
        app=FastAPI();register_exception_handlers(app);app.include_router(island_passport_admin.router);app.include_router(chat_public.router);app.include_router(users.router,prefix="/api/v1/users")
        def dep():
            with self.Session() as db:yield db
        app.dependency_overrides[get_db]=dep
        self.client=TestClient(app)
        self.block=patch.object(application_engine,"connect",side_effect=AssertionError("actual operator database forbidden"));self.block.start()
        self.owner=self._jwt(1);self.ordinary=self._jwt(2);self.other_owner=self._jwt(3)
        self.public={"Authorization":"Bearer "+self.raw};self.base="/api/v1/island-passports/admin"
    def tearDown(self):
        self.block.stop();self.client.close();self.engine.dispose()
    def _jwt(self,id):
        with self.Session.begin() as db:
            user=db.get(User,id);refresh=AuthService.issue_refresh_token(db,user);access=AuthService.issue_access_token(user,refresh)
        return {"Authorization":"Bearer "+access}
    def change(self,target=1,**payload):
        return self.client.patch(f"{self.base}/{target}/authorization",headers=self.owner,json={"revision":0,"verified_badge":True,"grants":[{"role":"chat_moderator","scope":"room:1"}],"reason":"fixture explicit permission",**payload})
    def retract(self,room,message):
        return self.client.post(f"/public/chat/rooms/{room}/messages/{message}/retract",headers=self.public)
    def test_admin_session_isolation_and_no_secret_fields(self):
        path=self.base+"/"
        self.assertEqual(self.client.get(path).status_code,401)
        self.assertEqual(self.client.get(path,headers=self.public).status_code,401)
        self.assertEqual(self.client.get(path,headers=self.ordinary).status_code,403)
        r=self.client.get(path,headers=self.owner)
        self.assertEqual(r.status_code,200,r.text)
        self.assertNotIn("token_hash",r.text);self.assertNotIn("email_hash",r.text);self.assertNotIn("password_hash",r.text)
        kinds={i["id"]:i["kind"] for i in r.json()["items"]}
        self.assertEqual(kinds[1],"resident");self.assertEqual(kinds[4],"email_verified");self.assertEqual(kinds[3],"owner");self.assertEqual(kinds[6],"guest")
        available={r["role"]:r["enabled"] for r in r.json()["available_roles"]}
        self.assertEqual(available,{"chat_moderator":True,"comment_moderator":False,"content_editor":False})
        self.assertEqual({r["id"] for r in self.client.get(path,headers=self.owner).json()["rooms"]},{1,2})
    def test_scope_validation_and_badge_separation(self):
        for grants in [[{"role":"chat_moderator","scope":"room:3"}],[{"role":"chat_moderator","scope":"room:4"}],[{"role":"chat_moderator","scope":"room:999"}],[{"role":"chat_moderator","scope":"all"}],[{"role":"comment_moderator","scope":"comment:*"}],[{"role":"content_editor","scope":"all"}],[{"role":"owner","scope":"all"}],[{"role":"chat_moderator","scope":"room:1"}]*2]:
            self.assertEqual(self.change(grants=grants).status_code,422,grants)
        for target in [2,3,5,6]:
            self.assertEqual(self.change(target=target).status_code,403,target)
        self.assertEqual(self.change(reason="   ").status_code,422)
        self.assertEqual(self.change(verified_badge="true").status_code,422)
        badge_only=self.change(target=4,grants=[])
        self.assertEqual(badge_only.status_code,200,badge_only.text)
        self.assertTrue(badge_only.json()["verified_badge"])
        self.assertEqual(badge_only.json()["capabilities"],[])
        with self.Session() as db:
            self.assertEqual(db.query(IslandPassportAudit).count(),1)
    def test_room_profile_marker_has_no_private_grants(self):
        from app.api.v1.chat_profile import router as profile_router
        self.client.app.include_router(profile_router)
        self.assertEqual(self.change(target=4,grants=[{"role":"chat_moderator","scope":"room:2"}]).status_code,200)
        with self.Session.begin() as db:
            db.add(ChatMessage(id=7,room_id=1,identity_id=4,client_id=str(uuid4()),text="fixture-profile"))
        base="/public/chat/profile/users/4?room_id="
        r=self.client.get(base+"1",headers=self.public)
        self.assertEqual(r.status_code,200,r.text)
        self.assertEqual(r.json()["passport_marker"],{"kind":"email_verified","verified_badge":True,"moderator_here":False})
        self.assertNotIn("room:2",r.text)
        self.assertNotIn("capabilities",r.json())
        self.assertEqual(self.client.get(base+"3",headers=self.public).status_code,403)
        self.assertEqual(self.change(target=4,revision=1,grants=[{"role":"chat_moderator","scope":"room:1"}]).status_code,200)
        self.assertTrue(self.client.get(base+"1",headers=self.public).json()["passport_marker"]["moderator_here"])
    def test_real_room_scoped_retract_and_immediate_revocation(self):
        self.assertEqual(self.retract(1,1).status_code,403)
        r=self.change()
        self.assertEqual(r.status_code,200,r.text)
        detail=r.json();self.assertEqual(detail["revision"],1);self.assertEqual(detail["capabilities"],["chat.retract"]);self.assertEqual(len(detail["audits"]),1)
        with self.Session() as db:
            self.assertEqual(db.get(ChatIdentity,1).role,"member")
            self.assertEqual(public_identity_authorization(db,db.get(ChatIdentity,1))["capabilities"],[{"name":"chat.retract","scope":"room:1"}])
        self.assertEqual(self.change().status_code,409)
        self.assertEqual(self.retract(2,2).status_code,403)
        self.assertEqual(self.retract(1,3).status_code,403)
        self.assertEqual(self.retract(3,4).status_code,403)
        result=self.retract(1,1);self.assertEqual(result.status_code,200,result.text)
        with self.Session.begin() as db:
            msg=db.get(ChatMessage,1);self.assertIsNotNone(msg.retracted_at);self.assertEqual(msg.retracted_by,1);self.assertIsNone(msg.retracted_by_admin_id)
            db.add(ChatModeration(identity_id=1,room_id=1,kind="mute",is_active=True))
        self.assertEqual(self.retract(1,5).status_code,403)
        with self.Session.begin() as db:db.query(ChatModeration).delete()
        revoked=self.change(revision=1,verified_badge=True,grants=[])
        self.assertEqual(revoked.status_code,200,revoked.text)
        self.assertEqual(revoked.json()["capabilities"],[])
        self.assertEqual(len(revoked.json()["audits"]),2)
        self.assertEqual(self.retract(1,6).status_code,403)
        self.assertEqual(self.client.get(self.base+"/",headers=self.public).status_code,401)
    def test_owner_status_audit_and_last_owner_guard(self):
        r=self.client.put("/api/v1/users/3",headers=self.owner,json={"is_active":False})
        self.assertEqual(r.status_code,200,r.text)
        with self.Session() as db:
            self.assertEqual(db.query(IslandPassportAudit).filter_by(target_type="admin_user",target_id=3).count(),1)
            with self.assertRaises(ForbiddenException):UserService.update_user(db,1,UserUpdate(is_active=False),actor_id=1)
        self.assertEqual(self.client.get(self.base+"/",headers=self.other_owner).status_code,401)

