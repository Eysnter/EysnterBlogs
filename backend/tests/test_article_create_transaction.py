"""Offline real article route; storage and application DB are isolated."""
from unittest.mock import patch, Mock
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool
from app.api.v1.md_files import router
from app.api.deps import get_current_active_superuser, get_current_active_user
from app.core.database import get_db, engine as application_engine
from app.models.user import User
from app.models.md_file import MDFile
from app.models.md_file_revision import MDFileRevision
import app.services.md_file as md_service

@pytest.fixture
def scenario():
    guard=patch.object(application_engine,'connect',side_effect=AssertionError('real DB forbidden'));guard.start()
    eng=create_engine('sqlite://',connect_args={'check_same_thread':False},poolclass=StaticPool)
    User.__table__.create(eng);MDFile.__table__.create(eng);MDFileRevision.__table__.create(eng)
    user=User(id=1,username='fixture',email='fixture@example.com',hashed_password='fake',is_superuser=True,is_active=True)
    with Session(eng) as db:db.add(user);db.commit()
    store={};storage=Mock();counter=[0]
    def upload(**kwargs):
        counter[0]+=1;name=('public/' if kwargs['is_public'] else 'private/')+str(counter[0])+'.md';store[name]=kwargs['content'];return {'object_name':name,'size':len(kwargs['content']),'etag':f'fixture-{counter[0]}'}
    storage.upload_content.side_effect=upload;storage.get_file_url.side_effect=lambda name,presigned=False:'/fake/'+name;storage.get_file_content.side_effect=store.__getitem__;storage.delete_file.side_effect=lambda key: store.pop(key,None) is not None
    app=FastAPI();app.include_router(router,prefix='/md-files')
    def db_session():
        with Session(eng) as db:yield db
    app.dependency_overrides[get_db]=db_session;app.dependency_overrides[get_current_active_superuser]=lambda:User(id=1,username='fixture',is_superuser=True,is_active=True);app.dependency_overrides[get_current_active_user]=app.dependency_overrides[get_current_active_superuser]
    with patch.object(md_service,'_minio_singleton',storage),patch.object(md_service,'invalidate_cache_on_file_update'),patch('app.services.rss.rss_service.clear_cache'):
        with TestClient(app,raise_server_exceptions=False) as client:yield client,eng,store,storage
    eng.dispose();guard.stop()

PAYLOAD={'title':'Fixture','filename':'fixture.md','content':'# first','is_public':False}

@pytest.mark.parametrize('title',['','   ','a'*201])
def test_create_rejects_invalid_title(scenario,title):
    client,eng,store,storage=scenario
    response=client.post('/md-files/',json={**PAYLOAD,'title':title})
    assert response.status_code==422, response.text
    assert not store

def test_create_failed_commit_removes_uploaded_object(scenario):
    client,eng,store,storage=scenario
    with patch.object(Session,'commit',side_effect=OSError('synthetic commit failure')):
        result=client.post('/md-files/',json=PAYLOAD)
    assert result.status_code==500
    with Session(eng) as db:assert db.scalars(select(MDFile)).all()==[]
    assert not store

def test_create_url_failure_removes_uploaded_object(scenario):
    client,eng,store,storage=scenario
    storage.get_file_url.side_effect=OSError('synthetic URL failure')
    assert client.post('/md-files/',json=PAYLOAD).status_code==500
    assert not store

def test_create_metadata_failure_does_not_misreport_saved_article(scenario):
    client,eng,store,storage=scenario
    with patch.object(md_service.MDMetadataService,'parse_and_store_metadata',side_effect=OSError('synthetic metadata failure')):
        response=client.post('/md-files/',json=PAYLOAD)
    assert response.status_code==200,response.text
    with Session(eng) as db:assert len(db.scalars(select(MDFile)).all())==1
    assert len(store)==1

def test_private_create_update_public_readback(scenario):
    client,eng,store,storage=scenario
    result=client.post('/md-files/',json=PAYLOAD);assert result.status_code==200,result.text
    first=result.json();assert first['is_public'] is False and first['proxy_url'];key=first['id']
    assert client.get(f'/md-files/{key}/content').json()['content']=='# first'
    assert client.get(f'/md-files/public/{key}').status_code==404
    result=client.put(f'/md-files/{key}',json={'content':'# edited','is_public':True,'pinned':True});assert result.status_code==200,result.text
    assert result.json()['is_public'] is True and result.json()['pinned'] is True
    assert client.get(f'/md-files/{key}/content').json()['content']=='# edited'
    assert client.get(f'/md-files/public/{key}').status_code==200
    assert len(store)==1 and list(store)[0].startswith('public/')
    with Session(eng) as db:assert db.scalars(select(MDFileRevision)).one().content=='# first'