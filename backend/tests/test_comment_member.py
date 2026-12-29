"""Native comment membership attribution; never claim historical anonymous rows."""
import unittest
from datetime import datetime,timedelta
from uuid import uuid4
from unittest.mock import patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine,inspect,text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.core.database import get_db,engine as real_engine
from app.models.site_comment import SiteComment
from app.models.site_config import SiteConfig
from app.models.chat import ChatIdentity,ChatModeration,ChatSettings
from app.models.chat_account import ChatMemberAccount,ChatMemberSession,ChatWalineAccount
from app.models.chat_guest import ChatVerifiedGuest,ChatGuestDevice,ChatGuestAccess
from app.models.chat_profile import ChatProfile
from app.models.island_passport import IslandPassport
from app.api.v1.chat_public import router as chat_router
from app.services.chat_service import _token
from app.services.comment_service import ensure_comment_identity_schema
from public_sections import router

class CommentMemberTest(unittest.TestCase):
    def setUp(self):
        self.engine=create_engine("sqlite://",connect_args={"check_same_thread":False},poolclass=StaticPool)
        for m in (SiteComment,SiteConfig,ChatIdentity,ChatModeration,ChatSettings,ChatMemberAccount,ChatMemberSession,ChatWalineAccount,ChatVerifiedGuest,ChatGuestDevice,ChatGuestAccess,ChatProfile,IslandPassport):m.__table__.create(self.engine)
        self.Session=sessionmaker(bind=self.engine)
        self.member="eychat_"+"a"*43;self.guest="eychat_"+"b"*43;self.expired="eychat_"+"c"*43
        with self.Session.begin() as db:
            db.add_all([ChatIdentity(id=id,public_id=str(uuid4()),nickname="真正会员" if id==1 else "访客",role=role,source="local",avatar_url="/images/design-preview-avatar-1.svg",token_hash=_token(token) if role=="guest" else str(id)*64,expires_at=datetime.utcnow()+timedelta(days=days)) for id,role,token,days in [(1,"member",self.member,1),(2,"guest",self.guest,1),(3,"member",self.expired,-1)]])
            db.add_all([ChatMemberAccount(id=1,identity_id=1,username="member_one",password_hash="fixture"),ChatMemberAccount(id=3,identity_id=3,username="expired_member",password_hash="fixture")])
            db.add_all([ChatMemberSession(account_id=1,token_hash=_token(self.member),expires_at=datetime.utcnow()+timedelta(days=1)),ChatMemberSession(account_id=3,token_hash=_token(self.expired),expires_at=datetime.utcnow()-timedelta(days=1))])
            db.add(SiteComment(page_key="guestbook",nickname="真正会员",content="旧匿名评论",status="approved"))
        app=FastAPI();app.include_router(router);app.include_router(chat_router)
        def dep():
            with self.Session() as db:yield db
        app.dependency_overrides[get_db]=dep
        self.client=TestClient(app)
        self.block=patch.object(real_engine,"connect",side_effect=AssertionError("operator DB forbidden"));self.block.start()
        self.rate=patch("public_sections.check_rate_limit",return_value=None);self.rate.start()
    def tearDown(self):
        self.rate.stop();self.block.stop();self.client.close();self.engine.dispose()
    def post(self,token=None,**kw):
        return self.client.post("/public/comments",headers={"Authorization":"Bearer "+token} if token else {},json={"page_key":"guestbook","nickname":"伪造昵称","email":"secret@example.invalid","website":"https://example.invalid","content":"合成留言","is_owner":True,"is_member":True,"chat_identity_id":999,**kw})
    def test_member_verified_and_old_anonymous_not_claimed(self):
        data=self.client.get("/public/comments/identity",headers={"Authorization":"Bearer "+self.member})
        self.assertEqual(data.status_code,200,data.text)
        self.assertEqual(data.json(),{"nickname":"真正会员","avatar_url":"/images/design-preview-avatar-1.svg"})
        self.assertIn("no-store",data.headers["cache-control"])
        r=self.post(self.member);self.assertEqual(r.status_code,200,r.text);c=r.json()["comment"]
        self.assertEqual(c["nickname"],"真正会员");self.assertTrue(c["is_member"]);self.assertFalse(c["is_owner"])
        self.assertEqual(c["website"],"");self.assertNotIn("chat_identity_id",c);self.assertNotIn("secret@example.invalid",r.text)
        with self.Session() as db:
            row=db.get(SiteComment,c["id"]);self.assertEqual(row.chat_identity_id,1);self.assertIsNone(row.email)
        r=self.post();self.assertEqual(r.status_code,200,r.text);self.assertFalse(r.json()["comment"]["is_member"])
        rows=self.client.get("/public/comments?page_key=guestbook").json()["items"]
        self.assertFalse(next(c for c in rows if c["content"]=="旧匿名评论")["is_member"])
    def test_invalid_roles_expiration_origin_and_policy(self):
        for token in (self.guest,self.expired,"eychat_"+"z"*43,"admin-jwt-not-accepted"):
            self.assertEqual(self.post(token).status_code,401)
        r=self.client.post("/public/comments",headers={"Authorization":"Bearer "+self.member,"Origin":"https://evil.invalid"},json={"page_key":"guestbook","content":"unsafe"});self.assertEqual(r.status_code,403)
        self.assertEqual(self.post(self.member,hp="bot").status_code,400)
        with self.Session.begin() as db:
            db.add(SiteConfig(site_name="fixture",appearance_settings={"extras":{"comments":{"requireModeration":True,"blockedKeywords":"禁止词"}}}))
        self.assertEqual(self.post(self.member,content="包含禁止词").status_code,422)
        self.assertEqual(self.post(self.member).json()["status"],"pending")
    def test_real_registration_login_logout_comment(self):
        r=self.client.post("/public/chat/account/register",json={"username":"comment_fixture","nickname":"注册岛民","password":"fixture12345!"})
        self.assertEqual(r.status_code,200,r.text)
        token=r.json()["token"];identity_id=r.json()["identity"]["id"]
        r=self.post(token,nickname="冒充站主");self.assertEqual(r.status_code,200,r.text)
        self.assertEqual(r.json()["comment"]["nickname"],"注册岛民")
        logged=self.client.post("/public/chat/account/login",json={"username":"comment_fixture","password":"fixture12345!"})
        self.assertEqual(logged.status_code,200,logged.text)
        self.assertEqual(logged.json()["identity"]["id"],identity_id)
        out=self.client.post("/public/chat/account/logout",headers={"Authorization":"Bearer "+token})
        self.assertEqual(out.status_code,200,out.text)
        self.assertEqual(self.post(token).status_code,401)
        self.assertEqual(self.post(logged.json()["token"]).status_code,200)

    def test_strict_passport_rejects_anon_and_unverified_but_keeps_members(self):
        with patch.dict("os.environ",{"WALINE_PASSPORT_REQUIRED":"true"}):
            self.assertEqual(self.post().status_code,401)
            self.assertEqual(self.post(self.guest).status_code,401)
            self.assertEqual(self.post(self.member).status_code,200)
            with self.Session.begin() as db:
                db.add(ChatVerifiedGuest(identity_id=2,email_hash="a"*64))
            r=self.post(self.guest)
            self.assertEqual(r.status_code,200,r.text)
            self.assertTrue(r.json()["comment"]["is_member"])
            self.assertNotIn("secret@example.invalid",r.text)
            self.assertEqual(self.client.get("/public/comments?page_key=guestbook").status_code,200)
    def test_additive_column_preserves_existing_row(self):
        legacy=create_engine("sqlite://")
        with legacy.begin() as conn:
            conn.execute(text("CREATE TABLE site_comments (id INTEGER PRIMARY KEY, nickname VARCHAR(60))"))
            conn.execute(text("INSERT INTO site_comments(id,nickname) VALUES (1,'old')"))
            ensure_comment_identity_schema(conn);ensure_comment_identity_schema(conn)
            self.assertIn("chat_identity_id",{c["name"] for c in inspect(conn).get_columns("site_comments")})
            self.assertEqual(conn.execute(text("SELECT nickname,chat_identity_id FROM site_comments")).first(),("old",None))
        legacy.dispose()

