"""Add optional island passport presentation; no identity copy or email storage."""
from alembic import op
from app.models.island_passport import IslandPassport
revision="f5a82c7d0e1c"
down_revision="f5a82c7d0e1b"
branch_labels=None
depends_on=None
def upgrade():
    IslandPassport.__table__.create(op.get_bind(),checkfirst=True)
def downgrade():
    pass
