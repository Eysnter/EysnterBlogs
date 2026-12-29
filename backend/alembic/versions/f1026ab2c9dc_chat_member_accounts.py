"""Add independent community accounts and revocable device sessions."""
from alembic import op
from app.services.chat_account import ensure_chat_account_schema
from app.models.chat_account import ChatMemberAccount,ChatMemberSession
revision="f1026ab2c9dc"
down_revision="f1026ab2c9db"
branch_labels=None
depends_on=None
def upgrade():
    ensure_chat_account_schema(op.get_bind())
def downgrade():
    # Do not silently delete credentials/accounts with persistent authored content.
    bind=op.get_bind()
    if bind.execute(ChatMemberAccount.__table__.select().limit(1)).first():
        raise RuntimeError("Cannot downgrade community accounts with existing memberships")
    ChatMemberSession.__table__.drop(bind,checkfirst=True)
    ChatMemberAccount.__table__.drop(bind,checkfirst=True)
