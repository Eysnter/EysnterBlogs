"""Persist an opt-in per-site development fixture switch."""
from alembic import op
import sqlalchemy as sa
revision="cf973e2110ab"
down_revision="0a8c7e2d19b4"
branch_labels=None
depends_on=None
def upgrade():
    cols={c["name"] for c in sa.inspect(op.get_bind()).get_columns("visit_analytics_settings")}
    if "demo_data_enabled" not in cols:op.add_column("visit_analytics_settings",sa.Column("demo_data_enabled",sa.Boolean(),server_default=sa.false(),nullable=False))
def downgrade():
    cols={c["name"] for c in sa.inspect(op.get_bind()).get_columns("visit_analytics_settings")}
    if "demo_data_enabled" in cols:op.drop_column("visit_analytics_settings","demo_data_enabled")
