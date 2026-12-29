"""Ephemeral, same-room local poke. No DB writes, chat broadcast, push or bridge."""
from __future__ import annotations

import re
from uuid import uuid4
from app.models.chat import ChatIdentity
from app.services import chat_service as chat

_UUID = re.compile(r"[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}", re.I)
_MAX_ID = 2_147_483_647


def _valid_id(value):
    return type(value) is int and 0 < value <= _MAX_ID


def _unavailable():
    return chat.ChatError("poke_unavailable", "这位茶友暂时无法接收拍一拍。", 409)


def _valid_peer(db, target, peer):
    """Do not deliver to a stale logged-out socket before its next heartbeat."""
    if target.role == "admin":
        from app.models.user import User
        owner = db.get(User, target.admin_user_id, populate_existing=True) if target.admin_user_id else None
        return peer.session_hash is None and bool(owner and owner.is_active and owner.is_superuser)
    session_hash = peer.session_hash
    if not session_hash:
        return False
    if target.role == "member":
        from app.services.chat_account import member_credentials
        credential = member_credentials(db, session_hash)
        return bool(credential and credential[2].id == target.id)
    if target.role == "guest":
        if target.token_hash == session_hash:
            return True   # Legacy local guest. Expiry and role checked by check_chat_access.
        from app.services.chat_guest import guest_credentials
        credential = guest_credentials(db, session_hash)
        return bool(credential and credential[2].id == target.id)
    return False


async def _deliver(db, socket, sender, room, body):
    if set(body) != {"type", "target_id", "room_id", "request_id"} or not _valid_id(body["target_id"]) or not _valid_id(body["room_id"]):
        raise chat.ChatError("invalid_payload", "拍一拍请求格式不正确。", 422)
    target_id = body["target_id"]
    if body["room_id"] != room.id:
        raise chat.ChatError("poke_room_changed", "房间已切换，请重新选择茶友。", 409)
    current = chat.chat_hub.peers.get(socket)
    if not current or current.room_id != room.id or current.identity["id"] != sender.id or sender.source != "local":
        raise chat.ChatError("poke_room_changed", "房间已切换，请重新选择茶友。", 409)
    # Reuses post-message permission including verified-guest requirement, ban/mute and room ACL.
    chat.check_chat_access(db, sender, room, write=True)
    # Attempts to unavailable targets also consume the per-user bucket; unknown IDs cannot create pair buckets.
    chat.rate_limit(f"poke:sender:{sender.id}", 6, 60)
    if target_id == sender.id:
        raise chat.ChatError("poke_self", "不能拍一拍自己。", 422)
    peers = [p for p in list(chat.chat_hub.peers.values()) if p.room_id == room.id and p.identity["id"] == target_id]
    if not peers:
        raise _unavailable()
    target = db.get(ChatIdentity, target_id, populate_existing=True)
    if not target or target.source != "local":
        raise _unavailable()
    try:
        chat.check_chat_access(db, target, room)
    except chat.ChatError:
        raise _unavailable() from None
    peers = [p for p in peers if _valid_peer(db, target, p)]
    if not peers:
        raise _unavailable()
    chat.rate_limit(f"poke:pair:{sender.id}:{target_id}", 1, 20)
    chat.rate_limit(f"poke:receiver:{target_id}", 8, 60)
    packet = {"type": "poke", "room_id": room.id, "target_id": target_id,
              "sender_id": sender.id, "sender_name": sender.nickname[:40], "event_id": str(uuid4())}
    delivered, dropped = False, False
    # Use the existing bounded per-peer FIFO; it never waits on slow network clients.
    for p in peers:
        if p.room_id != room.id or p.identity["id"] != target_id or chat.chat_hub.peers.get(p.socket) is not p:
            continue
        if await chat.chat_hub._send(p, packet):
            delivered = True
        else:
            dropped = True
    if dropped:
        await chat.chat_hub.broadcast_presence(room.id)
    if not delivered:
        raise _unavailable()


async def handle_poke(db, socket, sender, room, body):
    request_id = body.get("request_id")
    if not isinstance(request_id, str) or not _UUID.fullmatch(request_id):
        raise chat.ChatError("invalid_payload", "拍一拍请求编号不正确。", 422)
    target_id = body.get("target_id")
    result = {"type": "poke_result", "request_id": request_id, "room_id": room.id,
              "target_id": target_id if _valid_id(target_id) else None}
    try:
        await _deliver(db, socket, sender, room, body)
        result["ok"] = True
    except chat.ChatError as exc:
        # Target failures always collapse into one availability error; sender never receives private statuses.
        result.update(ok=False, code=exc.code, message=exc.message)
    await chat.chat_hub.send(socket, result)