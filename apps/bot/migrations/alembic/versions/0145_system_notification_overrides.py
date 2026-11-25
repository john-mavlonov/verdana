"""Add sparse overrides for existing Telegram notifications.

Revision ID: 0145
Revises: 0144
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0145'
down_revision: Union[str, None] = '0144'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'system_notification_overrides',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('notification_type', sa.String(length=100), nullable=False),
        sa.Column('language', sa.String(length=10), nullable=False),
        sa.Column('overrides', sa.JSON(), nullable=False, server_default=sa.text("'{}'")),
        sa.Column('is_enabled_override', sa.Boolean(), nullable=True),
        sa.Column('updated_by', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(['updated_by'], ['users.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint(
            'notification_type', 'language', name='uq_system_notification_override_type_language'
        ),
    )
    op.create_index(
        'ix_system_notification_overrides_type',
        'system_notification_overrides',
        ['notification_type'],
    )


def downgrade() -> None:
    op.drop_index('ix_system_notification_overrides_type', table_name='system_notification_overrides')
    op.drop_table('system_notification_overrides')
