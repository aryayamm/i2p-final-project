"""Private marketplace messaging."""
from alembic import op

revision = "a108_chat"
down_revision = "a107_purchase_requests"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""CREATE TABLE chat_threads (
        id varchar(36) PRIMARY KEY, kind varchar(8) NOT NULL, source_id varchar(36) NOT NULL,
        title varchar(120) NOT NULL, owner varchar(36) NOT NULL REFERENCES users(id),
        guest varchar(36) NOT NULL REFERENCES users(id), UNIQUE(kind, source_id, guest))""")
    op.create_index("ix_chat_threads_owner", "chat_threads", ["owner"])
    op.create_index("ix_chat_threads_guest", "chat_threads", ["guest"])
    op.execute("""CREATE TABLE chat_messages (
        id serial PRIMARY KEY, thread varchar(36) NOT NULL REFERENCES chat_threads(id),
        sender varchar(36) NOT NULL REFERENCES users(id), body varchar(2000) NOT NULL,
        created timestamptz NOT NULL, seen boolean NOT NULL)""")
    op.create_index("ix_chat_messages_thread", "chat_messages", ["thread"])
    op.execute("""CREATE TABLE chat_blocks (owner varchar(36) REFERENCES users(id),
        other varchar(36) REFERENCES users(id), PRIMARY KEY(owner, other))""")
    op.execute("""CREATE TABLE chat_reports (thread varchar(36) REFERENCES chat_threads(id),
        reporter varchar(36) REFERENCES users(id), created timestamptz NOT NULL, PRIMARY KEY(thread, reporter))""")


def downgrade():
    for table in ("chat_reports", "chat_blocks", "chat_messages", "chat_threads"):
        op.drop_table(table)
