"""Opt-in Waline comment AI settings, review queue and public annotation state."""
from datetime import datetime
from sqlalchemy import Boolean, Integer, JSON, String, Text, DateTime, Index
from sqlalchemy.orm import Mapped, mapped_column, Session
from app.models.base import BaseModel


class WalineAIConfig(BaseModel):
    __tablename__ = "waline_ai_config"
    enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    provider: Mapped[str] = mapped_column(String(20), default="glm", nullable=False)
    model: Mapped[str] = mapped_column(String(100), default="", nullable=False)
    daily_limit: Mapped[int] = mapped_column(Integer, default=20, nullable=False)
    revision: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    budget_day: Mapped[str] = mapped_column(String(10), default="", nullable=False)
    budget_used: Mapped[int] = mapped_column(Integer, default=0, nullable=False)


class WalineAITask(BaseModel):
    __tablename__ = "waline_ai_tasks"
    __table_args__ = (Index("ix_waline_ai_path_status", "path", "status"),)
    comment_id: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    path: Mapped[str] = mapped_column(String(700), nullable=False)
    # Hash the full canonical source; only queue limited redacted text.
    source_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    prompt: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="queued", index=True, nullable=False)
    revision: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    started_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    emotions: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    intents: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    reply: Mapped[str | None] = mapped_column(Text, nullable=True)
    risk: Mapped[str | None] = mapped_column(String(12), nullable=True)


def ensure_waline_ai_schema(bind):
    for model in (WalineAIConfig, WalineAITask):
        model.__table__.create(bind, checkfirst=True)
    with Session(bind=bind) as db:
        if db.get(WalineAIConfig, 1) is None:
            db.add(WalineAIConfig(id=1))
        db.commit()


