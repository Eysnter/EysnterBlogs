"""SES guest OTP and persistent quota tests. All addresses, credentials and traffic synthetic."""
import hashlib,hmac,json
from datetime import datetime,timedelta
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import httpx
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from tests.test_chat_core import fixture,url
from app.models.chat_guest_mail_budget import ChatGuestMailBudget
from app.services import chat_guest,chat_guest_mail_budget,chat_guest_ses

H={"Origin":"http://127.0.0.1:13471"}

def ses_env(monkeypatch):
    for k,v in {
        "CHAT_GUEST_EMAIL_PROVIDER":"tencent_ses",
        "CHAT_GUEST_EMAIL_KEY":"synthetic-hmac-key-not-a-real-secret-123456",
        "CHAT_GUEST_SES_SECRET_ID":"AKID_SYNTHETIC_FIXTURE_ONLY",
        "CHAT_GUEST_SES_SECRET_KEY":"synthetic-secret-key-fixture-only-123456",
        "CHAT_GUEST_SES_REGION":"ap-guangzhou",
        "CHAT_GUEST_SES_FROM":"sender@example.test",
        "CHAT_GUEST_SES_TEMPLATE_ID":"123456",
        "CHAT_GUEST_EMAIL_REQUIRED":"true",
        "CHAT_GUEST_MAIL_TOTAL_LIMIT":"3",
        "CHAT_GUEST_MAIL_DAILY_LIMIT":"2",
    }.items():monkeypatch.setenv(k,v)

def test_ses_real_api_entry_precharges_failures_and_caps(fixture,monkeypatch):
    c,e=fixture
    ses_env(monkeypatch)
    observed=[]
    original=httpx.Client
    def provider(req):
        assert str(req.url)=="https://ses.tencentcloudapi.com/"
        assert req.headers["x-tc-action"]=="SendEmail"
        assert req.headers["x-tc-version"]=="2020-10-02"
        assert req.headers["x-tc-region"]=="ap-guangzhou"
        assert req.headers["content-type"]=="application/json; charset=utf-8"
        assert req.headers["authorization"].startswith("TC3-HMAC-SHA256 Credential=AKID_SYNTHETIC_FIXTURE_ONLY/")
        payload=json.loads(req.content)
        assert set(payload)=={"FromEmailAddress","Destination","Template","Subject","TriggerType"}
        assert payload["FromEmailAddress"]=="sender@example.test"
        assert len(payload["Destination"])==1 and payload["TriggerType"]==1
        assert payload["Template"]["TemplateID"]==123456
        code=json.loads(payload["Template"]["TemplateData"])["code"]
        assert len(code)==6 and code.isdigit()
        observed.append(payload)
        if len(observed)==1:raise httpx.ReadTimeout("synthetic timeout",request=req)
        return httpx.Response(200,json={"Response":{"MessageId":"synthetic-message","RequestId":"synthetic-request"}})
    def client(*args,**kwargs):
        assert not kwargs["follow_redirects"] and not kwargs["trust_env"]
        return original(*args,transport=httpx.MockTransport(provider),**kwargs)
    monkeypatch.setattr(chat_guest_ses.httpx,"Client",client)
    assert c.get(url("/guest/config")).json()["enabled"] is True
    assert c.post(url("/guest/challenge"),headers=H,json={"email":"one@example.test"}).status_code==503
    result=c.post(url("/guest/challenge"),headers=H,json={"email":"two@example.test"})
    assert result.status_code==200,result.text
    code=json.loads(observed[-1]["Template"]["TemplateData"])["code"]
    assert code not in result.text and "two@example.test" not in result.text
    assert c.post(url("/guest/verify"),headers=H,json={"challenge_id":result.json()["challenge_id"],"code":code,"nickname":"合成访客"}).status_code==200
    cap=c.post(url("/guest/challenge"),headers=H,json={"email":"three@example.test"})
    assert cap.status_code==503 and cap.json()["detail"]["code"]=="guest_mail_quota_exhausted"
    assert len(observed)==2
    with Session(e) as db:
        row=db.get(ChatGuestMailBudget,1)
        assert row.total_attempts==2 and row.daily_attempts==2
        # A simulated future day may refill daily but never lifetime limit.
        row.daily_day=(datetime.utcnow()+timedelta(hours=8)-timedelta(days=1)).date();db.commit()
    assert c.post(url("/guest/challenge"),headers=H,json={"email":"three@example.test"}).status_code==200
    assert c.post(url("/guest/challenge"),headers=H,json={"email":"four@example.test"}).status_code==503
    assert len(observed)==3

def test_quota_atomic_across_workers_and_missing_row_fails_closed(tmp_path):
    e=create_engine("sqlite:///"+str(tmp_path/"quota.sqlite"),connect_args={"timeout":20})
    chat_guest_mail_budget.ensure_budget_schema(e)
    day=datetime(2026,12,27,0,0,0)
    barrier=Barrier(8)
    def worker(_):
        with Session(e) as db:
            barrier.wait()
            ok=chat_guest_mail_budget.reserve(db,day,total_limit=1000,daily_limit=100)
            db.commit();return ok
    with Session(e) as db:
        row=db.get(ChatGuestMailBudget,1);row.total_attempts=99;row.daily_attempts=99;row.daily_day=(day+timedelta(hours=8)).date();db.commit()
    with ThreadPoolExecutor(max_workers=8) as pool:
        assert sum(pool.map(worker,range(8)))==1
    with Session(e) as db:
        row=db.get(ChatGuestMailBudget,1);assert row.total_attempts==100 and row.daily_attempts==100
        db.delete(row);db.commit()
    chat_guest_mail_budget.ensure_budget_schema(e)
    with Session(e) as db:
        assert db.get(ChatGuestMailBudget,1) is None
        assert chat_guest_mail_budget.reserve(db,day,total_limit=1000,daily_limit=100) is False
    e.dispose()

def test_tc3_signature_independent_vector():
    # Expected HMAC computed using Node crypto independently of production Python.
    config={"secret_id":"AKID_SYNTHETIC_FIXTURE_ONLY","secret_key":"synthetic-secret-key-fixture-only-123456","region":"ap-guangzhou"}
    raw=b'{"Destination":["fixture@example.test"],"TriggerType":1}'
    result=chat_guest_ses.signed_headers(config,raw,1700000000)
    assert result["authorization" if "authorization" in result else "Authorization"].endswith("Signature=e2dda047ad557e40867d70d3f65e0e0d09801930015d8cc3eee44a2bd30827bc")
    assert "2023-11-14/ses/tc3_request" in result["Authorization"]
    assert result["X-TC-Timestamp"]=="1700000000"

def test_provider_disabled_by_default_and_hard_caps(monkeypatch):
    monkeypatch.delenv("CHAT_GUEST_EMAIL_PROVIDER",raising=False)
    monkeypatch.delenv("CHAT_GUEST_MAIL_TOTAL_LIMIT",raising=False)
    monkeypatch.delenv("CHAT_GUEST_MAIL_DAILY_LIMIT",raising=False)
    assert chat_guest_mail_budget.configured_limits()==(1000,100)
    monkeypatch.setenv("CHAT_GUEST_EMAIL_KEY","synthetic-hmac-key-not-a-real-secret-123456")
    monkeypatch.setenv("CHAT_GUEST_SMTP_PORT","465")
    monkeypatch.setenv("CHAT_GUEST_SMTP_HOST","smtp.example.test")
    monkeypatch.setenv("CHAT_GUEST_SMTP_USER","fixture")
    monkeypatch.setenv("CHAT_GUEST_SMTP_PASSWORD","fixture-password")
    monkeypatch.setenv("CHAT_GUEST_SMTP_FROM","sender@example.test")
    assert chat_guest.public_config()["enabled"] is False
    ses_env(monkeypatch)
    for name,invalid in (("CHAT_GUEST_MAIL_TOTAL_LIMIT","1001"),("CHAT_GUEST_MAIL_DAILY_LIMIT","101"),("CHAT_GUEST_SES_REGION","other"),("CHAT_GUEST_SES_TEMPLATE_ID","0")):
        with monkeypatch.context() as m:
            m.setenv(name,invalid);assert chat_guest.public_config()["enabled"] is False

def test_missing_budget_table_refuses_and_no_auto_reseed(fixture,monkeypatch):
    c,e=fixture;ses_env(monkeypatch)
    calls=[]
    monkeypatch.setattr(chat_guest,"_send_code",lambda *a:calls.append(a))
    ChatGuestMailBudget.__table__.drop(e)
    chat_guest.ensure_chat_guest_schema(e)
    from sqlalchemy import inspect
    assert "chat_guest_mail_budget" not in inspect(e).get_table_names()
    response=c.post(url("/guest/challenge"),headers=H,json={"email":"missing@example.test"})
    assert response.status_code==503 and not calls

def test_smtp_explicit_switch_shares_budget_and_provider_rejection_is_counted(fixture,monkeypatch):
    c,e=fixture;ses_env(monkeypatch)
    seen=[]
    original=httpx.Client
    def rejected(req):
        seen.append("ses")
        return httpx.Response(200,json={"Response":{"Error":{"Code":"FailedOperation","Message":"synthetic-private-payload"},"RequestId":"synthetic-request"}})
    monkeypatch.setattr(chat_guest_ses.httpx,"Client",lambda *a,**kw:original(*a,transport=httpx.MockTransport(rejected),**kw))
    response=c.post(url("/guest/challenge"),headers=H,json={"email":"rejected@example.test"})
    assert response.status_code==503 and "synthetic-private-payload" not in response.text
    monkeypatch.setenv("CHAT_GUEST_EMAIL_PROVIDER","smtp")
    monkeypatch.setenv("CHAT_GUEST_SMTP_PORT","465")
    monkeypatch.setenv("CHAT_GUEST_SMTP_HOST","smtp.example.test")
    monkeypatch.setenv("CHAT_GUEST_SMTP_USER","fixture")
    monkeypatch.setenv("CHAT_GUEST_SMTP_PASSWORD","fixture-password")
    monkeypatch.setenv("CHAT_GUEST_SMTP_FROM","sender@example.test")
    class SMTP:
        def __init__(self,host,port,**kw):
            assert host=="smtp.example.test" and port==465
        def __enter__(self):return self
        def __exit__(self,*args):pass
        def login(self,u,p):assert u=="fixture" and p=="fixture-password"
        def send_message(self,mail):assert mail["To"]=="smtp@example.test";seen.append("smtp")
    monkeypatch.setattr(chat_guest.smtplib,"SMTP_SSL",SMTP)
    result=c.post(url("/guest/challenge"),headers=H,json={"email":"smtp@example.test"})
    assert result.status_code==200,result.text
    assert c.post(url("/guest/challenge"),headers=H,json={"email":"smtp2@example.test"}).status_code==503
    assert seen==["ses","smtp"]
    with Session(e) as db:assert db.get(ChatGuestMailBudget,1).total_attempts==2

def test_budget_migration_reupgrade_and_clock_backwards(tmp_path):
    from alembic.migration import MigrationContext
    from alembic.operations import Operations
    from pathlib import Path
    import importlib.util
    e=create_engine("sqlite:///"+str(tmp_path/"migration.sqlite"))
    rev=Path(__file__).resolve().parents[1]/"alembic"/"versions"/"f5a82c7d0e1b_chat_guest_mail_budget.py"
    spec=importlib.util.spec_from_file_location("fixture_quota_rev",rev);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
    assert m.down_revision=="f5a82c7d0e1a"
    with e.begin() as conn:
        with Operations.context(MigrationContext.configure(conn)):
            m.upgrade()
    day=datetime(2026,12,27,0,0)
    with Session(e) as db:
        row=db.get(ChatGuestMailBudget,1);row.total_attempts=999;row.daily_attempts=99;row.daily_day=(day+timedelta(hours=8)).date();db.commit()
        assert chat_guest_mail_budget.reserve(db,day-timedelta(days=1)) is False
        assert chat_guest_mail_budget.reserve(db,day,total_limit=1001) is False
        assert chat_guest_mail_budget.reserve(db,day) is True;db.commit()
        assert chat_guest_mail_budget.reserve(db,day+timedelta(days=1)) is False
    with e.begin() as conn:
        with Operations.context(MigrationContext.configure(conn)):
            m.downgrade();m.upgrade();m.upgrade()
    with Session(e) as db:assert db.get(ChatGuestMailBudget,1).total_attempts==1000
    e.dispose()

def test_mysql_budget_statement_order_and_atomic_where():
    from sqlalchemy.dialects import mysql
    class Result:rowcount=1
    class FakeDB:
        def execute(self,statement):
            sql=str(statement.compile(dialect=mysql.dialect()))
            set_clause,where=sql.split(" WHERE ",1)
            assert set_clause.index("total_attempts=")<set_clause.index("daily_attempts=")<set_clause.index("daily_day=")
            assert "CASE WHEN" in set_clause and "total_attempts <" in where and "daily_attempts <" in where
            return Result()
    assert chat_guest_mail_budget.reserve(FakeDB(),datetime(2026,12,27))

def test_mysql_budget_ddl_uses_fixed_singleton_primary_key():
    from sqlalchemy.dialects import mysql
    from sqlalchemy.schema import CreateTable
    sql=str(CreateTable(ChatGuestMailBudget.__table__).compile(dialect=mysql.dialect()))
    assert "AUTO_INCREMENT" not in sql.upper()
    assert "PRIMARY KEY (id)" in sql
    assert "CONSTRAINT ck_chat_guest_mail_budget_singleton CHECK (id=1)" in sql
