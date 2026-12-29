"""Only explicit series metadata on the current public article projection; in-memory fixtures."""
import importlib.util
from pathlib import Path
from datetime import date,datetime,timedelta
from unittest import TestCase
from unittest.mock import patch
from types import SimpleNamespace
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from app.models.user import User
from app.models.md_file import MDFile
from app.core.database import engine as operator_engine
candidate=Path(__file__).resolve().parents[1]/"app"/"services"/"published_articles.py"
spec=importlib.util.spec_from_file_location("candidate_published_articles",candidate)
service=importlib.util.module_from_spec(spec);spec.loader.exec_module(service)

class SeriesProjectionTest(TestCase):
 def test_explicit_order_only(self):
  self.assertEqual(service.public_series_metadata({"series":" explicit-series ", "seriesOrder":2}),{"series":"explicit-series","seriesOrder":2})
  for invalid in (None,"", "../private", "a/b","<script>", True, ["series"]):
   self.assertEqual(service.public_series_metadata({"series":invalid,"seriesOrder":2}),{})
  for invalid in (True,"3",2.5,2**60):
   self.assertEqual(service.public_series_metadata({"series":"series","seriesOrder":invalid}),{"series":"series"})
  self.assertEqual(service.public_series_metadata({"category":"series","title":"series"}),{})
 def test_public_projection_still_excludes_private_hidden_future_and_encrypted(self):
  fixture=create_engine("sqlite://");User.__table__.create(fixture);MDFile.__table__.create(fixture)
  raws={1:"---\nseries: markdown-syntax-guide\nseriesOrder: 2\n---\n# Public",2:"---\nseries: markdown-syntax-guide\nseriesOrder: 1\n---\n# Private",3:"---\nseries: markdown-syntax-guide\nhidden: true\n---\n# Hidden",4:"---\nseries: markdown-syntax-guide\n---\n# Encrypted",5:"---\nseries: ../../secret\n---\n# Public invalid",6:"---\nseries: markdown-syntax-guide\n---\n# Future",7:"# No metadata"}
  with patch.object(operator_engine,"connect",side_effect=AssertionError("operator database forbidden")),Session(fixture) as db:
   db.add(User(id=1,username="fixture",email="fixture@example.invalid",hashed_password="fixture"))
   for i in raws:
    db.add(MDFile(id=i,title="Fixture",original_filename=f"{i}.md",object_name=str(i),bucket_name="fixture",owner_id=1,is_public=i!=2,encrypted=i==4,published=date.today()+timedelta(days=1) if i==6 else date(2026,1,1),updated_at=datetime(2026,1,1),created_at=datetime(2026,1,1)))
   db.commit()
   storage=SimpleNamespace(get_file_content=lambda key:raws[int(key)])
   with patch.object(service,"MDFileService",return_value=SimpleNamespace(minio_service=storage)):
    public={a["id"]:a for a in service.published(db)}
   self.assertEqual(set(public),{1,5,7})
   self.assertEqual(public[1]["series"],"markdown-syntax-guide");self.assertEqual(public[1]["seriesOrder"],2)
   self.assertNotIn("series",public[5]);self.assertNotIn("series",public[7]);self.assertNotIn("body",public[1])
  fixture.dispose()
