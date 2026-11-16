"""assigned seats: seat_holds table and tickets.seat

Revision ID: b7c8d9e0f1a2
Revises: a1b2c3d4e5f6
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'b7c8d9e0f1a2'
down_revision: Union[str, Sequence[str], None] = 'a1b2c3d4e5f6'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'seat_holds',
        sa.Column('id', sa.String(), primary_key=True),
        sa.Column('inventory_id', sa.String(), sa.ForeignKey('inventory.id'), nullable=False),
        sa.Column('seat', sa.String(), nullable=False),
        sa.Column('booking_id', sa.String(), sa.ForeignKey('bookings.id'), nullable=False),
        sa.UniqueConstraint('inventory_id', 'seat'),
    )
    op.create_index('ix_seat_holds_booking_id', 'seat_holds', ['booking_id'])
    op.add_column('tickets', sa.Column('seat', sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column('tickets', 'seat')
    op.drop_index('ix_seat_holds_booking_id', table_name='seat_holds')
    op.drop_table('seat_holds')
