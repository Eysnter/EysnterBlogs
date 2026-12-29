"""Explicit opt-in room directory; online state is never stored."""
from datetime import date
from sqlalchemy import Boolean, Date, Integer, UniqueConstraint, Index, inspect, false
from sqlalchemy.engine import Connection
from sqlalchemy.orm import Mapped,mapped_column
from app.models.base import Base

class ChatRoomParticipant(Base):
    __tablename__="chat_room_participants"
    __table_args__=(UniqueConstraint("room_id","identity_id",name="uq_chat_room_participant"),Index("ix_chat_room_participant_list","room_id","listed","identity_id"),)
    id:Mapped[int]=mapped_column(Integer,primary_key=True)
    room_id:Mapped[int]=mapped_column(Integer,nullable=False)
    identity_id:Mapped[int]=mapped_column(Integer,nullable=False)
    listed:Mapped[bool]=mapped_column(Boolean,nullable=False,default=False,server_default="0")
    public_listed:Mapped[bool]=mapped_column(Boolean,nullable=False,default=False,server_default=false())
    choice_made:Mapped[bool]=mapped_column(Boolean,nullable=False,default=False,server_default="0")
    activity_day:Mapped[date]=mapped_column(Date,nullable=False)

def ensure_chat_member_schema(bind):
    # Alembic and application startup may run in either order. Never backfill consent.
    if not isinstance(bind,Connection):
        with bind.begin() as conn:
            ensure_chat_member_schema(conn)
        return
    ChatRoomParticipant.__table__.create(bind,checkfirst=True)
    names={column["name"] for column in inspect(bind).get_columns(ChatRoomParticipant.__tablename__)}
    if "public_listed" not in names:
        bind.exec_driver_sql("ALTER TABLE chat_room_participants ADD COLUMN public_listed BOOLEAN NOT NULL DEFAULT FALSE")
