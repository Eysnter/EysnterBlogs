"""Bound durable Matrix admission ledger reads to the recent time range."""
from alembic import op
from app.services.chat_matrix import ensure_matrix_rate_indexes
from app.models.chat_matrix import ChatMatrixOutbox, ChatMatrixAction
revision="f1026ab2c9db"
down_revision="f1026ab2c9da"
branch_labels=None
depends_on=None


def upgrade():
    ensure_matrix_rate_indexes(op.get_bind())


def downgrade():
    for model,name in ((ChatMatrixOutbox,"ix_chat_matrix_outbox_rate"),(ChatMatrixAction,"ix_chat_matrix_actions_rate")):
        next(index for index in model.__table__.indexes if index.name==name).drop(op.get_bind(),checkfirst=True)
