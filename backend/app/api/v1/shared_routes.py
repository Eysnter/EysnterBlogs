"""Shared production-safe route catalogue for all backend entrypoints."""
import json, os, re
from pathlib import Path
from itertools import islice
from app.core.rate_limit import SlidingWindowRateLimiter, client_ip
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Query, Request
from fastapi.routing import APIRoute
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.md_file import MDFile
from app.services.published_articles import published
from public_sections import assets, router as public_sections
from app.api.deps import get_current_active_superuser
from app.api.v1 import (admin, ai, albums, anime_watchlist, auth, bills, changelogs, comments, diaries, game_showcase, game_showcase_public, links, md_cache_simple, md_file_archive, md_files, music_libraries, music_public, music_tracks, projects, proxy, resource_links, scheduler_api, simple_about, site_config, site_stats, skills, sponsors, system_logs, timelines, users, visit_analytics, visit_analytics_advanced)
from app.api.v1.rss import router as rss_router
from app.services.chat_runtime import install_chat_routes

def _selected(router, paths, exclude=False):
    """Flatten only explicitly approved legacy read aliases; no write is public."""
    chosen=APIRouter()
    for route in router.routes:
        match=isinstance(route, APIRoute) and route.path in paths and route.methods=={"GET"}
        if match != exclude:
            chosen.routes.append(route)
    return chosen

def install_shared_routes(app: FastAPI):
    app.include_router(public_sections)
    install_chat_routes(app)
    app.include_router(site_config.router, prefix="/api/v1/site-config")
    app.include_router(visit_analytics.router, prefix="/api/v1/visit-analytics")
    app.include_router(visit_analytics_advanced.router, prefix="/api/v1/visit-analytics")
    app.include_router(auth.router, prefix="/api/v1/auth")
    app.include_router(users.router, prefix="/api/v1/users")
    app.include_router(game_showcase_public.router, prefix="/api/v1/games")
    app.include_router(music_public.router, prefix="/api/v1/music")
    app.include_router(rss_router, prefix="/rss")
    for path, module, allowed in (
        ("links", links, {"/random", "/random/{category}"}),
    ):
        app.include_router(_selected(module.router, allowed), prefix=f"/api/v1/{path}")
        app.include_router(_selected(module.router, allowed, exclude=True), prefix=f"/api/v1/{path}", dependencies=[Depends(get_current_active_superuser)])
    app.get("/api/v1/proxy/oss/site_images/{key:path}")(branding_asset)
    for path, module in {
        "admin":admin, "ai":ai, "albums":albums, "anime-watchlist":anime_watchlist,
        "bills":bills, "changelogs":changelogs, "comments":comments, "diaries":diaries,
        "game-showcase":game_showcase, "md-cache-simple":md_cache_simple,
        "md-file-archive":md_file_archive, "md-files":md_files, "music-libraries":music_libraries, "music-tracks":music_tracks,
        "projects":projects, "proxy":proxy, "resource-links":resource_links, "scheduler":scheduler_api,
        "about":simple_about, "site-stats":site_stats, "skills":skills, "sponsors":sponsors,
        "system-logs":system_logs, "timelines":timelines,
    }.items():
        app.include_router(module.router,prefix=f"/api/v1/{path}", dependencies=[Depends(get_current_active_superuser)])
    app.include_router(article_router)
    app.get("/legacy/{slug}")(legacy_handler())

async def branding_asset(key: str, db: Session = Depends(get_db)):
    return await assets("site_images/" + key, db)

_protected_container=re.compile(r"^\s*:{3,}\s*encrypt\b",re.I|re.M)

article_router = APIRouter()
_full_article_limiter=SlidingWindowRateLimiter(max_events=120,window_seconds=60)
@article_router.get('/articles')
def articles(request: Request, db: Session = Depends(get_db), q: str = '', feed: bool = False, full: bool = False, limit: int = Query(20,ge=1,le=50), offset: int = Query(0,ge=0,le=5000)):
    if len(q) > 100:
        raise HTTPException(400)
    if full:
        if q or feed:
            raise HTTPException(400,"Full projection cannot be combined with search or feed")
        if not _full_article_limiter.allow(client_ip(request)):
            raise HTTPException(429,"Too many full article requests")
        return list(islice((item for item in published(db, include_body=True) if not _protected_container.search(item.get("body",""))),offset,offset+limit))
    results = []
    for item in published(db, include_body=bool(q or feed)):
        body = item.pop('body', '')
        if _protected_container.search(body):
            body=''  # Fail closed for automatic public extracts; explicit descriptions remain.
        if q:
            text = ' '.join([item['title'], item['category'], *item['tags'], item['description'], body])
            pos = text.casefold().find(q.casefold())
            if pos < 0:
                continue
            item['description'] = text[max(0, pos-35):pos+100]
        if feed:
            item['description'] = item['description'] or body[:240]
        results.append(item)
        if q and len(results) == 20:
            break
    if feed:
        results.sort(key=lambda p: p['updated'], reverse=True)
        return results[:30]
    return results

@article_router.get('/articles/{article_id}')
def article(article_id: int, db: Session = Depends(get_db)):
    result = next(published(db, article_id), None)
    if not result:
        raise HTTPException(404)
    return result


# Keep old numeric and filename links tied to the verified migration inventory.
def legacy_handler():
    legacy = {}
    for entry in json.loads(Path(os.environ["BLOG_LINK_MAP"]).read_text(encoding="utf8")) if os.getenv("BLOG_LINK_MAP") else []:
        if entry["state"] not in ("exact", "conflict"):
            continue
        number=entry["old"].split("/")[-1]
        for alias in (number, Path(entry["name"]).stem):
            if alias in legacy:
                raise RuntimeError("Duplicate legacy path")
            legacy[alias]=(int(number),entry["name"])

    def legacy_article(slug: str, db: Session = Depends(get_db)):
        target=legacy.get(slug)
        if target:
            article_id,filename=target
            row=db.get(MDFile,article_id)
            if row and row.original_filename==filename and next(published(db,article_id),None):
                return {"id":article_id}
        raise HTTPException(404)
    return legacy_article
