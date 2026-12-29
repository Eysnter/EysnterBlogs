"""Persistent sitewide guest OTP reservation quota (lifetime and China day)."""
from alembic import op
from app.services.chat_guest_mail_budget import ensure_budget_schema
revision="f5a82c7d0e1b"
down_revision="f5a82c7d0e1a"
branch_labels=None
depends_on=None
def upgrade():
    ensure_budget_schema(op.get_bind())
def downgrade():
    # Intentionally retain the counters across code rollback. Dropping the
    # table would reset the lifetime cap and could generate unexpected costs.
    pass
