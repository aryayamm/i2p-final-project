"""Associate reference images with wanted posts."""
from alembic import op
import sqlalchemy as sa
revision = "a105_wanted_images"
down_revision = "a104_profile_avatar"
branch_labels = None
depends_on = None

def upgrade():
    op.add_column("images", sa.Column("wanted_id", sa.String(36), nullable=True))
    op.create_foreign_key("images_wanted_fk", "images", "wanted_posts", ["wanted_id"], ["id"])
    op.create_index("ix_images_wanted_id", "images", ["wanted_id"])
    op.drop_constraint("image_one_purpose", "images", type_="check")
    op.create_check_constraint("image_one_purpose", "images", "num_nonnulls(listing_id, avatar_user_id, wanted_id) <= 1")

def downgrade():
    op.drop_constraint("image_one_purpose", "images", type_="check")
    op.drop_index("ix_images_wanted_id", table_name="images")
    op.drop_constraint("images_wanted_fk", "images", type_="foreignkey")
    op.drop_column("images", "wanted_id")
    op.create_check_constraint("image_one_purpose", "images", "num_nonnulls(listing_id, avatar_user_id) <= 1")
