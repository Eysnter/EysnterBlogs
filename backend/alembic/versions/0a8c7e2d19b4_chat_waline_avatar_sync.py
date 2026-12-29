"""Store verified source avatar and preserve explicit member overrides."""
from alembic import op
import sqlalchemy as sa
revision="0a8c7e2d19b4"
down_revision="f1026ab2c9e0"
branch_labels=None
depends_on=None
def upgrade():
    cols={c["name"] for c in sa.inspect(op.get_bind()).get_columns("chat_waline_accounts")}
    if "source_avatar" not in cols:op.add_column("chat_waline_accounts",sa.Column("source_avatar",sa.String(300),nullable=True))
    if "source_nickname" not in cols:op.add_column("chat_waline_accounts",sa.Column("source_nickname",sa.String(40),nullable=True))
    if "avatar_customized" not in cols:op.add_column("chat_waline_accounts",sa.Column("avatar_customized",sa.Boolean(),server_default=sa.false(),nullable=False))
    if "nickname_customized" not in cols:op.add_column("chat_waline_accounts",sa.Column("nickname_customized",sa.Boolean(),server_default=sa.false(),nullable=False))
def downgrade():
    for name in ("nickname_customized","avatar_customized","source_nickname","source_avatar"):op.drop_column("chat_waline_accounts",name)
