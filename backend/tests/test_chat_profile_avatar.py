"""Isolated avatar integration regression; never writes a real identity."""
import base64, io
from PIL import Image
from sqlalchemy.orm import Session
from tests.test_chat_core import fixture,headers,url,login,send,ORIGIN
from app.api.v1.chat_profile import router as profile_router
from app.models.chat import ChatIdentity,ChatRoom
from app.models.chat_profile_avatar import ChatProfileAvatar
from app.services.chat_profile_avatar import clean_avatar_image, MAX_BYTES
from app.services.island_passport import avatar_info

def image(size=(256,256),fmt="PNG",color="gold",**kwargs):
    out=io.BytesIO()
    Image.new("RGB",size,color).save(out,format=fmt,**kwargs)
    return base64.b64encode(out.getvalue()).decode("ascii")

def route(path):
    assert path.startswith("/api/chat/")
    return url(path.removeprefix("/api/chat"))

def prepare(fixture):
    c,e=fixture
    c.app.include_router(profile_router)
    return c,e

def patch(c,s,body,room=1):
    return c.patch(url(f"/profile/me?room_id={room}"),headers=headers(s),json=body)

def test_cropped_upload_public_revision_replacement_and_no_metadata(fixture):
    c,e=prepare(fixture); s=login(c); other=login(c,"other")
    exif=Image.Exif();exif[0x010e]="private location fixture"
    encoded=image(exif=exif)
    r=patch(c,s,{"avatar_image":encoded,"bio":"公开简介","nickname":"crop fixture"})
    assert r.status_code==200,r.text
    result=r.json()
    old=result["identity"]["avatar_url"]
    assert old.startswith("/api/chat/profile/avatars/"+str(s["identity"]["id"])+"/")
    assert encoded not in r.text and result["bio"]=="公开简介"
    with Session(e) as db:
        ident=db.get(ChatIdentity,s["identity"]["id"])
        assert avatar_info(ident,None)==(None,"upload",old)
        assert db.query(ChatProfileAvatar).count()==1
    public=c.get(route(old))
    assert public.status_code==200 and public.headers["content-type"]=="image/webp"
    assert public.headers["x-content-type-options"]=="nosniff" and public.headers["cache-control"]=="private, no-store"
    assert public.headers["cross-origin-resource-policy"]=="same-origin"
    with Image.open(io.BytesIO(public.content)) as stored:
        assert stored.format=="WEBP" and stored.size==(256,256) and stored.n_frames==1 and len(public.content)<=MAX_BYTES
        assert not stored.getexif() and not any(k in stored.info for k in ("icc_profile","exif","xmp"))
    sent,_=send(c,s,"avatar fixture msg")
    assert sent["author"]["avatar_url"]==old
    assert patch(c,other,{"avatar_url":old}).status_code==422
    assert c.post(url("/session"),json={"nickname":"faked","avatar_url":old}).status_code==422
    r=patch(c,s,{"avatar_image":image(color="blue")})
    assert r.status_code==200,r.text
    new=r.json()["identity"]["avatar_url"]
    assert new!=old and c.get(route(old)).status_code==404 and c.get(route(new)).status_code==200
    assert c.get(route(new.replace("/"+str(s["identity"]["id"])+"/","/"+str(other["identity"]["id"])+"/"))).status_code==404
    r=patch(c,s,{"avatar_url":"/images/chat-guest-avatar-1.svg"})
    assert r.status_code==200 and c.get(route(new)).status_code==404
    with Session(e) as db: assert db.query(ChatProfileAvatar).count()==0

def test_avatar_upload_rejects_invalid_and_wrong_room(fixture):
    c,e=prepare(fixture);s=login(c)
    p=url("/profile/me?room_id=1")
    assert c.patch(p,json={"avatar_image":image()}).status_code==401
    assert c.patch(p,headers={**headers(s),"Origin":"https://evil.invalid"},json={"avatar_image":image()}).status_code==403
    with Session(e) as db:
        db.add(ChatRoom(slug="private",title="private",is_public=False));db.commit();room=db.query(ChatRoom).filter_by(slug="private").one().id
    assert patch(c,s,{"avatar_image":image()},room=room).status_code==403
    assert patch(c,s,{"avatar_image":image(),"use_source_avatar":True}).status_code==422
    assert patch(c,s,{"avatar_image":image(),"avatar_url":"/images/chat-guest-avatar-1.svg"}).status_code==422
    assert patch(c,s,{"avatar_image":image(size=(100,100))}).status_code==422
    assert patch(c,s,{"avatar_image":"a"*81921}).status_code==422
    assert patch(c,s,{"avatar_image":"data:image/png;base64,"+image()}).status_code==422
    assert patch(c,s,{"avatar_image":base64.b64encode(b'<svg xmlns="http://www.w3.org/2000/svg"/>').decode()}).status_code==422
    assert patch(c,s,{"avatar_image":None}).status_code==422
    with Session(e) as db: assert db.query(ChatProfileAvatar).count()==0

def test_decoder_rejects_animated_images_and_large_header_even_if_small_payload():
    from app.services.chat_service import ChatError
    import pytest
    out=io.BytesIO()
    first=Image.new("RGB",(256,256),"red");second=Image.new("RGB",(256,256),"blue")
    first.save(out,format="WEBP",save_all=True,append_images=[second],duration=100,loop=0)
    variants=[base64.b64encode(out.getvalue()).decode(),image(size=(3200,3200)),image(fmt="GIF"),"not base64",None]
    for data in variants:
        with pytest.raises(ChatError):clean_avatar_image(data)
    assert len(clean_avatar_image(image(fmt="JPEG")))<=MAX_BYTES

def test_public_url_stops_after_identity_inactive(fixture):
    c,e=prepare(fixture);s=login(c)
    r=patch(c,s,{"avatar_image":image()});assert r.status_code==200,r.text
    avatar=r.json()["identity"]["avatar_url"]
    with Session(e) as db:
        db.get(ChatIdentity,s["identity"]["id"]).is_active=False
        db.commit()
    assert c.get(route(avatar)).status_code==404
