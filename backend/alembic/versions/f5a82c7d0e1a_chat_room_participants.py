"""Room participant directory; no historical membership backfill."""
from alembic import op
from app.models.chat_members import ChatRoomParticipant

revision="f5a82c7d0e1a"
down_revision="f5a82c7d0e19"
branch_labels=None
depends_on=None

def upgrade():
    ChatRoomParticipant.__table__.create(op.get_bind(),checkfirst=True)

def downgrade():
    pass
