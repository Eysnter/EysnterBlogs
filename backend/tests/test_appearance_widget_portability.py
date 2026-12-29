"""Real appearance routes/auth on an isolated in-memory database.

Run with the offline test environment (see tests/conftest.py), or directly as
unittest with explicit synthetic env. It never imports main/lifespan, uses an
independent FastAPI instance, creates only two SQLite tables and performs no
request to the running blog, storage, background services, or operator DB.
"""
from copy import deepcopy
import unittest
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.v1.site_config import router
from app.core.database import engine as application_engine, get_db
from app.core.security import create_refresh_token
from app.models.refresh_session import RefreshSession
from app.services.auth import AuthService
from app.models.site_config import SiteConfig
from app.models.user import User

SCOPES = ("default", "home", "post", "friends", "circle", "music", "skills", "dashboard")
PORTABLE = (
    "profile", "announcement", "music", "latest-moments", "weather", "quote",
    "categories", "series", "tags", "stats", "calendar", "chat-overview",
    "friend-site-card", "friend-rules", "friend-stats", "friend-rss-mini",
    "friend-status", "friend-tags", "circle-stats", "circle-sources",
    "circle-rank", "circle-unsub", "music-overview", "music-player",
    "music-categories", "music-playlists", "music-recent",
    "skill-summary", "skill-levels", "skill-learning", "skill-categories",
    "skill-projects", "dash-status", "dash-content", "dash-today",
)
COLLAPSIBLE = {"categories", "series", "tags", "latest-moments"}


def all_portable_layouts():
    """Clients decide valid scope placement; this test verifies lossless JSON."""
    layouts = {}
    for index, scope in enumerate(SCOPES):
        ids = PORTABLE[index:] + PORTABLE[:index]
        items = []
        for i, widget_id in enumerate(ids):
            item = {"id": widget_id, "slot": "sticky" if i % 3 == 0 else "top"}
            if widget_id in COLLAPSIBLE:
                item["collapseAfter"] = i % 12 + 1
            items.append(item)
        if scope == "post":
            items.append({"id": "toc", "slot": "sticky"})
        layouts[scope] = {"left": items[::2], "right": items[1::2]}
    return layouts


class AppearanceWidgetPortabilityTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
        self.Session = sessionmaker(bind=self.engine)
        User.__table__.create(bind=self.engine)
        RefreshSession.__table__.create(bind=self.engine)
        SiteConfig.__table__.create(bind=self.engine)
        self.baseline = {
            "version": 4,
            "admin": {"brandName": "Fixture"},
            "theme": {"defaultMode": "light"},
            "sidebar": {"side": "left", "widgets": [{"type": "profile", "enable": True}]},
            "pageWidgets": {
                scope: {"left": [{"id": "profile", "slot": "top"}], "right": []}
                for scope in SCOPES
            },
        }
        with self.Session.begin() as db:
            db.add_all([
                User(username="fixture-admin", email="admin@example.com",
                     hashed_password="unused-fixture", is_superuser=True, is_active=True),
                User(username="fixture-reader", email="reader@example.com",
                     hashed_password="unused-fixture", is_superuser=False, is_active=True),
                SiteConfig(site_name="Synthetic fixture", is_active=True,
                           appearance_settings=deepcopy(self.baseline)),
            ])
        test_app = FastAPI()
        test_app.include_router(router, prefix="/site-config")

        def isolated_db():
            with self.Session() as db:
                yield db

        test_app.dependency_overrides[get_db] = isolated_db
        self.client = TestClient(test_app)
        with self.Session.begin() as db:
            def fixture_headers(username):
                user = db.query(User).filter(User.username == username).one()
                refresh = AuthService.issue_refresh_token(db, user)
                access = AuthService.issue_access_token(user, refresh)
                return {"Authorization": f"Bearer {access}"}
            self.admin = fixture_headers("fixture-admin")
            self.reader = fixture_headers("fixture-reader")
        self.refresh_token = {"Authorization": f"Bearer {create_refresh_token('fixture-admin')}"}
        # Fail loudly if production application engine is ever touched.
        self.app_connect = patch.object(
            application_engine, "connect", side_effect=AssertionError("application DB forbidden in fixture")
        )
        self.app_connect.start()

    def tearDown(self):
        self.app_connect.stop()
        self.client.close()
        self.engine.dispose()

    def saved(self):
        with self.Session() as db:
            return db.execute(select(SiteConfig)).scalar_one().appearance_settings

    def test_island_widget_copy_roundtrip(self):
        draft = deepcopy(self.baseline)
        draft["islandPageWidgets"] = {}
        for scope in SCOPES:
            copies = [
                {
                    "id": f"{kind}-copy-0123456789abcdef",
                    "slot": "sticky",
                    "customTitle": f"{scope} {kind}",
                    "surfaceStyle": "glass",
                    "collapseAfter": 4,
                    "visibility": {"mobile": False},
                    "cardBg": {"mode": "color", "color": "#fffaaa"},
                }
                for kind in ("tags", "dash-rhythm")
            ]
            target = "center" if scope in ("home", "dashboard") else "right"
            draft["islandPageWidgets"][scope] = {
                "left": [{"id": "tags", "slot": "top"}, {"id": "dash-rhythm", "slot": "top"}],
                target: copies,
            }
        for _ in range(2):
            response = self.client.put(
                "/site-config/appearance", headers=self.admin, json={"settings": draft}
            )
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(self.saved(), draft)
            self.assertEqual(self.client.get("/site-config/public").json()["appearance_settings"], draft)
            draft = self.client.get("/site-config/appearance", headers=self.admin).json()["settings"]
            draft["islandPageWidgets"]["home"]["center"] = []

    def test_new_native_center_widgets_roundtrip_with_no_duplicate_instances(self):
        ids = ("announcement", "quote", "time-progress", "greeting-card",
               "island-clock", "categories", "stats", "weather", "calendar",
               "tags", "dash-rhythm", "dash-activity")
        options = {
            "weather": {"weatherStyle": "detailed", "weatherLocationMode": "region",
                        "weatherRegion": "武汉"},
            "calendar": {"calendarStyle": "lunar"},
            "island-clock": {"clockStyle": "analog"},
            "greeting-card": {"greetingStyle": "postcard"},
            "time-progress": {"timeProgressStyle": "year-ring"},
        }
        items = [{"id": kind, "slot": "top", "minHeight": 180, **options.get(kind, {})}
                 for kind in ids]
        for dest in ("left", "center", "right"):
            draft = deepcopy(self.baseline)
            draft["islandPageWidgets"] = {
                scope: {"left": [], "center": [], "right": [],
                        "clockPlacementVersion": 1, dest: deepcopy(items)}
                for scope in ("home", "dashboard")
            }
            response = self.client.put(
                "/site-config/appearance", headers=self.admin, json={"settings": draft})
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(self.saved(), draft)
            self.assertEqual(self.client.get("/site-config/appearance", headers=self.admin)
                             .json()["settings"], draft)
            self.assertEqual(self.client.get("/site-config/public")
                             .json()["appearance_settings"], draft)

    def test_invalid_copies_never_reach_storage(self):
        valid = {"id": "tags-copy-0123456789abcdef", "slot": "top"}
        invalid = [
            {"islandPageWidgets": {"home": {"left": [valid], "center": [valid]}}},
            {"islandPageWidgets": {"post": {"center": [valid]}}},
            {"pageWidgets": {"home": {"left": [valid]}}},
            {"islandPageWidgets": {"home": {"left": [dict(valid, collapseAfter=100)]}}},
            {"islandPageWidgets": {"home": {"left": [dict(valid, id="tags-copy-bad")]}}},
        ]
        for kind in ("profile", "island-clock", "stats", "music-player", "toc", "center-post-body"):
            row = dict(valid, id=f"{kind}-copy-0123456789abcdef")
            invalid.append({"islandPageWidgets": {"post": {"right": [row]}}})
        for settings in invalid:
            for method, endpoint, field in (
                (self.client.put, "/site-config/appearance", "settings"),
                (self.client.put, "/site-config/1", "appearance_settings"),
                (self.client.post, "/site-config/", "appearance_settings"),
            ):
                response = method(endpoint, headers=self.admin, json={field: settings})
                self.assertEqual(response.status_code, 422, response.text)
                self.assertEqual(self.saved(), self.baseline)

    def test_copy_count_and_regions_are_validated_on_every_write(self):
        item=lambda id:{"id":id,"slot":"top"}
        original=item("tags")
        one=item("tags-copy-1111111111111111")
        two=item("tags-copy-2222222222222222")
        valid={"left":[original],"right":[one],"center":[]}
        invalid=[
            {"left":[original,one],"right":[]},
            {"left":[original,item("profile"),one],"right":[]},
            {"left":[original],"center":[one,two]},
            {"left":[one],"right":[two],"center":[]},
            {"left":[original],"right":[one],"center":[two]},
            {"left":[original],"right":[original],"center":[]},
        ]
        for layout in invalid:
            for method,endpoint,field in ((self.client.put,"/site-config/appearance","settings"),(self.client.put,"/site-config/1","appearance_settings"),(self.client.post,"/site-config/","appearance_settings")):
                r=method(endpoint,headers=self.admin,json={field:{"islandPageWidgets":{"home":layout}}})
                self.assertEqual(r.status_code,422,r.text)
                self.assertEqual(self.saved(),self.baseline)
        draft={**self.baseline,"islandPageWidgets":{"home":valid,"dashboard":valid}}
        self.assertEqual(self.client.put("/site-config/appearance",headers=self.admin,json={"settings":draft}).status_code,200)
        self.assertEqual(self.saved(),draft)

    def test_legacy_copy_conflict_preserved_and_only_progressive_repair_allowed(self):
        original={"id":"tags","slot":"top"}
        one={"id":"tags-copy-1111111111111111","slot":"sticky","customTitle":"keep one"}
        two={"id":"tags-copy-2222222222222222","slot":"top","customTitle":"keep two"}
        old=deepcopy(self.baseline)
        old["islandPageWidgets"]={"home":{"left":[original,one],"right":[],"center":[two]}}
        with self.Session.begin() as db:db.get(SiteConfig,1).appearance_settings=deepcopy(old)
        draft=deepcopy(old);draft["theme"]["defaultMode"]="dark"
        self.assertEqual(self.client.put("/site-config/appearance",headers=self.admin,json={"settings":draft}).status_code,200)
        self.assertEqual(self.saved(),draft)
        bad=deepcopy(draft);bad["islandPageWidgets"]["home"]["right"]=[{"id":"tags-copy-3333333333333333","slot":"top"}]
        self.assertEqual(self.client.put("/site-config/appearance",headers=self.admin,json={"settings":bad}).status_code,422)
        bad=deepcopy(draft);bad["islandPageWidgets"]["home"]={"left":[],"right":[original,one],"center":[two]}
        self.assertEqual(self.client.put("/site-config/1",headers=self.admin,json={"appearance_settings":bad}).status_code,422)
        repaired=deepcopy(draft);repaired["islandPageWidgets"]["home"]={"left":[original],"right":[one],"center":[two]}
        self.assertEqual(self.client.put("/site-config/appearance",headers=self.admin,json={"settings":repaired}).status_code,200)
        self.assertEqual(self.saved(),repaired)
        repaired["islandPageWidgets"]["home"]["center"]=[]
        self.assertEqual(self.client.put("/site-config/appearance",headers=self.admin,json={"settings":repaired}).status_code,200)
        # Former conflict cannot be recreated after explicit repair.
        self.assertEqual(self.client.put("/site-config/appearance",headers=self.admin,json={"settings":draft}).status_code,422)
        self.assertEqual(self.saved(),repaired)

    def test_authorization_and_read_are_non_mutating(self):
        for method in (self.client.get, self.client.put):
            options = {} if method.__name__ == "get" else {"json": {"settings": {"version": 99}}}
            self.assertEqual(method("/site-config/appearance", **options).status_code, 401)
            self.assertEqual(method("/site-config/appearance", headers=self.reader, **options).status_code, 403)
            self.assertEqual(method("/site-config/appearance", headers=self.refresh_token, **options).status_code, 401)
        response = self.client.get("/site-config/appearance", headers=self.admin)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["settings"], self.baseline)
        public = self.client.get("/site-config/public")
        self.assertEqual(public.status_code, 200)
        self.assertEqual(public.json()["appearance_settings"], self.baseline)
        self.assertEqual(self.saved(), self.baseline)

    def test_widget_instance_height_recency_and_island_palette_persist(self):
        proposed = deepcopy(self.baseline)
        proposed["island"] = {"paperPattern":"starlight", "colorStyle":"expressive",
                              "textureMotion":False,"textureOpacity":0.19,
                              "centerCardMinHeights":{"home-post-card":340}}
        proposed["islandPageWidgets"] = {"home":{
            "left":[{"id":"tags","slot":"top","minHeight":230},
                    {"id":"friend-rss-mini","slot":"top","recentMode":"pagination","recentStyle":"timeline","minHeight":450}],
            "center":[{"id":"tags-copy-0123456789abcdef","slot":"top","minHeight":380}],
            "right":[],"clockPlacementVersion":1}}
        response=self.client.put("/site-config/appearance", headers=self.admin,json={"settings":proposed})
        self.assertEqual(response.status_code,200,response.text)
        self.assertEqual(self.saved()["island"],proposed["island"])
        self.assertEqual(self.saved()["islandPageWidgets"],proposed["islandPageWidgets"])
        self.assertEqual(self.saved()["pageWidgets"],self.baseline["pageWidgets"])
        self.assertEqual(self.client.get("/site-config/public").json()["appearance_settings"]["island"],proposed["island"])
        for field,value in (("minHeight",1300),("recentMode","invalid"),("recentStyle","timeline")):
            invalid=deepcopy(proposed)
            invalid["islandPageWidgets"]["home"]["left"][0][field]=value
            self.assertEqual(self.client.put("/site-config/appearance",headers=self.admin,json={"settings":invalid}).status_code,422)
        self.assertEqual(self.saved()["islandPageWidgets"],proposed["islandPageWidgets"])

    def test_island_center_layout_persists_without_touching_shirone(self):
        proposed = deepcopy(self.baseline)
        proposed["islandPageWidgets"] = {
            "home": {"left": [], "center": [
                {"id": "dash-activity", "slot": "top", "customTitle": "Fixture tide"},
                {"id": "center-home-posts", "slot": "top"}
            ], "right": []},
            "dashboard": {"left": [{"id": "dash-rhythm", "slot": "top"}],
                          "center": [], "right": []}
        }
        proposed["island"] = {"homeCardStyle": "summer-letter",
                              "postCardMetaStyle": "icons", "postCardDensity": "comfortable"}
        response = self.client.put("/site-config/appearance", headers=self.admin,
                                   json={"settings": proposed})
        self.assertEqual(response.status_code, 200, response.text)
        saved = self.saved()
        self.assertEqual(saved["islandPageWidgets"], proposed["islandPageWidgets"])
        self.assertEqual(saved["island"], proposed["island"])
        self.assertEqual(saved["pageWidgets"], self.baseline["pageWidgets"])
        public = self.client.get("/site-config/public")
        self.assertEqual(public.json()["appearance_settings"]["islandPageWidgets"],
                         proposed["islandPageWidgets"])

    def test_island_clock_is_saved_per_page_and_explicit_removal_stays_empty(self):
        proposed = deepcopy(self.baseline)
        proposed["island"] = {"showHudClock": True, "clockStyle": "digital"}
        proposed["islandPageWidgets"] = {
            "home": {"left": [{"id": "island-clock", "slot": "sticky",
                                "clockStyle": "analog", "customTitle": "Fixture clock",
                                "cardBg": {"mode": "color", "color": "#abc123", "opacity": 90}}],
                     "right": [], "clockPlacementVersion": 1},
            "post": {"left": [], "right": [{"id": "island-clock", "slot": "top",
                                           "clockStyle": "lcd"}], "clockPlacementVersion": 1},
            "dashboard": {"left": [], "right": [], "center": [],
                          "clockPlacementVersion": 1},
        }
        response = self.client.put("/site-config/appearance", headers=self.admin,
                                   json={"settings": proposed})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(self.saved()["islandPageWidgets"], proposed["islandPageWidgets"])
        self.assertEqual(self.saved()["pageWidgets"], self.baseline["pageWidgets"])
        changed = deepcopy(self.saved())
        changed["islandPageWidgets"]["home"]["left"] = [{"id": "profile", "slot": "top"}]
        response = self.client.put("/site-config/appearance", headers=self.admin,
                                   json={"settings": changed})
        self.assertEqual(response.status_code, 200, response.text)
        public = self.client.get("/site-config/public").json()["appearance_settings"]
        self.assertEqual(public["islandPageWidgets"], changed["islandPageWidgets"])
        self.assertEqual(public["pageWidgets"], self.baseline["pageWidgets"])
    def test_all_portable_ids_persist_every_scope_with_order_and_options(self):
        self.assertEqual(len(set(PORTABLE)), 35)
        proposed = deepcopy(self.baseline)
        proposed["pageWidgets"] = all_portable_layouts()
        # Existing admin branding is preserved on an appearance-only save.
        proposed.pop("admin")
        expected = deepcopy(proposed)
        expected["admin"] = self.baseline["admin"]
        response = self.client.put(
            "/site-config/appearance", headers=self.admin, json={"settings": proposed}
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["settings"], expected)
        self.assertEqual(response.json()["appearance_settings"], expected)
        self.assertEqual(self.saved(), expected)
        self.assertEqual(
            self.client.get("/site-config/appearance", headers=self.admin).json()["settings"],
            expected,
        )
        self.assertEqual(
            self.client.get("/site-config/public").json()["appearance_settings"], expected
        )
        # Editing one scope subsequently must not change inherited/default
        # layouts or any other page, and explicit empty columns stay empty.
        changed = deepcopy(expected)
        changed["pageWidgets"]["home"] = {
            "left": [{"id": "friend-status", "slot": "sticky"}], "right": []
        }
        response = self.client.put(
            "/site-config/appearance", headers=self.admin,
            json={"appearance_settings": changed, "reset_visitor_cache": True},
        )
        self.assertEqual(response.status_code, 200, response.text)
        changed["version"] = 5
        self.assertEqual(self.saved(), changed)
        self.assertEqual(self.saved()["pageWidgets"]["default"], expected["pageWidgets"]["default"])
        self.assertEqual(
            self.client.get("/site-config/public").json()["appearance_settings"], changed
        )


    def test_admin_ui_patch_isolated_from_frontend_and_stale_editor(self):
        stale = deepcopy(self.saved())
        config_id = self.client.get("/site-config/appearance", headers=self.admin).json()["config_id"]
        immediate = self.client.put("/site-config/admin-ui", headers=self.admin,
                                    json={"patch":{"layoutMode":"paper-island","bgMode":"default","defaultHue":215}})
        self.assertEqual(immediate.status_code, 200, immediate.text)
        self.assertEqual(immediate.json()["adminUi"]["layoutMode"], "paper-island")
        self.assertEqual(self.saved()["pageWidgets"], stale["pageWidgets"])
        # A separate older frontend draft carrying adminUi cannot erase the confirmed UI.
        stale["adminUi"]={"layoutMode":"cozy"}
        stale["theme"]={"defaultMode":"dark"}
        response = self.client.put("/site-config/appearance", headers=self.admin,
                                   json={"settings":stale,"preserve_admin_ui":True})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(self.saved()["theme"],{"defaultMode":"dark"})
        self.assertEqual(self.saved()["adminUi"]["layoutMode"],"paper-island")
        self.assertEqual(self.saved()["version"],self.baseline["version"])
        # Other independent adminUi field patches never overwrite front-end or unrelated keys.
        result=self.client.put("/site-config/admin-ui",headers=self.admin,json={"patch":{"cozyPalette":"mint"}})
        self.assertEqual(result.status_code,200,result.text)
        self.assertEqual(self.saved()["adminUi"],{"layoutMode":"paper-island","bgMode":"default","defaultHue":215,"cozyPalette":"mint"})
        self.assertEqual(self.saved()["theme"],{"defaultMode":"dark"})
        # Numeric generic config PUT may also carry stale appearance; retain the newest adminUi.
        generic=self.client.put(f"/site-config/{config_id}",headers=self.admin,
                                json={"appearance_settings":stale})
        self.assertEqual(generic.status_code,200,generic.text)
        self.assertEqual(self.saved()["adminUi"]["cozyPalette"],"mint")
        self.assertEqual(self.saved()["adminUi"]["layoutMode"],"paper-island")
        # Legacy clients can read old values, but stale whole-payload saves cannot replace confirmed adminUi.
        self.assertEqual(self.client.get("/site-config/appearance",headers=self.admin).json()["settings"]["adminUi"]["cozyPalette"],"mint")
        legacy=deepcopy(self.saved())
        legacy["adminUi"]["cozyPalette"]="latte"
        self.assertEqual(self.client.put("/site-config/appearance",headers=self.admin,json={"settings":legacy}).status_code,200)
        self.assertEqual(self.saved()["adminUi"]["cozyPalette"],"mint")

    def test_weather_location_modes_roundtrip_independent_scopes(self):
        draft = deepcopy(self.baseline)
        draft["islandPageWidgets"] = {
            "home": {"left": [{"id":"weather", "slot":"top", "weatherStyle":"simple", "weatherLocationMode":"region", "weatherRegion":"武汉市"}], "right": []},
            "friends": {"left": [], "right": [{"id":"weather", "slot":"sticky", "weatherStyle":"detailed", "weatherLocationMode":"region", "weatherRegion":"东京"}]},
            "post": {"left": [{"id":"weather", "slot":"top", "weatherLocationMode":"current"}], "right": []},
        }
        stored = self.client.put("/site-config/appearance", headers=self.admin, json={"settings":draft})
        self.assertEqual(stored.status_code, 200, stored.text)
        self.assertEqual(self.client.get("/site-config/public").json()["appearance_settings"]["islandPageWidgets"], draft["islandPageWidgets"])
        self.assertEqual(self.client.get("/site-config/appearance", headers=self.admin).json()["settings"]["islandPageWidgets"], draft["islandPageWidgets"])

    def test_admin_ui_patch_rejects_unauthorized_or_invalid_fields(self):
        endpoint="/site-config/admin-ui"
        before=deepcopy(self.saved())
        self.assertEqual(self.client.put(endpoint,json={"patch":{"layoutMode":"cozy"}}).status_code,401)
        self.assertEqual(self.client.put(endpoint,headers=self.reader,json={"patch":{"layoutMode":"cozy"}}).status_code,403)
        for patch in ({"theme":{"hue":240}},{"layoutMode":"invalid"},{"cardOpacity":99},{"defaultHue":"215"},{"bgDrift":1}):
            self.assertEqual(self.client.put(endpoint,headers=self.admin,json={"patch":patch}).status_code,422)
        self.assertEqual(self.saved(),before)

if __name__ == "__main__":
    unittest.main()