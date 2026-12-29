"""Public passport presentation only; identity and credentials stay in chat tables."""
from sqlalchemy import Boolean,ForeignKey,String
from sqlalchemy.orm import Mapped,mapped_column
from app.models.base import BaseModel

class IslandPassport(BaseModel):
    __tablename__="island_passports"
    identity_id:Mapped[int]=mapped_column(ForeignKey("chat_identities.id",ondelete="CASCADE"),unique=True,nullable=False)
    website_name:Mapped[str|None]=mapped_column(String(80),nullable=True)
    website_customized:Mapped[bool]=mapped_column(Boolean,nullable=False,default=False,server_default="0")
    avatar_animal:Mapped[str|None]=mapped_column(String(24),nullable=True)

def ensure_passport_schema(bind):
    IslandPassport.__table__.create(bind,checkfirst=True)
