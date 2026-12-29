"""Isolated admin management contracts. No external services or operator DB."""
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
import pytest
from fastapi import FastAPI, HTTPException, Depends
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.api.deps import get_current_active_superuser, get_current_active_user, get_db
from app.core.database import engine as application_engine
from app.api.v1 import links, site_config, scheduler_api, comments
from app.models.link import Link, FriendApplication
from app.models.site_config import SiteConfig
from app.models.scheduled_task import ScheduledTask
from app.models.site_comment import SiteComment

@pytest.fixture
def isolated_admin():
    eng=create_engine('sqlite://',connect_args={'check_same_thread':False},poolclass=StaticPool)
    for model in (Link, FriendApplication, SiteConfig, ScheduledTask, SiteComment):
        model.__table__.create(eng)
    Session=sessionmaker(bind=eng)
    app=FastAPI()
    app.include_router(links.router,prefix='/links')
    app.include_router(site_config.router,prefix='/site-config')
    app.include_router(scheduler_api.router,prefix='/scheduler')
    app.include_router(comments.router,prefix='/comments',dependencies=[Depends(get_current_active_superuser)])
    def db():
        with Session() as s: yield s
    state={'admin':True}
    def role():
        if not state['admin']: raise HTTPException(status_code=403,detail='forbidden')
        return SimpleNamespace(id=1,is_active=True,is_superuser=True)
    app.dependency_overrides[get_db]=db
    app.dependency_overrides[get_current_active_superuser]=role
    app.dependency_overrides[get_current_active_user]=role
    with patch.object(application_engine,'connect',side_effect=AssertionError('real DB forbidden')), TestClient(app) as client:
        yield client,Session,state
    eng.dispose()

def test_link_crud_and_reject_unauthorized(isolated_admin):
    c,_,state=isolated_admin
    payload={'name':'Fixture link','url':'https://fixture.invalid','category':'fixture','is_active':True,'image_type':'external'}
    r=c.post('/links/',json=payload); assert r.status_code==200,r.text
    id=r.json()['id']
    r=c.put(f'/links/{id}',json={'name':'Fixture edited','is_active':False,'tags':'alpha,beta'});assert r.status_code==200,r.text
    assert c.get(f'/links/{id}').json()['name']=='Fixture edited'
    result=c.get('/links/list',params={'include_inactive':True}).json()
    assert any(x['id']==id and not x['is_active'] for x in result['items'])
    state['admin']=False
    assert c.delete(f'/links/{id}').status_code==403
    state['admin']=True
    assert c.delete(f'/links/{id}').status_code==200
    assert c.get(f'/links/{id}').status_code==404

def test_friend_application_approval_reject_and_delete(isolated_admin):
    c,Session,state=isolated_admin
    with Session.begin() as db:
        a=FriendApplication(name='Fixture applicant',url='https://fixture.invalid/app',category='friend')
        b=FriendApplication(name='Fixture rejected',url='https://fixture.invalid/rej',category='friend')
        db.add_all([a,b]);db.flush();aid,bid=a.id,b.id
    assert c.get('/links/applications').json()['pending_count']==2
    state['admin']=False
    assert c.post(f'/links/applications/{aid}/approve',json={}).status_code==403
    state['admin']=True
    r=c.post(f'/links/applications/{aid}/approve',json={'category':'fixture','is_mutual':True});assert r.status_code==200,r.text
    assert r.json()['link']['name']=='Fixture applicant'
    assert r.json()['application']['status']=='approved'
    assert c.get('/links/applications').json()['pending_count']==1
    assert c.post(f'/links/applications/{bid}/reject',json={'review_note':'fixture'}).json()['status']=='rejected'
    assert c.delete(f'/links/applications/{bid}').status_code==200

def test_site_create_update_branding_id_and_denial(isolated_admin):
    c,Session,state=isolated_admin
    r=c.post('/site-config/',json={'site_name':'Fixture','is_active':True});assert r.status_code==200,r.text
    id=r.json()['id']
    r=c.put(f'/site-config/{id}',json={'site_name':'Fixture updated','site_signature':'test'});assert r.status_code==200,r.text
    assert c.get('/site-config/active').json()['site_name']=='Fixture updated'
    assert c.put('/site-config/admin-branding',json={'brandName':'Fixture desk'}).json()['config_id']==id
    assert c.get('/site-config/active').json()['appearance_settings']['admin']['brandName']=='Fixture desk'
    state['admin']=False
    assert c.put(f'/site-config/{id}',json={'site_name':'blocked'}).status_code==403

def test_scheduler_routes_use_mocked_executor_not_jobs(isolated_admin):
    c,_,state=isolated_admin
    with patch.object(scheduler_api.scheduler,'get_job_names',return_value=['fixture']), \
         patch.object(scheduler_api.scheduler,'get_all_status',return_value=[{'name':'fixture','description':'fixture','trigger':'interval','schedule':'daily'}]), \
         patch.object(scheduler_api.scheduler,'enable_job',new=AsyncMock(return_value=True)) as enable, \
         patch.object(scheduler_api.scheduler,'disable_job',new=AsyncMock(return_value=True)) as disable, \
         patch.object(scheduler_api.scheduler,'run_job_now',new=AsyncMock(return_value={'success':True})) as run:
        assert c.get('/scheduler/tasks').json()['total']==1
        assert c.get('/scheduler/tasks/fixture').status_code==200
        assert c.post('/scheduler/tasks/fixture/enable').json()['is_enabled'] is True
        assert c.post('/scheduler/tasks/fixture/disable').json()['is_enabled'] is False
        assert c.post('/scheduler/tasks/fixture/run').json()['success'] is True
        enable.assert_awaited_once_with('fixture');disable.assert_awaited_once_with('fixture');run.assert_awaited_once_with('fixture')
        state['admin']=False
        assert c.post('/scheduler/tasks/fixture/run').status_code==403
        run.assert_awaited_once_with('fixture')


def test_comment_moderation_reply_and_delete(isolated_admin):
    c,Session,state=isolated_admin
    with Session.begin() as db:
        row=SiteComment(page_key='guestbook',nickname='Fixture visitor',content='Fixture comment',status='pending')
        db.add(row);db.flush();cid=row.id
    assert c.get('/comments',params={'status':'pending'}).json()['total']==1
    state['admin']=False
    assert c.patch(f'/comments/{cid}',json={'status':'approved'}).status_code==403
    state['admin']=True
    with patch('app.api.v1.comments.read_comment_settings',return_value={'siteName':'Fixture Blog','ownerAvatar':''}):
        r=c.post(f'/comments/{cid}/reply',json={'content':'Fixture reply'});assert r.status_code==200,r.text
        assert r.json()['is_owner'] is True
    assert c.get('/comments',params={'status':'approved'}).json()['total']==2
    r=c.patch(f'/comments/{cid}',json={'status':'hidden','is_pinned':True});assert r.status_code==200,r.text
    assert r.json()['status']=='hidden' and r.json()['is_pinned']
    assert c.delete(f'/comments/{cid}').status_code==200
    assert c.get('/comments').json()['total']==0
