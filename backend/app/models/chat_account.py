"""Independent local community account and device sessions; no administrator User linkage."""
from datetime import datetime
from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped,mapped_column
from app.models.base import BaseModel

class ChatMemberAccount(BaseModel):
    __tablename__="chat_member_accounts"
    identity_id:Mapped[int]=mapped_column(Integer,ForeignKey("chat_identities.id",ondelete="CASCADE"),unique=True,nullable=False)
    username:Mapped[str]=mapped_column(String(32),unique=True,nullable=False)
    password_hash:Mapped[str]=mapped_column(String(180),nullable=False)
    is_active:Mapped[bool]=mapped_column(Boolean,nullable=False,default=True)

class ChatMemberSession(BaseModel):
    __tablename__="chat_member_sessions"
    __table_args__=(Index("ix_chat_member_session_account_expiry","account_id","expires_at"),)
    account_id:Mapped[int]=mapped_column(Integer,ForeignKey("chat_member_accounts.id",ondelete="CASCADE"),nullable=False)
    token_hash:Mapped[str]=mapped_column(String(64),unique=True,nullable=False)
    expires_at:Mapped[datetime]=mapped_column(DateTime,nullable=False)

class ChatWalineAccount(BaseModel):
    __tablename__="chat_waline_accounts"
    __table_args__=(UniqueConstraint("issuer_hash","subject_hash",name="uq_chat_waline_issuer_subject"),)
    issuer_hash:Mapped[str]=mapped_column(String(64),nullable=False)
    subject_hash:Mapped[str]=mapped_column(String(64),nullable=False)
    account_id:Mapped[int]=mapped_column(Integer,ForeignKey("chat_member_accounts.id",ondelete="CASCADE"),unique=True,nullable=False)
    source_avatar:Mapped[str|None]=mapped_column(String(300),nullable=True)
    source_nickname:Mapped[str|None]=mapped_column(String(40),nullable=True)
    avatar_customized:Mapped[bool]=mapped_column(Boolean,nullable=False,default=False,server_default="0")
    nickname_customized:Mapped[bool]=mapped_column(Boolean,nullable=False,default=False,server_default="0")
