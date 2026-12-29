"""Waline optional AI review queue (additive only)."""
from alembic import op
revision = "f1026ab2c9df"
down_revision = "f1026ab2c9de"
branch_labels = None
depends_on = None


def upgrade():
    from app.models.waline_ai import ensure_waline_ai_schema
    ensure_waline_ai_schema(op.get_bind())


def downgrade():
    # The optional feature can be disabled without destroying reviewed user data.
    # Refuse destructive downgrade when the queue contains any records.
    from app.models.waline_ai import WalineAIConfig, WalineAITask
    from sqlalchemy import select, func
    bind = op.get_bind()
    if bind.execute(select(func.count()).select_from(WalineAITask.__table__)).scalar():
        raise RuntimeError("Waline AI queue contains reviewed data; disable it rather than destructively downgrade.")
    for model in (WalineAITask, WalineAIConfig):
        model.__table__.drop(bind, checkfirst=True)

