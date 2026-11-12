"""Add profile bio and uploaded avatar association."""
from alembic import op
import sqlalchemy as sa
revision = "a104_profile_avatar"
down_revision = "c8bb68061bfc"
branch_labels = None
depends_on = None

def upgrade():
    op.add_column("users", sa.Column("bio", sa.String(500), nullable=False, server_default=""))
    op.add_column("images", sa.Column("avatar_user_id", sa.String(36), nullable=True))
    op.create_foreign_key("images_avatar_user_fk", "images", "users", ["avatar_user_id"], ["id"])
    op.create_unique_constraint("images_avatar_user_unique", "images", ["avatar_user_id"])
    op.create_check_constraint("image_one_purpose", "images", "num_nonnulls(listing_id, avatar_user_id) <= 1")

def downgrade():
    op.drop_constraint("image_one_purpose", "images", type_="check")
    op.drop_constraint("images_avatar_user_unique", "images", type_="unique")
    op.drop_constraint("images_avatar_user_fk", "images", type_="foreignkey")
    op.drop_column("images", "avatar_user_id")
    op.drop_column("users", "bio")
