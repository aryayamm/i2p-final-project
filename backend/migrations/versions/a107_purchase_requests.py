"""Negotiable listing purchase requests."""
from alembic import op
import sqlalchemy as sa

revision = "a107_purchase_requests"
down_revision = "a106_estimate_visibility"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("purchase_requests",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("listing_id", sa.String(36), sa.ForeignKey("listings.id", ondelete="CASCADE"), nullable=False),
        sa.Column("buyer_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("status", sa.String(12), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("status IN ('pending','withdrawn','selected','closed')"),
        sa.UniqueConstraint("listing_id", "buyer_id", name="uq_purchase_request_buyer"))
    op.create_index("ix_purchase_requests_queue", "purchase_requests", ["listing_id", "status", "created_at"])
    op.create_index("ix_purchase_requests_buyer_id", "purchase_requests", ["buyer_id"])


def downgrade():
    op.drop_table("purchase_requests")
