"""Message-scoped, opt-in activity details.

The directory policy deliberately discloses no exact presence/reading times.
Only the author can request readership, and only directory opt-ins get names.
Reaction counts remain public as they already are in the message summary.
"""
from sqlalchemy import exists, or_
from app.models.chat import ChatIdentity, ChatMessage, ChatModeration, ChatReaction, ChatReadReceipt
from app.models.chat_members import ChatRoomParticipant
from app.services import chat_service as s

LIST_LIMIT = 60
REACTION_GROUP_LIMIT = 30


def _visible_query(query, model, identity, room, config):
    now = s.utcnow()
    banned = exists().where(
        ChatModeration.identity_id == ChatIdentity.id,
        ChatModeration.is_active.is_(True),
        ChatModeration.kind == "ban",
        or_(ChatModeration.room_id.is_(None), ChatModeration.room_id == room.id),
        or_(ChatModeration.expires_at.is_(None), ChatModeration.expires_at > now),
    )
    listed = exists().where(
        ChatRoomParticipant.identity_id == ChatIdentity.id,
        ChatRoomParticipant.room_id == room.id,
        ChatRoomParticipant.listed.is_(True),
        ChatRoomParticipant.choice_made.is_(True),
    )
    query = query.join(ChatIdentity, ChatIdentity.id == model.identity_id).filter(
        ChatIdentity.is_active.is_(True),
        ChatIdentity.expires_at > now,
        ~banned,
        or_(ChatIdentity.id == identity.id, listed),
    )
    if not config.allow_guest_read:
        query = query.filter(ChatIdentity.role.in_(["member", "admin"]))
    if not room.is_public:
        query = query.filter(ChatIdentity.role == "admin")
    return query


def _person(identity, viewer, date):
    details = s.serialize_identity(identity)
    # Do not return matrix ID, contact, provider identifiers, role-specific
    # flags or remote avatar URLs. Provider URLs can carry identifiers.
    avatar = details.get("avatar_url")
    if not isinstance(avatar, str) or not avatar.startswith("/") or avatar.startswith("//"):
        avatar = None
    return {
        "identity": {"id": identity.id, "nickname": identity.nickname, "avatar_url": avatar, "role": identity.role},
        # Public name proves opt-in to listing, not exact timestamp disclosure.
        "day": date.strftime("%Y-%m-%d") if date else None,
        "own": identity.id == viewer.id,
    }


def _summarize(query, model, identity, room, config, date_column):
    total = query.count()
    visible = _visible_query(query, model, identity, room, config)
    count = visible.count()
    # Count may change during concurrent reactions; no negative indicators.
    rows = visible.add_entity(ChatIdentity).order_by(date_column.desc()).limit(LIST_LIMIT).all()
    return {
        "total": total,
        "hidden": max(0, total - count),
        "more": max(0, count - len(rows)),
        "items": [_person(person, identity, getattr(row, date_column.key)) for row, person in rows],
    }


def message_activity(db, identity, room, message_id):
    if identity is None:
        raise s.ChatError("auth_required", "请先进入聊天室", 401)
    config = s.check_chat_access(db, identity, room)
    msg = db.get(ChatMessage, message_id, populate_existing=True)
    if not msg or msg.room_id != room.id or msg.retracted_at:
        raise s.ChatError("message_not_found", "消息不存在或已撤回", 404)
    s.rate_limit(f"message_activity:{identity.id}", 60, 60)
    readers = None
    # Never turn an entire room's existing read cursor into a named reader
    # directory for non-authors; the original own-message counter remains.
    if msg.identity_id == identity.id:
        query = db.query(ChatReadReceipt).filter(
            ChatReadReceipt.room_id == room.id,
            ChatReadReceipt.message_id >= msg.id,
            ChatReadReceipt.identity_id != msg.identity_id,
        )
        readers = _summarize(query, ChatReadReceipt, identity, room, config, ChatReadReceipt.updated_at)
    reactions = []
    from sqlalchemy import func
    groups = db.query(ChatReaction.emoji, func.count(ChatReaction.id)).filter_by(message_id=msg.id).group_by(
        ChatReaction.emoji
    ).order_by(func.count(ChatReaction.id).desc(), ChatReaction.emoji).limit(REACTION_GROUP_LIMIT + 1).all()
    for emoji, _ in groups[:REACTION_GROUP_LIMIT]:
        query = db.query(ChatReaction).filter_by(message_id=msg.id, emoji=emoji)
        reactions.append({"emoji": emoji, **_summarize(query, ChatReaction, identity, room, config, ChatReaction.created_at)})
    return {"message_id": msg.id, "readers": readers, "reactions": reactions, "more_reactions": len(groups) > REACTION_GROUP_LIMIT}
