"""Persist one-time tariff gateway checkout state.

Revision ID: 0144
Revises: 0143
"""

import sqlalchemy as sa
from alembic import op


revision = '0144'
down_revision = '0143'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        'tariff_purchase_intents',
        sa.Column('status', sa.String(length=20), nullable=False, server_default='completed'),
    )
    op.add_column('tariff_purchase_intents', sa.Column('payment_method', sa.String(length=50), nullable=True))
    op.add_column('tariff_purchase_intents', sa.Column('payment_url', sa.Text(), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    if bind.execute(sa.text("SELECT 1 FROM tariff_purchase_intents WHERE status = 'pending' LIMIT 1")).first():
        raise RuntimeError('Cannot discard pending tariff gateway checkouts')
    op.drop_column('tariff_purchase_intents', 'payment_url')
    op.drop_column('tariff_purchase_intents', 'payment_method')
    op.drop_column('tariff_purchase_intents', 'status')
