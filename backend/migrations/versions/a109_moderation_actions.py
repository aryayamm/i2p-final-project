"""Audit decisions on individual chat reports."""
from alembic import op
import sqlalchemy as sa

revision = "a109_moderation_actions"
down_revision = "a108_chat"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("moderation_actions",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("thread", sa.String(36), sa.ForeignKey("chat_threads.id"), nullable=False),
        sa.Column("reporter", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("reported_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("actor", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("decision", sa.String(8), nullable=False),
        sa.Column("note", sa.String(500), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("thread", "reporter", "reported_at"),
        sa.CheckConstraint("decision IN ('resolve','dismiss')"))


def downgrade():
    op.drop_table("moderation_actions")
