"""Persistent global reservation ledger; no email, provider credential or OTP."""
from datetime import date
from sqlalchemy import Date,Integer,CheckConstraint
from sqlalchemy.orm import Mapped,mapped_column
from app.models.base import BaseModel

class ChatGuestMailBudget(BaseModel):
    __tablename__="chat_guest_mail_budget"
    __table_args__=(
        CheckConstraint("id=1",name="ck_chat_guest_mail_budget_singleton"),
        CheckConstraint("total_attempts>=0 AND total_attempts<=1000",name="ck_chat_guest_mail_total_bound"),
        CheckConstraint("daily_attempts>=0 AND daily_attempts<=100",name="ck_chat_guest_mail_day_bound"),
        CheckConstraint("daily_attempts<=total_attempts",name="ck_chat_guest_mail_consistent"),
    )
    # A fixed ledger singleton, not an auto-generated identity.
    id:Mapped[int]=mapped_column(Integer,primary_key=True,index=True,autoincrement=False)
    total_attempts:Mapped[int]=mapped_column(Integer,nullable=False)
    daily_attempts:Mapped[int]=mapped_column(Integer,nullable=False)
    daily_day:Mapped[date]=mapped_column(Date,nullable=False)
