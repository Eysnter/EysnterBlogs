"""Chat profile extension with no account credentials or contact identifiers."""
from sqlalchemy import String, Integer, UniqueConstraint, inspect, text
from sqlalchemy.engine import Connection
from sqlalchemy.orm import Mapped, mapped_column
from app.models.base import BaseModel

class ChatProfile(BaseModel):
    __tablename__ = "chat_profiles"
    __table_args__ = (UniqueConstraint("identity_id", name="uq_chat_profile_identity"),)
    identity_id: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(80), nullable=False, default="")
    bio: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    availability: Mapped[str] = mapped_column(String(12), nullable=False, default="online")
    badge: Mapped[str] = mapped_column(String(24), nullable=False, default="")
    badge_color: Mapped[str] = mapped_column(String(12), nullable=False, default="mint")
    website_url: Mapped[str | None] = mapped_column(String(512), nullable=True, default=None)


def ensure_chat_profile_schema(bind):
    """Add only the optional homepage column to legacy chat profile tables."""
    def ensure(conn):
        ChatProfile.__table__.create(conn, checkfirst=True)
        from app.models.chat_profile_avatar import ensure_chat_profile_avatar_schema
        ensure_chat_profile_avatar_schema(conn)
        if "website_url" not in {column["name"] for column in inspect(conn).get_columns("chat_profiles")}:
            conn.execute(text("ALTER TABLE chat_profiles ADD COLUMN website_url VARCHAR(512) NULL"))
    if isinstance(bind, Connection):
        ensure(bind)
    else:
        with bind.begin() as conn:
            ensure(conn)
