"""Diary statistics are read-only and scoped to test fixtures in in-memory SQLite."""
import unittest
from datetime import date, datetime, timedelta
from uuid import uuid4
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.models.chat import ChatIdentity, ChatRoom, ChatMessage, ChatReaction, ChatAttachment, ChatMessageAttachment
from app.services.chat_diary import calendar_bounds, diary_stats
from app.services.chat_service import ChatError

class DiaryTests(unittest.TestCase):
    def setUp(self):
        self.engine=create_engine("sqlite://",poolclass=StaticPool,connect_args={"check_same_thread":False})
        for model in (ChatIdentity,ChatRoom,ChatMessage,ChatReaction,ChatAttachment,ChatMessageAttachment):
            model.__table__.create(self.engine)
        self.Session=sessionmaker(bind=self.engine)
        self.end=date(2025,1,3)
        def ts(day,hour):return datetime(2025,1,day,hour)
        with self.Session.begin() as db:
            db.add_all([ChatRoom(id=1,slug="a",title="a"),ChatRoom(id=2,slug="b",title="b")])
            for iid,active in [(1,True),(2,True),(3,False)]:
                db.add(ChatIdentity(id=iid, public_id=str(uuid4()), nickname=f"DiaryFixture{iid}", token_hash=str(iid)*64, expires_at=ts(8,0),is_active=active))
            for mid,room,uid,day,hour,txt,retract,reply in [
                (1,1,1,3,6,"你好",False,None),(2,1,2,3,23,"夜",False,1),(3,1,1,2,8,"历史",False,None),
                (4,1,1,3,8,"撤回",True,None),(5,2,1,3,6,"other room",False,None),(6,1,3,3,12,"hidden identity",False,None),
                (7,1,2,4,2,"future",False,None)]:
                db.add(ChatMessage(id=mid,room_id=room,identity_id=uid,client_id=str(uuid4()),created_at=ts(day,hour),text=txt,retracted_at=ts(day,hour) if retract else None,reply_to_id=reply))
            for aid,kind in [(10,"image"),(11,"sticker"),(12,"image")]:
                db.add(ChatAttachment(id=aid,room_id=1,identity_id=1,storage_key=str(aid)*16,mime="image/webp",size=10,width=1,height=1,kind=kind))
            db.flush()
            db.get(ChatMessage,1).attachment_id=10
            db.add_all([ChatMessageAttachment(message_id=1,attachment_id=10,position=0),ChatMessageAttachment(message_id=1,attachment_id=11,position=1),ChatMessageAttachment(message_id=4,attachment_id=12,position=0)])
            db.add_all([ChatReaction(message_id=1,identity_id=2,emoji="👍",created_at=ts(3,7)),ChatReaction(message_id=2,identity_id=1,emoji="👍",created_at=ts(3,23)),ChatReaction(message_id=4,identity_id=2,emoji="🧪",created_at=ts(3,9)),ChatReaction(message_id=5,identity_id=2,emoji="💀",created_at=ts(3,9))])
    def tearDown(self):self.engine.dispose()
    def test_one_day_actual_room_events(self):
        with self.Session() as db:
            x=diary_stats(db,1,1,end_date=self.end)
        self.assertEqual(x["messages"],3);self.assertEqual(x["start_date"],"2025-01-03");self.assertEqual(x["end_date"],"2025-01-03")
        self.assertEqual(x["images"],1);self.assertEqual(x["stickers"],1);self.assertEqual(x["early_messages"],1);self.assertEqual(x["night_messages"],1)
        self.assertEqual(x["top_reactions"],[{"emoji":"👍","count":2}]);self.assertEqual([r["identity"]["id"] for r in x["leaders"]],[1,2])
        self.assertEqual(set(x["leaders"][0]["identity"]),{"id","nickname","role"});self.assertNotIn("token_hash",str(x))
    def test_personal_and_historical(self):
        with self.Session() as db:
            x=diary_stats(db,1,7,1,self.end)
        self.assertEqual(x["messages"],2);self.assertEqual(x["active_days"],2);self.assertEqual(x["characters"],4)
        self.assertEqual(x["replies_received"],1);self.assertEqual(x["reactions_received"],1);self.assertEqual(x["reactions_given"],1)
        self.assertEqual(x["top_reactions"],[{"emoji":"👍","count":1}]);self.assertNotIn("leaders",x)
        self.assertEqual(len(x["timeline"]),7);self.assertEqual(x["timeline"][-1],{"date":"2025-01-03","messages":1})
    def test_empty_and_invalid_range(self):
        with self.Session() as db:
            x=diary_stats(db,1,1,end_date=date(2020,1,1))
        self.assertEqual(x["messages"],0);self.assertEqual(x["top_reactions"],[]);self.assertEqual(x["leaders"],[])
        for days,end in [(2,self.end),(100,self.end),(7,date.today()+timedelta(days=2)),(1,date(1969,1,1))]:
            with self.assertRaises(ChatError):calendar_bounds(days,end)

if __name__=="__main__":unittest.main()
