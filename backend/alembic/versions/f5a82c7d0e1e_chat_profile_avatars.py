"""Revisioned local chat avatars with bounded static raster data."""
from alembic import op
from app.models.chat_profile_avatar import ensure_chat_profile_avatar_schema

revision = "f5a82c7d0e1e"
down_revision = "f5a82c7d0e1d"
branch_labels = None
depends_on = None


def upgrade():
    ensure_chat_profile_avatar_schema(op.get_bind())


def downgrade():
    # Retain user-selected avatars during a code rollback.
    pass