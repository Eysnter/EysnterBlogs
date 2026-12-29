"""Room-only diary aggregates; no individual event timestamps, IPs or email data.

The caller must authenticate and check room access, as the existing stats route does.
All calendar bins use UTC and exclude retracted messages; historical dates are inclusive.
"""
from datetime import date, datetime, timedelta
from sqlalchemy import case, extract, func, or_
from sqlalchemy.orm import aliased
from app.models.chat import ChatIdentity, ChatMessage, ChatReaction, ChatAttachment, ChatMessageAttachment
from app.services.chat_service import ChatError, serialize_identity, utcnow

ALLOWED_DAYS = (1, 7, 30, 90)

def calendar_bounds(days, end_date=None):
    today = utcnow().date()
    if days not in ALLOWED_DAYS:
        raise ChatError("invalid_range", "请选择 1、7、30 或 90 天", 422)
    end = end_date or today
    if not isinstance(end, date) or isinstance(end, datetime) or end > today or end < date(1970, 4, 1):
        raise ChatError("invalid_range", "请选择有效的历史日期（UTC）", 422)
    start = end - timedelta(days=days - 1)
    return start, datetime.combine(start, datetime.min.time()), datetime.combine(end + timedelta(days=1), datetime.min.time())

def diary_stats(db, room_id, days, identity_id=None, end_date=None):
    start, lo, hi = calendar_bounds(days, end_date)
    m = ChatMessage
    q = db.query(m).filter(m.room_id == room_id, m.retracted_at.is_(None), m.created_at >= lo, m.created_at < hi)
    if identity_id is not None:
        q = q.filter(m.identity_id == identity_id)
    chars = func.char_length(m.text) if db.bind.dialect.name == "mysql" else func.length(m.text)
    count, characters, replies, active = q.with_entities(
        func.count(m.id), func.coalesce(func.sum(chars), 0),
        func.coalesce(func.sum(case((m.reply_to_id.is_not(None), 1), else_=0)), 0),
        func.count(func.distinct(m.identity_id))).one()
    # Attachments are counted once, even when the legacy pointer and join both refer to the same file.
    ids = q.with_entities(m.id).subquery()
    attachment_counts = dict(db.query(ChatAttachment.kind, func.count(func.distinct(ChatAttachment.id))).filter(
        ChatAttachment.room_id == room_id, ChatAttachment.kind.in_(("image", "sticker")), or_(
        ChatAttachment.id.in_(db.query(m.attachment_id).filter(m.id.in_(db.query(ids.c.id)), m.attachment_id.is_not(None))),
        ChatAttachment.id.in_(db.query(ChatMessageAttachment.attachment_id).filter(ChatMessageAttachment.message_id.in_(db.query(ids.c.id))))
        )).group_by(ChatAttachment.kind))
    daily = {str(day): int(n) for day,n in q.with_entities(func.date(m.created_at), func.count(m.id)).group_by(func.date(m.created_at))}
    hourly = {int(h): int(n) for h,n in q.with_entities(extract("hour", m.created_at), func.count(m.id)).group_by(extract("hour", m.created_at))}
    reaction = db.query(ChatReaction).join(m, ChatReaction.message_id == m.id).filter(
        m.room_id == room_id, m.retracted_at.is_(None), ChatReaction.created_at >= lo, ChatReaction.created_at < hi)
    given = reaction.filter(ChatReaction.identity_id == identity_id) if identity_id is not None else reaction
    received_reactions = reaction.filter(m.identity_id == identity_id) if identity_id is not None else reaction
    target = aliased(m)
    received = db.query(func.count(m.id)).join(target, m.reply_to_id == target.id).filter(
        m.room_id == room_id, target.room_id == room_id, m.retracted_at.is_(None), target.retracted_at.is_(None),
        m.created_at >= lo, m.created_at < hi)
    if identity_id is not None:
        received = received.filter(target.identity_id == identity_id)
    top = [{"emoji": str(emoji), "count": int(n)} for emoji,n in given.with_entities(ChatReaction.emoji,func.count(ChatReaction.id))
           .group_by(ChatReaction.emoji).order_by(func.count(ChatReaction.id).desc(), ChatReaction.emoji).limit(8)]
    # Day-part totals are aggregate only; never expose first/last speaker or individual timestamps.
    result = dict(messages=int(count), characters=int(characters), images=int(attachment_counts.get("image",0)),
        stickers=int(attachment_counts.get("sticker",0)), replies_sent=int(replies), replies_received=int(received.scalar() or 0),
        active_users=int(active), reactions_given=given.count(), reactions_received=received_reactions.count(), active_days=len(daily),
        timeline=[{"date": str(start + timedelta(days=i)), "messages": daily.get(str(start + timedelta(days=i)),0)} for i in range(days)],
        hours=[{"hour": h, "messages": hourly.get(h,0)} for h in range(24)], timezone="UTC", top_reactions=top,
        early_messages=sum(hourly.get(h,0) for h in range(5,9)), night_messages=sum(hourly.get(h,0) for h in (23,0,1,2,3,4)),
        start_date=str(start), end_date=str(hi.date()-timedelta(days=1)))
    # Existing room leaderboard already names message authors. Return only public profile fields for active identities.
    if identity_id is None:
        rows = q.with_entities(m.identity_id, func.count(m.id)).join(ChatIdentity, ChatIdentity.id == m.identity_id).filter(
            ChatIdentity.is_active.is_(True)).group_by(m.identity_id).order_by(func.count(m.id).desc(), m.identity_id).limit(10)
        result["leaders"] = [{"identity": {"id": row.id, "nickname": row.nickname, "role": row.role}, "messages": int(n)}
                             for iid,n in rows if (row:=db.get(ChatIdentity,iid))]
    return result
