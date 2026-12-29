"""Offline, actual FastAPI content-management route contract; no operator DB or network."""
import socket
from unittest.mock import Mock, AsyncMock
import pytest
from fastapi import FastAPI, Depends
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool
from app.api import deps
from app.api.v1 import albums, anime_watchlist, bills, changelogs, diaries, music_libraries, music_tracks, projects, resource_links, simple_about, skills, sponsors, timelines
from app.core.database import engine as actual_engine, get_db
from app.core.global_exceptions import register_exception_handlers
from app.models.base import Base
from app.models.user import User
from app.services.minio_service import minio_service
from app.services.netease_service import netease_service

@pytest.fixture
def content_client(monkeypatch):
    def forbid(*a, **k):
        raise AssertionError("operator database or outbound network forbidden")
    monkeypatch.setattr(actual_engine, "connect", forbid)
    tables = ['users','about_files','albums','photos','anime_watchlist','diaries','diary_images','music_libraries','music_tracks','project_info','project_language','resource_links','site_bills','site_changelogs','skills','skill_periods','sponsors','timelines']
    db_engine=create_engine("sqlite://", connect_args={"check_same_thread":False},poolclass=StaticPool)
    Base.metadata.create_all(db_engine,tables=[Base.metadata.tables[n] for n in tables])
    with Session(db_engine) as db:
        db.add(User(id=17,username="content-fixture",email="fixture@example.invalid",hashed_password="fixture-not-a-real-password",is_superuser=True,is_active=True))
        db.commit()
    def db_dep():
        with Session(db_engine) as db:
            yield db
    owner=lambda:User(id=17,username='content-fixture',is_superuser=True,is_active=True)
    app=FastAPI()
    modules={'albums':albums,'anime-watchlist':anime_watchlist,'bills':bills,'changelogs':changelogs,'diaries':diaries,'music-libraries':music_libraries,'music-tracks':music_tracks,'projects':projects,'resource-links':resource_links,'about':simple_about,'skills':skills,'sponsors':sponsors,'timelines':timelines}
    for name,module in modules.items():
        app.include_router(module.router,prefix='/api/v1/'+name,dependencies=[Depends(deps.get_current_active_superuser)])
    register_exception_handlers(app)
    app.dependency_overrides[get_db]=db_dep
    app.dependency_overrides[deps.get_db]=db_dep
    for d in [deps.get_current_active_superuser,deps.get_current_active_user,deps.get_current_user_optional,deps.get_current_user]:
        app.dependency_overrides[d]=owner
    objects={}
    def upload_content(content,filename,folder,is_public=False):
        key=folder+'/'+str(len(objects)+1)+'-'+filename
        objects[key]=content
        return {'object_name':key,'size':len(content.encode()),'etag':'fixture'}
    def put_object(*args,**kwargs):
        key=kwargs.get("object_name") or args[1]
        data=kwargs.get("data") or args[2]
        objects[key]=data.read()
        return Mock()
    monkeypatch.setattr(minio_service.client,'put_object',put_object)
    monkeypatch.setattr(minio_service,'upload_content',upload_content)
    monkeypatch.setattr(minio_service,'get_file_url',lambda name,*a,**k:'https://fixture.invalid/'+name)
    monkeypatch.setattr(minio_service,'delete_file',lambda name,*a,**k:objects.pop(name,None))
    monkeypatch.setattr(minio_service,'extract_metadata_from_bilibili_url',lambda *a,**k:{'title':'Fixture Anime','cover_image_url':'https://fixture.invalid/cover.png','description':'mock metadata'})
    monkeypatch.setattr(simple_about,'_about_files_table_ready',False)
    monkeypatch.setattr(projects.project_parser_service,'extract_project_info',lambda url:{'name':'Fixture Project','description':'fixture','url':url,'platform':'github','owner':'fixture','repository_name':'demo','stars_count':3,'forks_count':1,'language_stats':{}})
    fake_tracks=[{'id':10101,'name':'Synthetic fixture','ar':[{'name':'fixture artist'}],'al':{'name':'fixture album','picUrl':''},'dt':30000}]
    monkeypatch.setattr(netease_service,'get_playlist_detail',AsyncMock(return_value={'playlist':{'name':'Fixture compilation','description':'synthetic data only','tracks':fake_tracks}}))
    with TestClient(app,raise_server_exceptions=False) as client:
        # Windows uses a local socketpair to bootstrap the in-process event loop.
        # Deny actual socket connections only after creating that test portal.
        with monkeypatch.context() as net_guard:
            net_guard.setattr(socket.socket, "connect", forbid)
            net_guard.setattr(socket, "create_connection", forbid)
            yield client,objects,db_engine
    db_engine.dispose()

def req(c,method,path,status=None,**kw):
    r=c.request(method,'/api/v1'+path,**kw)
    assert r.status_code in (status if isinstance(status,tuple) else (status,) if status else (200,201,204)), (method,path,r.status_code,r.text[:400])
    return r.json() if r.content and 'application/json' in r.headers.get('content-type','') else r

def test_resource_links_crud_filter_pagination(content_client):
    c,_,_=content_client
    data={'title':'Fixture resource','url':'https://example.invalid/resource','category':'github','tags':'typescript,web','is_active':True}
    item=req(c,'POST','/resource-links/',json=data)
    iid=item['id']
    assert req(c,'GET',f'/resource-links/{iid}')['title']==data['title']
    assert len(req(c,'GET','/resource-links/',params={'category':'github'}))==1
    assert not req(c,'GET','/resource-links/',params={'category':'other'})
    page=req(c,'GET','/resource-links/list',params={'page':1,'size':1})
    assert page['total']==1 and len(page['items'])==1
    assert req(c,'GET','/resource-links/categories')
    assert req(c,'GET','/resource-links/tags')
    assert req(c,'PUT',f'/resource-links/{iid}',json={'title':'Changed','is_active':False})['is_active'] is False
    req(c,'DELETE',f'/resource-links/{iid}')
    assert not req(c,'GET','/resource-links/',params={'is_active':False})

def test_diaries_crud_manage_upload_download(content_client):
    c,_,_=content_client
    public=req(c,'POST','/diaries/',json={'title':'Public fixture','content':'hello','is_public':True,'tags':['a','a']})
    private=req(c,'POST','/diaries/',json={'title':'Private fixture','content':'private','is_public':False})
    i=private['id']
    assert req(c,'GET',f'/diaries/{i}')['content']=='private'
    managed=req(c,'GET','/diaries/manage',params={'page':1,'size':1})
    assert managed['total']==2 and managed['counts']['private']==1
    req(c,'PUT',f'/diaries/{i}',json={'is_public':True,'pinned':True,'content':'changed'})
    assert req(c,'GET',f'/diaries/{i}')['pinned'] is True
    response=req(c,'GET',f'/diaries/{i}/download')
    assert 'changed' in response.text
    uploaded=req(c,'POST','/diaries/upload',files={'file':('fixture.mdx',b'---\ntitle: Imported Fixture\n---\nHello fixture','text/markdown')})
    assert uploaded['title']=='Imported Fixture'
    req(c,'POST','/diaries/upload',400,files={'file':('bad.exe',b'bad','application/octet-stream')})
    req(c,'POST','/diaries/images/upload',400,files={'file':('bad.txt',b'bad','text/plain')})
    for n in [i,public['id'],uploaded['id']]:
        req(c,'DELETE',f'/diaries/{n}',204)

def test_timelines_crud_public_my_filter(content_client):
    c,_,_=content_client
    item=req(c,'POST','/timelines/',json={'title':'Fixture timeline','start_date':'2026-12-01','end_date':'2026-12-10','tags':['test','test'],'skills':['typescript'],'is_public':False})
    iid=item['id']
    assert req(c,'GET',f'/timelines/{iid}')['title']=='Fixture timeline'
    my=req(c,'GET','/timelines/my/timelines')
    assert my['total']==1
    assert req(c,'PUT',f'/timelines/{iid}',json={'title':'Updated chronology','is_public':True})['is_public'] is True
    assert req(c,'GET','/timelines/',params={'public_only':True})['total']==1
    req(c,'POST','/timelines/',422,json={'title':'invalid','start_date':'not a date'})
    req(c,'DELETE',f'/timelines/{iid}',204)

def test_changelog_crud(content_client):
    c,_,_=content_client
    item=req(c,'POST','/changelogs',json={'version':'fixture-v1','title':'Fixture release','content':'- Local fixture','category':'feat','release_date':'2026-12-26','is_published':False})
    iid=item.get('id') or item.get('item',{}).get('id')
    assert iid
    listed=req(c,'GET','/changelogs')['items']
    assert any(i['id']==iid and not i['is_published'] for i in listed)
    req(c,'PUT',f'/changelogs/{iid}',json={'version':'fixture-v2','title':'Updated release','category':'fix','is_published':True})
    assert any(i['id']==iid and i['is_published'] for i in req(c,'GET','/changelogs')['items'])
    req(c,'POST','/changelogs',422,json={'version':'','title':''})
    req(c,'DELETE',f'/changelogs/{iid}')

def test_skills_period_crud_stats(content_client):
    c,_,_=content_client
    item=req(c,'POST','/skills/',json={'name':'Fixture Skill','category':'前端开发','description':'fixture'})
    iid=item['id']
    req(c,'POST','/skills/',422,json={'name':'bad','category':'Web'})
    req(c,'PUT',f'/skills/{iid}',422,json={'category':None})
    assert req(c,'GET',f'/skills/{iid}')['name']=='Fixture Skill'
    p=req(c,'POST',f'/skills/{iid}/periods',json={'start_date':'2026-12-01T00:00:00','end_date':'2026-12-08T00:00:00','notes':'first'})
    pid=p['id']
    assert req(c,'GET',f'/skills/{iid}/periods')[0]['id']==pid
    req(c,'PUT',f'/skills/{iid}/periods/{pid}',json={'notes':'updated'})
    assert req(c,'GET',f'/skills/{iid}/periods')[0]['notes']=='updated'
    assert req(c,'GET','/skills/stats')['total_skills']==1
    req(c,'GET',f'/skills/{iid}/projects')
    req(c,'PUT',f'/skills/{iid}',json={'name':'Renamed'})
    assert req(c,'GET',f'/skills/{iid}')['name']=='Renamed'
    req(c,'DELETE',f'/skills/{iid}/periods/{pid}')
    req(c,'POST',f'/skills/{iid}/periods/current',params={'start_date':'2026-12-01T00:00:00','notes':'ongoing'})
    req(c,'DELETE',f'/skills/{iid}')

def test_project_crud_refresh_stats(content_client):
    c,_,_=content_client
    url='https://github.com/fixture/demo'
    item=req(c,'POST','/projects/',params={'project_url':url,'tag':'fixture'})
    iid=item['id']
    assert req(c,'GET',f'/projects/{iid}')['url']==url
    assert req(c,'GET','/projects/stats/platform')
    req(c,'GET','/projects/stats/tag');req(c,'GET','/projects/stats/language')
    req(c,'PUT',f'/projects/{iid}',params={'tag':'changed'})
    assert req(c,'GET',f'/projects/{iid}')['tag']=='changed'
    req(c,'POST',f'/projects/refresh/{iid}')
    req(c,'POST','/projects/',400,params={'project_url':url})
    req(c,'DELETE',f'/projects/{iid}')

def test_anime_crud_progress_filters(content_client):
    c,_,_=content_client
    item=req(c,'POST','/anime-watchlist/',json={'title':'Fixture Anime','url':'https://example.invalid/anime','category':'anime','status':'watching','total_episodes':12,'current_episode':1,'progress':8,'rating':8,'tags':'test','is_active':True})
    iid=item['id']
    assert req(c,'GET',f'/anime-watchlist/{iid}')['title']=='Fixture Anime'
    page=req(c,'GET','/anime-watchlist/list',params={'page':1,'size':1,'status':'watching'})
    assert page['total']==1
    req(c,'GET','/anime-watchlist/statuses');req(c,'GET','/anime-watchlist/categories');req(c,'GET','/anime-watchlist/tags')
    row=req(c,'PATCH',f'/anime-watchlist/{iid}/progress',params={'progress':50,'current_episode':6})
    assert row['progress']==50
    req(c,'PATCH',f'/anime-watchlist/{iid}/progress',422,params={'progress':150})
    req(c,'PUT',f'/anime-watchlist/{iid}',json={'is_favorite':True,'is_active':False})
    req(c,'GET',f'/anime-watchlist/{iid}/cover-url')
    req(c,'DELETE',f'/anime-watchlist/{iid}')

def test_album_photo_crud(content_client):
    c,_,_=content_client
    a=req(c,'POST','/albums/',json={'title':'Fixture album','description':'test','tags':['a'],'is_public':False})
    iid=a['id'];assert req(c,'GET',f'/albums/{iid}')['title']=='Fixture album'
    assert req(c,'GET','/albums/',params={'public_only':False})['total']==1
    p=req(c,'POST',f'/albums/{iid}/external',json={'url':'https://example.invalid/fixture.png','title':'Synthetic photo'})
    pid=p['id']
    assert req(c,'GET',f'/albums/{iid}/photos')['total']==1
    req(c,'PUT',f'/albums/photos/{pid}',json={'title':'Edited photo','sort_order':5,'tags':['a']})
    req(c,'PUT',f'/albums/{iid}',json={'title':'Renamed album','cover_photo_id':pid,'is_public':True})
    assert req(c,'GET',f'/albums/{iid}')['cover_photo_id']==pid
    req(c,'POST',f'/albums/{iid}/photos',400,files={'file':('bad.txt',b'fixture','text/plain')})
    req(c,'DELETE',f'/albums/photos/{pid}',204)
    req(c,'DELETE',f'/albums/{iid}',204)

def test_music_import_sync_list_play_delete(content_client):
    c,_,_=content_client
    obj=req(c,'POST','/music-libraries/import-from-netease',json={'netease_playlist_id':'101','title':'Fixture playlist','is_public':False})
    iid=obj['library_id'];assert obj['track_count']==1
    lib=req(c,'GET',f'/music-libraries/{iid}');assert lib['tracks']
    tid=lib['tracks'][0]['id']
    # Only validate response structure. Never play or fetch any music.
    player=req(c,'GET',f'/music-tracks/{tid}/player');assert isinstance(player,dict)
    req(c,'POST',f'/music-tracks/{tid}/play')
    req(c,'POST',f'/music-libraries/{iid}/sync')
    assert req(c,'GET',f'/music-libraries/{iid}')['tracks']
    req(c,'PUT',f'/music-libraries/{iid}',json={'title':'Updated fixture'})
    assert req(c,'GET',f'/music-libraries/{iid}')['title']=='Updated fixture'
    req(c,'DELETE',f'/music-libraries/{iid}')

def test_sponsor_crud_visibility(content_client):
    c,_,_=content_client
    item=req(c,'POST','/sponsors/',json={'name':'Fixture donor','amount':0,'source':'other','is_active':True,'is_anonymous':False})
    iid=item['id']
    assert req(c,'GET',f'/sponsors/{iid}')['name']=='Fixture donor'
    assert req(c,'GET','/sponsors/all')['total']==1
    req(c,'PUT',f'/sponsors/{iid}',json={'is_active':False})
    assert not req(c,'GET','/sponsors/')
    req(c,'DELETE',f'/sponsors/{iid}',204)
    assert req(c,'GET','/sponsors/all')['total']==0

def test_bills_crud_summary(content_client):
    c,_,_=content_client
    item=req(c,'POST','/bills',json={'name':'Fixture invoice','amount':10,'category':'server','billing_cycle':'monthly','is_published':False})
    iid=item.get('id') or item.get('item',{}).get('id');assert iid
    summary=req(c,'GET','/bills')['summary'];assert summary['yearly_recurring']==120 and summary['monthly_avg']==10
    req(c,'PUT',f'/bills/{iid}',json={'name':'Updated','amount':100,'billing_cycle':'yearly','is_published':True})
    assert req(c,'GET','/bills')['summary']['yearly_recurring']==100
    req(c,'POST','/bills',422,json={'name':'Invalid','amount':-1})
    req(c,'DELETE',f'/bills/{iid}')

def test_about_upload_contract_and_error_paths(content_client):
    c,objects,_=content_client
    assert req(c,'GET','/about/')==[]
    for ext in ['md','txt','MARKDOWN']:
        item=req(c,'POST','/about/upload',data={'title':'Fixture '+ext},files={'file':('fixture.'+ext,b'plain fixture','text/plain')})
        listed=req(c,'GET','/about/')
        record=next(r for r in listed if r['id']==item['id'])
        assert record['title']=='Fixture '+ext and record['file_url']==record['url'] and record['created_at']
        req(c,'DELETE',f"/about/{item['id']}")
    assert not objects and req(c,'GET','/about/')==[]
    req(c,'POST','/about/upload',400,data={'title':'bad'},files={'file':('bad.html',b'bad','text/html')})
    req(c,'POST','/about/upload',400,data={'title':'bad'},files={'file':('bad.md',b'\xff','text/plain')})
    req(c,'POST','/about/upload',400,data={'title':'bad'},files={'file':('empty.md',b'   ','text/plain')})
    req(c,'POST','/about/upload',422,data={'title':'   '},files={'file':('title.md',b'valid','text/plain')})
    assert not objects

def test_real_raster_upload_and_failed_validation(content_client):
    from io import BytesIO
    from PIL import Image
    c,objects,_=content_client
    def image_bytes(fmt):
        data=BytesIO()
        Image.new("RGB",(8,6),(10,100,70)).save(data,format=fmt)
        return data.getvalue()
    album=req(c,'POST','/albums/',json={'title':'Upload fixture','is_public':False})
    aid=album['id']
    image=image_bytes('PNG')
    photo=req(c,'POST',f'/albums/{aid}/photos',files={'file':('tiny.png',image,'image/png')},data={'title':'Fixture photo','is_cover':'true'})
    assert photo['width']==8 and photo['height']==6 and photo['mime_type']=='image/png'
    assert req(c,'GET',f'/albums/{aid}')['cover_photo_id']==photo['id']
    count=len(objects)
    req(c,'POST',f'/albums/{aid}/photos',400,files={'file':('spoof.png',b'not image','image/png')})
    req(c,'POST',f'/albums/{aid}/photos',400,files={'file':('wrong.html',image,'image/png')})
    assert len(objects)==count
    Image.init()
    if 'AVIF' in Image.SAVE and 'AVIF' in Image.OPEN:
        avif=req(c,'POST',f'/albums/{aid}/photos',files={'file':('tiny.avif',image_bytes('AVIF'),'image/avif')})
        assert avif['mime_type']=='image/avif' and avif['minio_object_name'].endswith('.avif')
    diary=req(c,'POST','/diaries/',json={'title':'Image fixture','content':'synthetic','is_public':False})
    did=diary['id']
    result=req(c,'POST','/diaries/images/upload',files={'file':('tiny.png',image,'image/png')},data={'diary_id':str(did)})
    assert result['mime_type']=='image/png' and result['object_name'] in objects
    count=len(objects)
    req(c,'POST','/diaries/images/upload',400,files={'file':('spoof.png',b'not image','image/png')})
    req(c,'POST','/diaries/images/upload',404,files={'file':('tiny.png',image,'image/png')},data={'diary_id':'9999'})
    assert len(objects)==count

def test_about_upload_failure_removes_new_object(content_client,monkeypatch):
    c,objects,_=content_client
    def broken(*a,**k): raise RuntimeError("fixture URL failure")
    monkeypatch.setattr(minio_service,"get_file_url",broken)
    req(c,'POST','/about/upload',500,data={'title':'Fails cleanly'},files={'file':('fixture.md',b'fixture','text/plain')})
    assert not objects and req(c,'GET','/about/')==[]

def test_private_diary_attachment_authorization(content_client):
    from io import BytesIO
    from PIL import Image
    c,objects,_=content_client
    secret=req(c,'POST','/diaries/',json={'title':'Private fixture','content':'private body','is_public':False})
    did=secret['id']
    image=BytesIO(); Image.new('RGB',(3,3)).save(image,format='PNG')
    body={'files':{'file':('tiny.png',image.getvalue(),'image/png')},'data':{'diary_id':str(did)}}
    # Restore real authentication and authorization for anonymous callers.
    overrides=c.app.dependency_overrides
    original=dict(overrides)
    try:
        overrides.pop(deps.get_current_active_superuser)
        overrides.pop(deps.get_current_user)
        req(c,'POST','/diaries/images/upload',(401,403),**body)
        assert not objects
        overrides[deps.get_current_user]=lambda: User(id=18,username='other',is_superuser=False,is_active=True)
        req(c,'POST','/diaries/images/upload',403,**body)
        assert not objects
        overrides[deps.get_current_user]=lambda: User(id=19,username='other-admin',is_superuser=True,is_active=True)
        req(c,'POST','/diaries/images/upload',404,**body)
        assert not objects
        overrides[deps.get_current_user_optional]=overrides[deps.get_current_user]
        response=c.get('/api/v1/diaries/'+str(did))
        assert response.status_code==404
        assert 'private body' not in response.text
    finally:
        overrides.clear(); overrides.update(original)
    saved=req(c,'POST','/diaries/images/upload',**body)
    assert saved['object_name'] in objects