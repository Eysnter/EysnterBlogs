"""Public lifecycle privacy checks. No real DB, bucket, or network."""
from unittest.mock import Mock
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
import pytest
from app.core.database import Base, get_db
from app.api.deps import get_current_user_optional
from app.api.v1 import proxy
from app.models.album import Album, Photo
from app.models.diary import Diary, DiaryImage
from app.models.user import User
from app.models.md_file import MDFile
from app.services.minio_policy_service import minio_policy_service
import public_sections

@pytest.fixture
def fixture_app(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, expire_on_commit=False)
    db = Session()
    users = [User(id=i,username=f"fixture-{i}",email=f"fixture-{i}@example.invalid",hashed_password="fake",is_superuser=i==3) for i in (1,2,3)]
    db.add_all(users)
    bucket = public_sections.minio_service.bucket_name
    for i, public in ((1,True),(2,False)):
        db.add(MDFile(id=i,title=f"fixture-{i}",owner_id=1,is_public=public,original_filename="fixture.md",object_name=f"md_files/{i}.md",bucket_name=bucket,proxy_url=f"/api/proxy/md/{i}"))
        db.add(Album(id=i,title=f"album-{i}",user_id=1,is_public=public))
        db.add(Photo(id=i,album_id=i,minio_bucket=bucket,minio_object_name=f"albums/{i}.png",thumbnail_minio_object_name=f"albums/{i}-thumb.png",original_filename="fixture.png",file_size=3,mime_type="image/png"))
        db.add(Diary(id=i,title=f"diary-{i}",content=f"fixture-body-{i} ![legacy](/api/v1/proxy/oss/diary-imagesV2/public/{i}.png)",user_id=1,is_public=public,gallery_images=[{"src":f"/api/v1/proxy/oss/diary-images/{i}.png","alt":"legacy gallery"}]))
        for j, prefix in enumerate(("diaries", "diary-imagesV2/public", "diary-images")):
            db.add(DiaryImage(id=(i-1)*3+j+1,diary_id=i,minio_bucket=bucket,minio_object_name=f"{prefix}/{i}.png",thumbnail_minio_object_name=f"{prefix}/{i}-thumb.png",original_filename="fixture.png",file_size=3,mime_type="image/png"))
    db.commit()
    monkeypatch.setattr(proxy,"_MDProxySessionLocal",Session)
    monkeypatch.setattr(proxy.md_cache_service,"get_content",Mock(return_value="fixture document"))
    app=FastAPI()
    app.include_router(public_sections.router)
    app.include_router(proxy.router,prefix="/api/v1/proxy")
    def override_db():
        with Session() as session:
            yield session
    def identity(request: Request):
        val=request.headers.get("X-Audit-User")
        return users[int(val)-1] if val else None
    app.dependency_overrides[get_db]=override_db
    app.dependency_overrides[get_current_user_optional]=identity
    storage = Mock(return_value=(b"fixture", "image/png"))
    monkeypatch.setattr(proxy.image_cache_service,"get_content",storage)
    obj=Mock()
    obj.read.return_value=b"fixture"
    get_obj=Mock(return_value=obj)
    monkeypatch.setattr(public_sections.minio_service.client,"get_object", get_obj)
    with TestClient(app) as c:
        yield c,storage,get_obj
    db.close()
    engine.dispose()

def test_public_lists_and_media_do_not_expose_private_rows(fixture_app):
    client,storage,get_obj=fixture_app
    assert [row["id"] for row in client.get("/public/albums").json()]==["1"]
    assert len(client.get("/public/albums/1").json()["photos"])==1
    assert client.get("/public/albums/2").status_code==404
    moments=client.get("/public/moments")
    assert moments.status_code==200
    assert [row["id"] for row in moments.json()]==["1"]
    assert "fixture-body-2" not in moments.text and "diary-2" not in moments.text
    assert "/media/assets/diary-imagesV2/public/1.png/" in moments.text
    assert "/media/assets/diary-images/1.png/" in moments.text
    assert "/diary-imagesV2/public/2.png" not in moments.text
    assert client.get("/public/media/photo/2").status_code==404
    for i in (4,5,6):
        assert client.get(f"/public/media/diary/{i}").status_code==404
    for prefix in ("diaries","diary-imagesV2/public","diary-images"):
        assert client.get(f"/public/assets/{prefix}/2.png").status_code==404
        assert client.get(f"/public/assets/{prefix}/2-thumb.png").status_code==404
    assert get_obj.call_count==0 and storage.call_count==0
    assert client.get("/public/media/photo/1").content==b"fixture"
    for i in (1,2,3):
        assert client.get(f"/public/media/diary/{i}").content==b"fixture"
    for prefix in ("diaries","diary-imagesV2/public","diary-images"):
        assert client.get(f"/public/assets/{prefix}/1.png").content==b"fixture"
        assert client.get(f"/public/assets/{prefix}/1-thumb.png").content==b"fixture"

@pytest.mark.parametrize("path",["albums/2.png","albums/2-thumb.png","diaries/2.png","diaries/2-thumb.png","diary-imagesV2/public/2.png","diary-imagesV2/public/2-thumb.png","diary-images/2.png","diary-images/2-thumb.png"])
def test_private_media_proxy_rejects_anonymous_and_other_and_never_public_cache(fixture_app,path):
    client, storage,_=fixture_app
    url=f"/api/v1/proxy/oss/{path}"
    assert client.get(url).status_code==404
    assert client.get(url,headers={"X-Audit-User":"2"}).status_code==404
    assert storage.call_count==0
    for user_id in ("1","3"):
        resp=client.get(url,headers={"X-Audit-User":user_id})
        assert resp.status_code==200
        assert resp.content==b"fixture"
        assert resp.headers["Cache-Control"]=="private, no-store"

@pytest.mark.parametrize("path",["albums/1.png","albums/1-thumb.png","diaries/1.png","diaries/1-thumb.png","diary-imagesV2/public/1.png","diary-imagesV2/public/1-thumb.png","diary-images/1.png","diary-images/1-thumb.png","site_images/fixture.png"])
def test_public_proxy_and_cache_unchanged(fixture_app,path):
    client,_,_=fixture_app
    response=client.get(f"/api/v1/proxy/oss/{path}")
    assert response.status_code==200
    assert response.headers["Cache-Control"]=="public, max-age=86400"

def test_no_diary_prefix_is_public_at_storage_layer():
    resources=minio_policy_service.get_all_required_resources()
    assert not any("/diar" in item for item in resources)
    assert any("/site_images/" in item for item in resources)


def test_private_markdown_proxy_auth_and_cache(fixture_app):
    client,_,_=fixture_app
    assert client.get("/api/v1/proxy/md/2").status_code==404
    assert client.get("/api/v1/proxy/md/2",headers={"X-Audit-User":"2"}).status_code==404
    for user_id in ("1","3"):
        resp=client.get("/api/v1/proxy/md/2",headers={"X-Audit-User":user_id})
        assert resp.status_code==200
        assert resp.text=="fixture document"
        assert resp.headers["Cache-Control"]=="private, no-store"
    resp=client.get("/api/v1/proxy/md/1")
    assert resp.status_code==200
    assert resp.headers["Cache-Control"]=="public, max-age=3600"
