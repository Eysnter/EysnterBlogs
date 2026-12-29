"""Add private verified guest tables; leave chat identities and members intact."""
from alembic import op
from app.models.chat import ChatIdentity  # register referenced table metadata
from app.models.chat_guest import ChatVerifiedGuest,ChatGuestChallenge,ChatGuestDevice,ChatGuestAccess
revision="f5a82c7d0e19"
down_revision="cf973e2110ab"
branch_labels=None
depends_on=None
def upgrade():
    for model in (ChatVerifiedGuest,ChatGuestChallenge,ChatGuestDevice,ChatGuestAccess):model.__table__.create(op.get_bind(),checkfirst=True)
def downgrade():
    for model in (ChatGuestAccess,ChatGuestDevice,ChatGuestChallenge,ChatVerifiedGuest):model.__table__.drop(op.get_bind(),checkfirst=True)

