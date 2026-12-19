"""Locate the next pending snapshot without scanning unrelated service queues."""
from alembic import op

revision = "e329db12af20"
down_revision = "c019bf214b7e"
branch_labels = depends_on = None


def upgrade():
    op.create_index("pcb_outbox_kind_seq", "pcb_outbox", ["kind", "seq"])


def downgrade():
    op.drop_index("pcb_outbox_kind_seq", table_name="pcb_outbox")
