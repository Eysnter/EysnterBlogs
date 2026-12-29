"""Add optional registered-chat member reference to native comments without backfill."""
from alembic import op
from app.services.comment_service import ensure_comment_identity_schema
revision = "f1026ab2c9dd"
down_revision = "f1026ab2c9dc"
branch_labels = None
depends_on = None
def upgrade():
    ensure_comment_identity_schema(op.get_bind())
def downgrade():
    # Do not discard historical identity attribution on code rollback.
    pass
