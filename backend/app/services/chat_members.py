"""Directory access and display policy. No contact details, exact timestamps or presence persistence."""
from sqlalchemy import or_,exists
from sqlalchemy.exc import IntegrityError
from app.models.chat_members import ChatRoomParticipant
from app.models.chat import ChatIdentity,ChatModeration
from app.services import chat_service as s

def participant(db,room_id,identity_id):
    return db.query(ChatRoomParticipant).filter_by(room_id=room_id,identity_id=identity_id).first()

def touch_participant(db,room,identity):
    s.check_chat_access(db,identity,room)
    if not identity or identity.source!="local":return None
    today=s.utcnow().date()
    row=participant(db,room.id,identity.id)
    if row and row.activity_day==today:return row
    try:
        with db.begin_nested():
            if row:row.activity_day=today
            else:
                row=ChatRoomParticipant(room_id=room.id,identity_id=identity.id,activity_day=today,listed=False)
                db.add(row)
            db.flush()
    except IntegrityError:
        row=participant(db,room.id,identity.id)
    db.commit()
    return row

def set_listed(db,identity,room,listed,public_listed=None):
    config=s.check_chat_access(db,identity,room)
    if listed and public_listed and (not room.is_public or not config.allow_guest_read):
        raise s.ChatError("directory_not_public","当前房间未开放公开成员名录",403)
    row=touch_participant(db,room,identity)
    if not row:raise s.ChatError("directory_unavailable","该身份无法加入成员名录",403)
    row.listed=listed
    if not listed:row.public_listed=False
    elif public_listed is not None:row.public_listed=public_listed
    row.choice_made=True
    db.commit()
    return {"listed":bool(listed),"choice_made":True,"public_listed":bool(row.public_listed)}

def member_page(db,identity,room,online_ids,after=None,limit=30,q=None):
    config=s.check_chat_access(db,identity,room)
    own=participant(db,room.id,identity.id) if identity else None
    # An expired identity may remain in message history, but not the live directory.
    banned=exists().where(ChatModeration.identity_id==ChatIdentity.id,ChatModeration.is_active.is_(True),ChatModeration.kind=="ban",or_(ChatModeration.room_id.is_(None),ChatModeration.room_id==room.id),or_(ChatModeration.expires_at.is_(None),ChatModeration.expires_at>s.utcnow()))
    query=db.query(ChatRoomParticipant,ChatIdentity).join(ChatIdentity,ChatIdentity.id==ChatRoomParticipant.identity_id).filter(ChatRoomParticipant.room_id==room.id,ChatRoomParticipant.listed.is_(True),ChatIdentity.is_active.is_(True),ChatIdentity.expires_at>s.utcnow(),~banned)
    if not identity:query=query.filter(ChatRoomParticipant.public_listed.is_(True))
    if not config.allow_guest_read:query=query.filter(ChatIdentity.role.in_(["member","admin"]))
    if not room.is_public:query=query.filter(ChatIdentity.role=="admin")
    if after:query=query.filter(ChatIdentity.id>after)
    if q:query=query.filter(ChatIdentity.nickname.icontains(q.strip(),autoescape=True))
    rows=query.order_by(ChatIdentity.id).limit(limit+1).all()
    items=[]
    for p,person in rows[:limit]:
        online=person.id in online_ids
        serialized=s.serialize_identity(person)
        if identity:
            age=(s.utcnow().date()-p.activity_day).days
            activity="today" if age<=0 else "recent" if age<=7 else "earlier"
        else:
            serialized={key:serialized[key] for key in ("id","nickname","avatar_url","role","source")}
            activity="earlier"
        items.append({"identity":serialized,"online":online,"activity":activity})
    return {"items":items,"next_after":items[-1]["identity"]["id"] if len(rows)>limit else None,"listed":bool(own and own.listed),"choice_made":bool(own and own.choice_made),"public_listed":bool(own and own.listed and own.public_listed)}

def discoverable(db,room_id,identity_id):
    row=participant(db,room_id,identity_id)
    return bool(row and row.listed)
