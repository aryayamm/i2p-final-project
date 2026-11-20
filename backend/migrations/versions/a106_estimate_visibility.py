"""Store seller consent and immutable estimate metadata."""
from alembic import op
import sqlalchemy as sa

revision = "a106_estimate_visibility"
down_revision = "a105_wanted_images"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("listings", sa.Column("show_estimate", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("estimates", sa.Column("item_fingerprint", sa.String(64)))
    op.add_column("estimates", sa.Column("confidence", sa.String(6)))
    op.add_column("estimates", sa.Column("factors", sa.JSON()))
    op.add_column("estimates", sa.Column("volatile", sa.Boolean()))


def downgrade():
    for name in ("volatile", "factors", "confidence", "item_fingerprint"):
        op.drop_column("estimates", name)
    op.drop_column("listings", "show_estimate")
