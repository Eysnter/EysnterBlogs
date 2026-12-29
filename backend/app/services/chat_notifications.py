"""Resolve explicit mentions and reply/thread authors without relying on browser history."""
from app.models.chat import ChatMessage

def addressed_ids(db,row,mentions=None,parents=None):
    if row.retracted_at:return []
    if mentions is None:
        from app.services.chat_extensions import mention_ids
        mentions=mention_ids(db,row.id)
    ids=set(mentions)
    parent_ids={i for i in (row.reply_to_id,row.thread_root_id) if i}
    if parents is None:
        parents={p.id:p for p in db.query(ChatMessage).filter(ChatMessage.id.in_(parent_ids)).all()} if parent_ids else {}
    for i in parent_ids:
        p=parents.get(i)
        if p and p.room_id==row.room_id and not p.retracted_at:ids.add(p.identity_id)
    ids.discard(row.identity_id)
    return sorted(ids)
