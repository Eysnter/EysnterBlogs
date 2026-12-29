"""Optional, explicitly published chat member homepage link."""
from alembic import op
from app.models.chat_profile import ensure_chat_profile_schema

revision = "f1026ab2c9e0"
down_revision = "f1026ab2c9df"
branch_labels = None
depends_on = None


def upgrade():
    ensure_chat_profile_schema(op.get_bind())


def downgrade():
    # Preserve explicit user profile information on code rollback.
    pass
