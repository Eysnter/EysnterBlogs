"""One bounded, revisioned public avatar per local chat identity."""
from sqlalchemy import ForeignKey, LargeBinary, String
from sqlalchemy.orm import Mapped, mapped_column
from app.models.base import BaseModel


class ChatProfileAvatar(BaseModel):
    __tablename__ = "chat_profile_avatars"
    identity_id: Mapped[int] = mapped_column(ForeignKey("chat_identities.id", ondelete="CASCADE"), unique=True, nullable=False)
    revision: Mapped[str] = mapped_column(String(32), unique=True, nullable=False)
    avatar_blob: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)


def ensure_chat_profile_avatar_schema(bind):
    ChatProfileAvatar.__table__.create(bind, checkfirst=True)