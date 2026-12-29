"""Role grants and owner audit, separate from public profile labels and CMS users."""
from sqlalchemy import Boolean, ForeignKey, Integer, JSON, String
from sqlalchemy.orm import Mapped,mapped_column
from app.models.base import BaseModel

class IslandPassportAuthorization(BaseModel):
    __tablename__="island_passport_authorizations"
    identity_id:Mapped[int]=mapped_column(ForeignKey("chat_identities.id",ondelete="CASCADE"),unique=True,nullable=False)
    verified_badge:Mapped[bool]=mapped_column(Boolean,nullable=False,default=False)
    grants:Mapped[list]=mapped_column(JSON,nullable=False,default=list)
    revision:Mapped[int]=mapped_column(Integer,nullable=False,default=0)

class IslandPassportAudit(BaseModel):
    __tablename__="island_passport_audit"
    # Deliberately no FKs: deletion or deactivation cannot erase permission evidence.
    actor_admin_id:Mapped[int]=mapped_column(Integer,nullable=False,index=True)
    target_type:Mapped[str]=mapped_column(String(20),nullable=False)
    target_id:Mapped[int]=mapped_column(Integer,nullable=False,index=True)
    before:Mapped[dict]=mapped_column(JSON,nullable=False)
    after:Mapped[dict]=mapped_column(JSON,nullable=False)
    reason:Mapped[str]=mapped_column(String(200),nullable=False)

def ensure_island_passport_rbac_schema(bind):
    IslandPassportAuthorization.__table__.create(bind,checkfirst=True)
    IslandPassportAudit.__table__.create(bind,checkfirst=True)
