"""Single application integration point for the independent Eysnter chat.

The public chat, admin console, shared radio, and explicitly enabled Matrix
adapter all share the single-process room hub. Nothing here accesses a remote
Matrix service unless both its opt-in configuration and operator environment
are present. This module never initializes the existing CMS tables.
"""
from __future__ import annotations

import asyncio
import os
from contextlib import asynccontextmanager, suppress

from fastapi import Depends, FastAPI


def install_chat_routes(app: FastAPI) -> None:
    from app.api.deps import get_current_active_superuser
    from app.api.v1 import chat_public, chat_admin, chat_radio, chat_matrix, chat_profile, chat_assistant, chat_push

    admin = [Depends(get_current_active_superuser)]
    app.include_router(chat_public.router)
    from app.api.v1 import island_passport
    app.include_router(island_passport.router)
    from app.api.v1 import island_passport_admin
    app.include_router(island_passport_admin.router)
    app.include_router(chat_radio.router, prefix="/public/chat")
    app.include_router(chat_admin.router, prefix="/api/v1/chat-admin", dependencies=admin)
    app.include_router(chat_radio.admin_router, prefix="/api/v1/chat", dependencies=admin)
    app.include_router(chat_matrix.public_router)
    app.include_router(chat_matrix.router, prefix="/api/v1", dependencies=admin)
    app.include_router(chat_profile.router)
    app.include_router(chat_profile.admin_router, prefix="/api/v1/chat-admin", dependencies=admin)
    app.include_router(chat_push.router)
    app.include_router(chat_assistant.router)
    app.include_router(chat_assistant.admin_router, prefix="/api/v1/chat-admin", dependencies=admin)
    from app.api.v1 import waline_ai
    app.include_router(waline_ai.public_router)
    app.include_router(waline_ai.internal_router)
    app.include_router(waline_ai.admin_router)


@asynccontextmanager
async def chat_runtime(engine):
    from app.services.chat_service import ensure_chat_schema
    from app.models.chat_radio import ensure_chat_radio_schema
    from app.services.chat_matrix import ensure_chat_matrix_schema, run_chat_matrix_worker
    from app.models.chat_profile import ensure_chat_profile_schema
    from app.models.chat_assistant import ensure_chat_assistant_schema
    from app.models.chat_push import ChatPushSubscription

    from app.middleware.chat_privacy import install_chat_access_filter
    install_chat_access_filter()
    from app.core.config import settings
    if settings.ENVIRONMENT.lower()=="production":
        from app.services.chat_service import seed_chat_schema
        seed_chat_schema(engine)
    else:
        ensure_chat_schema(engine)
    if settings.ENVIRONMENT.lower()!="production":
        ensure_chat_radio_schema(engine)
        ensure_chat_matrix_schema(engine)
        ensure_chat_profile_schema(engine)
        from app.models.island_passport import ensure_passport_schema
        ensure_passport_schema(engine)
        from app.models.island_passport_rbac import ensure_island_passport_rbac_schema
        ensure_island_passport_rbac_schema(engine)
        ChatPushSubscription.__table__.create(engine, checkfirst=True)
        ensure_chat_assistant_schema(engine)
        from app.models.waline_ai import ensure_waline_ai_schema
        ensure_waline_ai_schema(engine)
    from app.services.waline_ai import hook_env, run_waline_ai_worker
    stop = asyncio.Event()
    matrix_task = None
    waline_ai_task = None
    if hook_env() is not None:
        waline_ai_task = asyncio.create_task(run_waline_ai_worker(engine, stop), name='eysnter-waline-ai')
    if os.getenv("CHAT_MATRIX_ACCESS_TOKEN", "").strip() and os.getenv("CHAT_MATRIX_ALLOWED_HOST", "").strip():
        # The worker independently checks the persisted opt-in, allowed exact
        # room mapping, token, TLS/host restrictions and event policy.
        matrix_task = asyncio.create_task(run_chat_matrix_worker(stop), name="eysnter-chat-matrix")
    try:
        yield
    finally:
        stop.set()
        if waline_ai_task is not None:
            waline_ai_task.cancel()
            with suppress(asyncio.CancelledError):
                await waline_ai_task
        if matrix_task is not None:
            stop.set()
            matrix_task.cancel()
            with suppress(asyncio.CancelledError):
                await matrix_task
