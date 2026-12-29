"""Private guest identity registry, email challenge and revocable device credentials."""
from datetime import datetime
from sqlalchemy import Boolean,DateTime,ForeignKey,Integer,String,Index,LargeBinary
from sqlalchemy.orm import Mapped,mapped_column
from app.models.base import BaseModel

class ChatVerifiedGuest(BaseModel):
    __tablename__="chat_verified_guests"
    identity_id:Mapped[int]=mapped_column(ForeignKey("chat_identities.id",ondelete="CASCADE"),unique=True,nullable=False)
    email_hash:Mapped[str]=mapped_column(String(64),unique=True,nullable=False)
    avatar_blob:Mapped[bytes|None]=mapped_column(LargeBinary,nullable=True)

class ChatGuestChallenge(BaseModel):
    __tablename__="chat_guest_challenges"
    email_hash:Mapped[str]=mapped_column(String(64),unique=True,nullable=False)
    challenge_id:Mapped[str]=mapped_column(String(32),unique=True,nullable=False)
    code_hash:Mapped[str]=mapped_column(String(64),nullable=False)
    issued_at:Mapped[datetime]=mapped_column(DateTime,nullable=False)
    expires_at:Mapped[datetime]=mapped_column(DateTime,nullable=False)
    window_start:Mapped[datetime]=mapped_column(DateTime,nullable=False)
    send_count:Mapped[int]=mapped_column(Integer,nullable=False,default=1)
    attempts:Mapped[int]=mapped_column(Integer,nullable=False,default=0)
    consumed:Mapped[bool]=mapped_column(Boolean,nullable=False,default=False)

class ChatGuestDevice(BaseModel):
    __tablename__="chat_guest_devices"
    identity_id:Mapped[int]=mapped_column(ForeignKey("chat_identities.id",ondelete="CASCADE"),index=True,nullable=False)
    refresh_hash:Mapped[str]=mapped_column(String(64),unique=True,nullable=False)
    expires_at:Mapped[datetime]=mapped_column(DateTime,nullable=False,index=True)

class ChatGuestAccess(BaseModel):
    __tablename__="chat_guest_access"
    device_id:Mapped[int]=mapped_column(ForeignKey("chat_guest_devices.id",ondelete="CASCADE"),index=True,nullable=False)
    token_hash:Mapped[str]=mapped_column(String(64),unique=True,nullable=False)
    expires_at:Mapped[datetime]=mapped_column(DateTime,nullable=False,index=True)

