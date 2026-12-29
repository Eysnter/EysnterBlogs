from datetime import timedelta
from pathlib import Path

ALEMBIC_ROOT = Path(__file__).resolve().parents[1] / 'alembic'
from uuid import uuid4
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from app.models.chat import ChatIdentity,ChatRoom,ChatMessage,ChatSettings
from app.services.chat_service import ensure_chat_schema,ChatHub,utcnow
from app.services.chat_members import touch_participant,set_listed,member_page
from app.services.chat_notifications import addressed_ids
import pytest

def test_directory_opt_in_acl_restart():
    engine=create_engine('sqlite://')
    ensure_chat_schema(engine)
    with Session(engine) as db:
        room=db.get(ChatRoom,1)
        users=[ChatIdentity(public_id=str(uuid4()),nickname=n,role='guest',source='local',token_hash=str(i)*64,expires_at=utcnow()+timedelta(days=1),is_active=True) for i,n in enumerate(['A','B','C'],1)]
        db.add_all(users);db.commit()
        a,b,c=users
        touch_participant(db,room,a);touch_participant(db,room,b)
        assert member_page(db,a,room,online_ids=set())['items']==[]
        set_listed(db,a,room,True);set_listed(db,b,room,True)
        page=member_page(db,a,room,online_ids=set(),limit=1)
        assert len(page['items'])==1 and page['next_after']
        assert set(page['items'][0])=={'identity','online','activity'}
        assert member_page(db,None,room,online_ids=set())['items']==[]
        assert member_page(db,a,room,online_ids=set(),q='C')['items']==[]
        set_listed(db,b,room,False)
        assert len(member_page(db,a,room,online_ids=set())['items'])==1
        room.is_public=False;db.commit()
        from app.services.chat_service import ChatError
        with pytest.raises(ChatError):member_page(db,a,room,online_ids=set())
def test_addressed_targets():
    engine=create_engine('sqlite://');ensure_chat_schema(engine)
    with Session(engine) as db:
        def msg(i,author,room=1,**kw):
            m=ChatMessage(id=i,identity_id=author,room_id=room,client_id=str(uuid4()),text='x',**kw);db.add(m);db.flush();return m
        root=msg(1,2); reply=msg(2,3); other=msg(3,4,2); removed=msg(4,5,retracted_at=utcnow())
        main=msg(5,1,reply_to_id=2,thread_root_id=1)
        assert addressed_ids(db,main,mentions=[1,2,3])==[2,3]
        main.reply_to_id=other.id;main.thread_root_id=removed.id
        assert addressed_ids(db,main,mentions=[1,2])==[2]
        main.retracted_at=utcnow()
        assert addressed_ids(db,main,mentions=[2])==[]
def test_two_sockets_leave_reload_and_public_profile(tmp_path,monkeypatch):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from sqlalchemy.pool import StaticPool
    from app.api.v1.chat_public import router
    from app.api.v1.chat_profile import router as profiles
    from app.models.chat_profile import ensure_chat_profile_schema
    from app.core.database import get_db
    from app.services.chat_service import chat_hub,_RATE_BUCKETS
    engine=create_engine('sqlite://',connect_args={'check_same_thread':False},poolclass=StaticPool)
    ensure_chat_schema(engine);ensure_chat_profile_schema(engine)
    chat_hub.peers.clear();_RATE_BUCKETS.clear()
    app=FastAPI();app.include_router(router);app.include_router(profiles)
    def override():
        with Session(engine) as db:yield db
    app.dependency_overrides[get_db]=override
    origin='http://127.0.0.1:13471'
    base='/public/chat'
    with TestClient(app) as client:
        a=client.post(base+'/session',json={'nickname':'Guest-A'}).json()
        h={'Authorization':'Bearer '+a['token'],'Origin':origin}
        auth={'type':'auth','token':a['token'],'room_id':1}
        with client.websocket_connect(base+'/ws',headers={'Origin':origin}) as one:
            one.send_json(auth);assert one.receive_json()['type']=='ready';assert one.receive_json()['online_count']==1
            with client.websocket_connect(base+'/ws',headers={'Origin':origin}) as two:
                two.send_json(auth);assert two.receive_json()['type']=='ready';assert two.receive_json()['online_count']==1
                assert one.receive_json()['online_count']==1
                assert not client.get(base+'/rooms/1/members',headers=h).json()['choice_made']
                assert client.patch(base+'/rooms/1/members/me',headers=h,json={'listed':True}).json()['choice_made']
                assert one.receive_json()['type']=='members_changed';assert two.receive_json()['type']=='members_changed'
                res=client.patch(base+'/profile/me?room_id=1',headers=h,json={'nickname':'Guest-A-new','status':'away'})
                assert res.status_code==200,res.text
                event=one.receive_json()
                assert event['type']=='profile' and event['identity']['nickname']=='Guest-A-new'
                assert 'token_hash' not in repr(event) and 'source_avatar_available' not in repr(event)
                assert one.receive_json()['items'][0]['nickname']=='Guest-A-new'
                assert two.receive_json()['type']=='profile'
                assert two.receive_json()['type']=='presence'
                two.close();assert one.receive_json()['online_count']==1
            one.close()
        assert client.get(base+'/rooms/1/presence',headers=h).json()['online_count']==0
        page=client.get(base+'/rooms/1/members',headers=h).json()
        assert page['items'][0]['online'] is False and page['choice_made']
        assert client.get(base+'/rooms/1/members').json()['items']==[]
        assert client.get(base+'/rooms/1/presence').headers['cache-control']=='private, no-store'
        assert client.patch(base+'/rooms/1/members/me',headers=h,json={'listed':True,'public_listed':True}).json()['public_listed']
        anonymous=client.get(base+'/rooms/1/members')
        assert anonymous.headers['cache-control']=='private, no-store'
        assert anonymous.json()['items'][0]['identity']['nickname']=='Guest-A-new'
        assert not anonymous.json()['items'][0]['online']
        assert 'public_id' not in anonymous.json()['items'][0]['identity']
        assert client.patch(base+'/rooms/1/members/me',headers=h,json={'listed':True,'public_listed':False}).status_code==200
        assert client.get(base+'/rooms/1/members').json()['items']==[]
        # Simulated restart: persistence survives; new hub starts with zero peers.
        with Session(engine) as db:
            me=db.get(ChatIdentity,a['identity']['id']);room=db.get(ChatRoom,1)
            assert member_page(db,me,room,set(ChatHub().presence(1)['items']))['items'][0]['online'] is False
        with client.websocket_connect(base+'/ws',headers={'Origin':origin}) as again:
            again.send_json(auth);assert again.receive_json()['type']=='ready';assert again.receive_json()['online_count']==1
            assert client.get(base+'/rooms/1/members',headers=h).json()['items'][0]['online']
            again.close()
        assert client.patch(base+'/rooms/1/members/me',headers=h,json={'listed':False}).status_code==200
        assert client.get(base+'/rooms/1/members',headers=h).json()=={'items':[],'next_after':None,'listed':False,'choice_made':True,'public_listed':False}
    engine.dispose()
def test_member_migration_single_head_and_reentry():
    from alembic.script import ScriptDirectory
    from alembic.config import Config
    from alembic.migration import MigrationContext
    from alembic.operations import Operations
    from sqlalchemy import inspect
    cfg=Config();cfg.set_main_option('script_location',str(ALEMBIC_ROOT))
    scripts=ScriptDirectory.from_config(cfg);assert scripts.get_heads()==['f5a82c7d0e1f']
    assert scripts.get_revision('f5a82c7d0e1f').down_revision=='f5a82c7d0e1e'
    assert scripts.get_revision('f5a82c7d0e1a').down_revision=='f5a82c7d0e19'
    engine=create_engine('sqlite://')
    from importlib.util import spec_from_file_location,module_from_spec
    spec=spec_from_file_location('participant_migration',ALEMBIC_ROOT / 'versions/f5a82c7d0e1a_chat_room_participants.py')
    rev=module_from_spec(spec);spec.loader.exec_module(rev)
    with engine.begin() as conn:
        with Operations.context(MigrationContext.configure(conn)):
            rev.upgrade();rev.upgrade()
            assert 'chat_room_participants' in inspect(conn).get_table_names()
            assert conn.exec_driver_sql('SELECT COUNT(*) FROM chat_room_participants').scalar()==0
            assert {'room_id','identity_id','listed','choice_made','activity_day'}<=set(c['name'] for c in inspect(conn).get_columns('chat_room_participants'))
    engine.dispose()


def test_public_directory_consent_and_revoke():
    from app.services.chat_service import ChatError
    engine=create_engine('sqlite://')
    ensure_chat_schema(engine)
    with Session(engine) as db:
        room=db.get(ChatRoom,1)
        users=[ChatIdentity(public_id=str(uuid4()),nickname=n,role='member',source='local',token_hash=str(i)*64,expires_at=utcnow()+timedelta(days=1),is_active=True) for i,n in enumerate(['old','public','other'],1)]
        db.add_all(users);db.commit()
        old,public,other=users
        set_listed(db,old,room,True)
        for person in users[1:]:assert set_listed(db,person,room,True,public_listed=True)['public_listed']
        page=member_page(db,None,room,{public.id},limit=1)
        assert page['items']==[{'identity':{'id':public.id,'nickname':'public','avatar_url':None,'role':'member','source':'local'},'online':True,'activity':'earlier'}]
        assert page['next_after']==public.id and not page['public_listed']
        assert member_page(db,None,room,set(),after=public.id)['items'][0]['identity']['id']==other.id
        assert len(member_page(db,old,room,set())['items'])==3
        assert member_page(db,None,room,set(),q='old')['items']==[]
        assert set_listed(db,public,room,True)['public_listed']
        assert not set_listed(db,public,room,False)['public_listed']
        assert not set_listed(db,public,room,True)['public_listed']
        assert member_page(db,None,room,set(),q='public')['items']==[]
        room.is_public=False;db.commit()
        with pytest.raises(ChatError):member_page(db,None,room,set())
        from app.models.chat import ChatModeration
        room.is_public=True;db.commit()
        db.add(ChatModeration(identity_id=other.id,room_id=room.id,kind='ban',is_active=True));db.commit()
        assert not member_page(db,None,room,set())['items']
        old.expires_at=utcnow()-timedelta(seconds=1);db.commit()
        assert old.id not in [v['identity']['id'] for v in member_page(db,None,room,{other.id})['items']]
    engine.dispose()

def test_public_directory_startup_upgrade():
    from app.models.chat_members import ensure_chat_member_schema
    from sqlalchemy import inspect
    engine=create_engine('sqlite://')
    with engine.begin() as conn:
        conn.exec_driver_sql('CREATE TABLE chat_room_participants (id INTEGER PRIMARY KEY, room_id INTEGER NOT NULL, identity_id INTEGER NOT NULL, listed BOOLEAN NOT NULL DEFAULT 0, choice_made BOOLEAN NOT NULL DEFAULT 0, activity_day DATE NOT NULL)')
        conn.exec_driver_sql("INSERT INTO chat_room_participants VALUES (1,1,1,1,1,'2026-12-27')")
        from alembic.migration import MigrationContext
        from alembic.operations import Operations
        from importlib.util import spec_from_file_location,module_from_spec
        spec=spec_from_file_location('public_directory_migration',ALEMBIC_ROOT / 'versions/f5a82c7d0e1f_chat_public_directory.py')
        rev=module_from_spec(spec);spec.loader.exec_module(rev)
        with Operations.context(MigrationContext.configure(conn)):
            rev.upgrade();rev.upgrade()
        ensure_chat_member_schema(conn);ensure_chat_member_schema(conn)
        assert 'public_listed' in {c['name'] for c in inspect(conn).get_columns('chat_room_participants')}
        assert tuple(conn.exec_driver_sql('SELECT listed,choice_made,public_listed FROM chat_room_participants').one())==(1,1,0)
    engine.dispose()
