"""Add provider-scoped Waline identity links; no password, email or token stored."""
from alembic import op
from app.models.chat_account import ChatWalineAccount
from app.services.chat_waline import ensure_chat_waline_schema
revision="f1026ab2c9de"
down_revision="f1026ab2c9dd"
branch_labels=None
depends_on=None
def upgrade():
    ensure_chat_waline_schema(op.get_bind())
def downgrade():
    bind=op.get_bind()
    if bind.execute(ChatWalineAccount.__table__.select().limit(1)).first():
        raise RuntimeError("Cannot discard existing Waline identity links")
    ChatWalineAccount.__table__.drop(bind,checkfirst=True)
