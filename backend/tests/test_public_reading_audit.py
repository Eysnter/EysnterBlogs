"""Public reading endpoints: in-memory SQLite + synthetic storage, never production lifespan."""
from datetime import date, datetime, timedelta
from importlib.util import spec_from_file_location, module_from_spec
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool
from app.core.database import engine as operator_engine, get_db
from app.models.md_file import MDFile
from app.models.user import User
from app.services import published_articles

class PublicReadingAudit(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Load route handlers but never create the production app lifespan or middleware.
        cls.temp=TemporaryDirectory(); cls.addClassCleanup(cls.temp.cleanup)
        mapping=Path(cls.temp.name)/"map.json"
        mapping.write_text(json.dumps([{"state":"exact","old":f"/{i}","name":f"fixture-{i}.md"} for i in range(1,9)]),encoding="utf8")
        spec=spec_from_file_location("reading_audit_api",Path(__file__).resolve().parents[1]/"blog_api.py")
        cls.api=module_from_spec(spec)
        with patch.dict("os.environ",{"BLOG_LINK_MAP":str(mapping)}), patch("app.core.unified_logging.init_logging"), patch("app.core.log_buffer.install_log_buffer_sink"), patch.object(operator_engine,"connect",side_effect=AssertionError("operator DB forbidden")):
            spec.loader.exec_module(cls.api)

    def setUp(self):
        guard=patch.object(operator_engine,"connect",side_effect=AssertionError("operator DB forbidden"));guard.start();self.addCleanup(guard.stop)
        self.engine=create_engine("sqlite://",poolclass=StaticPool,connect_args={"check_same_thread":False})
        self.addCleanup(self.engine.dispose)
        User.__table__.create(self.engine);MDFile.__table__.create(self.engine)
        self.raws={1:"---\nseries: fixture\nseriesOrder: 1\n---\n# Public body Needles",2:"# Private secret",3:"---\nhidden: true\n---\n# Hidden secret",4:"# Encrypted secret",5:"# Future secret",6:"# Different filename",7:"# Oversized",8:"# Storage unavailable"}
        self.reads=[];self.fail_reads=set()
        def storage(key):
            i=int(key);self.reads.append(i)
            if i in self.fail_reads:raise IOError("fixture storage failure")
            return self.raws[i]
        with Session(self.engine) as db:
            db.add(User(id=1,username="fixture",email="fixture@example.invalid",hashed_password="fixture"))
            for i in self.raws:
                db.add(MDFile(id=i,title=f"Fixture {i}",original_filename=f"fixture-{i}.md" if i!=6 else "other.md",object_name=str(i),bucket_name="fixture",owner_id=1,is_public=i!=2,encrypted=i==4,published=date.today()+timedelta(days=1) if i==5 else date(2026,1,1),updated_at=datetime(2026,1,1),created_at=datetime(2026,1,1),tags="tag-one,demo" if i==1 else "",category="Notes",file_size=600000 if i==7 else 10))
            db.commit()
        sm=patch.object(published_articles,"MDFileService",return_value=SimpleNamespace(minio_service=SimpleNamespace(get_file_content=storage)));sm.start();self.addCleanup(sm.stop)
        app=FastAPI()
        for route,handler in [("/articles",self.api.articles),("/articles/{article_id}",self.api.article),("/legacy/{slug}",self.api.legacy_article)]:
            app.add_api_route(route,handler,methods=["GET"])
        def isolated():
            with Session(self.engine) as db:yield db
        app.dependency_overrides[get_db]=isolated
        self.client=TestClient(app);self.addCleanup(self.client.close)
    def test_search_and_public_projection(self):
        res=self.client.get("/articles")
        self.assertEqual(res.status_code,200)
        self.assertEqual({a["id"] for a in res.json()},{1,6,8})
        self.assertTrue(all("body" not in a for a in res.json()))
        self.assertFalse(set(self.reads)&{2,4,5,7})
        for q in ["needles","TAG-ONE","Fixture 1"]:
            rows=self.client.get("/articles",params={"q":q}).json()
            self.assertEqual([r["id"] for r in rows],[1]);self.assertNotIn("body",rows[0])
        self.assertEqual(self.client.get("/articles",params={"q":"secret"}).json(),[])
        self.assertEqual(self.client.get("/articles",params={"q":"x"*101}).status_code,400)
    def test_public_detail_and_legacy_permission(self):
        self.assertIn("Needles",self.client.get("/articles/1").json()["body"])
        for i in [2,3,4,5,7,999]:
            self.assertEqual(self.client.get(f"/articles/{i}").status_code,404)
            self.assertEqual(self.client.get(f"/legacy/{i}").status_code,404)
        self.assertEqual(self.client.get("/legacy/6").status_code,404)
        for alias in ["1","fixture-1"]:
            self.assertEqual(self.client.get("/legacy/"+alias).json(),{"id":1})
        self.assertFalse(set(self.reads)&{2,4,5,7})
    def test_unavailable_storage(self):
        self.fail_reads={8}
        self.assertEqual(self.client.get("/articles/8").status_code,503)
        self.assertEqual(self.client.get("/articles").status_code,503)


    def test_full_public_projection_paged_and_never_sensitive(self):
        self.raws[3]="---\npassword: secret\n---\n# Hidden secret"
        self.raws[6]="---\ndraft: true\n---\n# Draft secret"
        res=self.client.get("/articles?full=true&limit=1&offset=0")
        self.assertEqual(res.status_code,200)
        self.assertEqual(len(res.json()),1)
        self.assertIn("body",res.json()[0])
        page2=self.client.get("/articles?full=true&limit=1&offset=1").json()
        self.assertEqual(len(page2),1)
        self.assertEqual({res.json()[0]["id"],page2[0]["id"]},{1,8})
        self.assertNotIn("secret",str(res.json()+page2))
        self.assertEqual(self.client.get("/articles?full=true&limit=51").status_code,422)
    def test_protected_container_never_in_full_feed_or_search(self):
        self.raws[1]="Public opening\n:::encrypt{password='fixture'}\nsecret-protected-body\n:::\n"
        self.assertNotIn("secret-protected-body",str(self.client.get("/articles?feed=true").json()))
        self.assertNotIn("secret-protected-body",str(self.client.get("/articles?full=true").json()))
        self.assertEqual(self.client.get("/articles?q=secret-protected-body").json(),[])
