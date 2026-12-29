"""Independent consent to anonymous member directory visibility."""
from alembic import op
from app.models.chat_members import ensure_chat_member_schema

revision="f5a82c7d0e1f"
down_revision="f5a82c7d0e1e"
branch_labels=None
depends_on=None

def upgrade():
    ensure_chat_member_schema(op.get_bind())

def downgrade():
    # Keep privacy preferences during a code rollback; never widen consent.
    pass
