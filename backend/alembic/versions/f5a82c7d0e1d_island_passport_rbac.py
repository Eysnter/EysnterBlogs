"""Explicit scoped island passport permissions and immutable audit trail."""
from alembic import op
from app.models.island_passport_rbac import ensure_island_passport_rbac_schema
revision="f5a82c7d0e1d"
down_revision="f5a82c7d0e1c"
branch_labels=None
depends_on=None

def upgrade():
    ensure_island_passport_rbac_schema(op.get_bind())

def downgrade():
    # Keep revoked roles and permission audit as security evidence.
    pass
