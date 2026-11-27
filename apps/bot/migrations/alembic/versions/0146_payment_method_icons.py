"""Persist custom payment-method icons and colors.

Revision ID: 0146
Revises: 0145
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0146'
down_revision: Union[str, None] = '0145'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if 'payment_method_configs' not in inspector.get_table_names():
        return
    existing = {column['name'] for column in inspector.get_columns('payment_method_configs')}
    if 'icon_url' not in existing:
        op.add_column('payment_method_configs', sa.Column('icon_url', sa.String(length=500), nullable=True))
    if 'icon_color' not in existing:
        op.add_column('payment_method_configs', sa.Column('icon_color', sa.String(length=7), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if 'payment_method_configs' not in inspector.get_table_names():
        return
    existing = {column['name'] for column in inspector.get_columns('payment_method_configs')}
    if 'icon_color' in existing:
        op.drop_column('payment_method_configs', 'icon_color')
    if 'icon_url' in existing:
        op.drop_column('payment_method_configs', 'icon_url')
