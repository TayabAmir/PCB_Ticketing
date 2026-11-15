"""payment method

Revision ID: a1b2c3d4e5f6
Revises: 0470955d96eb
Create Date: 2026-11-15 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'a1b2c3d4e5f6'
down_revision: Union[str, Sequence[str], None] = '0470955d96eb'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('payment_transactions', sa.Column('method', sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column('payment_transactions', 'method')
