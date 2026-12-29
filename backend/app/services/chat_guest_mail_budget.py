"""Atomic reservation before outbound mail. Never refund an attempted send."""
from datetime import date,datetime,timedelta,timezone
import os,re
from sqlalchemy import case,inspect,or_,update
from sqlalchemy.engine import Connection
from app.models.chat_guest_mail_budget import ChatGuestMailBudget

TOTAL_HARD_CAP=1000
DAILY_HARD_CAP=100
_CST=timezone(timedelta(hours=8))

def ensure_budget_schema(bind):
    # A deleted/missing singleton in an existing table is NOT recreated; doing
    # so could replenish the lifetime quota. Recovery is an operator task.
    def ensure(conn):
        table=ChatGuestMailBudget.__table__
        if inspect(conn).has_table(table.name):return
        table.create(conn)
        conn.execute(table.insert().values(id=1,total_attempts=0,daily_attempts=0,daily_day=date(1970,1,1)))
    if isinstance(bind,Connection):ensure(bind)
    else:
        with bind.begin() as conn:ensure(conn)

def configured_limits():
    limits=[]
    for name,maximum in (("CHAT_GUEST_MAIL_TOTAL_LIMIT",TOTAL_HARD_CAP),("CHAT_GUEST_MAIL_DAILY_LIMIT",DAILY_HARD_CAP)):
        raw=os.environ.get(name,str(maximum))
        if not re.fullmatch(r"[1-9][0-9]{0,3}",raw):return None
        value=int(raw)
        if value>maximum:return None
        limits.append(value)
    return tuple(limits)

def reserve(db,now,total_limit=TOTAL_HARD_CAP,daily_limit=DAILY_HARD_CAP):
    # This function participates in the caller's transaction: commit it with
    # the OTP challenge before the network call. Conditional UPDATE serializes
    # across DB connections and workers. No read/modify/write race.
    if type(total_limit) is not int or type(daily_limit) is not int or not 1<=total_limit<=TOTAL_HARD_CAP or not 1<=daily_limit<=DAILY_HARD_CAP:return False
    if now.tzinfo is None:now=now.replace(tzinfo=timezone.utc)
    day=now.astimezone(_CST).date()
    budget=ChatGuestMailBudget
    result=db.execute(update(budget).where(
        budget.id==1,budget.total_attempts>=0,budget.total_attempts<total_limit,
        budget.daily_attempts>=0,budget.daily_attempts<=budget.total_attempts,
        or_(budget.daily_day<day,(budget.daily_day==day)&(budget.daily_attempts<daily_limit)),
    ).ordered_values((budget.total_attempts,budget.total_attempts+1),
        (budget.daily_attempts,case((budget.daily_day<day,1),else_=budget.daily_attempts+1)),
        (budget.daily_day,day),(budget.updated_at,now.astimezone(timezone.utc).replace(tzinfo=None))
    ).execution_options(synchronize_session=False))
    return result.rowcount==1
