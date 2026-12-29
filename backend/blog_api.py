"""Shared API for the isolated preview and the production blog."""
from app.models.site_config import SiteConfig
import json
from pathlib import Path

from fastapi import FastAPI, Depends, HTTPException
from sqlalchemy.orm import Session
from app.core.database import engine, get_db
from app.models.md_file import MDFile
from app.models.md_file_revision import MDFileRevision
from app.models.refresh_session import RefreshSession
from app.models.site_bill import SiteBill
from app.models.site_changelog import SiteChangelog
from app.models.site_comment import SiteComment
from app.api.v1 import md_files, auth, users, site_config, md_file_archive
from app.services.published_articles import published
from app.api.v1 import visit_analytics, visit_analytics_advanced
from app.services.visit_analytics import ensure_schema as ensure_visit_schema, install_collector_access_filter
from app.core.config import settings

import os
from app.core.unified_logging import init_logging
from app.core.log_buffer import install_log_buffer_sink
from app.core.exceptions import CustomException
from app.core.global_exceptions import custom_exception_handler
from public_sections import assets, router as public_sections
from app.middleware.request_stats import RequestStatsMiddleware
from app.middleware.request_context import RequestContextMiddleware
from app.middleware.logging import LoggingMiddleware
from app.api.v1 import (admin, ai, albums, anime_watchlist, bills, changelogs, comments, diaries, game_showcase,
    links, md_cache_simple, music_libraries, music_tracks, projects, proxy,
    resource_links, scheduler_api, simple_about, site_stats, skills, sponsors,
    system_logs, timelines)

init_logging(log_level=settings.LOG_LEVEL, log_file=settings.LOG_FILE,
             service_name=settings.PROJECT_NAME, environment=settings.ENVIRONMENT)
install_log_buffer_sink()
from contextlib import asynccontextmanager
from app.core.scheduler import scheduler
from app.services.friend_circle import ensure_friend_schema
from app.tasks.scheduled_tasks import register_all_tasks
from app.services.chat_runtime import chat_runtime, install_chat_routes


@asynccontextmanager
async def lifespan(app):
    production=settings.ENVIRONMENT.lower()=="production"
    if production:
        from app.services.schema_prepare import assert_schema
        assert_schema(engine)
    else:
        # Only these explicitly owned additive tables; never rebuild existing core schema.
        with engine.begin() as conn:
            RefreshSession.__table__.create(conn, checkfirst=True)
            MDFileRevision.__table__.create(conn, checkfirst=True)
            SiteChangelog.__table__.create(conn, checkfirst=True)
            SiteBill.__table__.create(conn, checkfirst=True)
            SiteComment.__table__.create(conn, checkfirst=True)
            from app.services.comment_service import ensure_comment_identity_schema
            ensure_comment_identity_schema(conn)
    with Session(engine) as seed_db:
        changelogs.seed_initial_changelogs(seed_db)
        bills.seed_initial_bills(seed_db)
        from app.services.comment_service import seed_initial_comments
        seed_initial_comments(seed_db)
    if production:
        from app.services.visit_analytics import seed_analytics_site
        seed_analytics_site(engine)
    else:
        ensure_friend_schema(engine)
        ensure_visit_schema(engine)
    install_collector_access_filter()
    register_all_tasks(scheduler)
    async with chat_runtime(engine):
        await scheduler.start()
        try:
            yield
        finally:
            await scheduler.stop()


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.add_exception_handler(CustomException, custom_exception_handler)
from app.api.v1.shared_routes import install_shared_routes, articles, article, legacy_handler
legacy_article = legacy_handler()
install_shared_routes(app)

@app.middleware('http')
async def private_cache(request, call_next):
    response = await call_next(request)
    response.headers['Cache-Control'] = 'private, no-store'
    return response

app.add_middleware(LoggingMiddleware)
app.add_middleware(RequestContextMiddleware)
app.add_middleware(RequestStatsMiddleware)
