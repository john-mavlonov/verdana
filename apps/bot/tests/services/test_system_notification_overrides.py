import sys
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.database.models import SystemNotificationOverride, UserStatus
from app.services.notification_delivery_service import NotificationDeliveryService, NotificationType
from app.services.notification_types import NotificationType as NotificationTypeEnum
from app.services.system_notification_catalog import get_system_notification_registry
from app.services.system_notification_overrides import (
    apply_notification_override,
    build_notification_markup,
    get_all_notification_overrides,
    render_context_template,
    reset_notification_override,
    save_notification_override,
)


def test_catalog_contains_each_declared_notification_once():
    items = get_system_notification_registry()
    keys = [item['notification_type'] for item in items]

    assert len(keys) == len(NotificationTypeEnum)
    assert set(keys) == {item.value for item in NotificationTypeEnum}
    assert len(keys) == len(set(keys))


def test_template_interpolation_escapes_user_values_without_evaluating_code():
    rendered = render_context_template('Hello {name}: {missing} {__import__}', {'name': '<Ana & Co>'})

    assert rendered == 'Hello &lt;Ana &amp; Co&gt;:  '


def test_no_override_keeps_the_existing_handler_message_and_keyboard():
    keyboard = InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text='Open', url='https://example.com')]])
    result = apply_notification_override(
        override={'overrides': {}, 'is_enabled_override': None},
        context={},
        default_message='Built-in event text',
        default_markup=keyboard,
    )

    assert result['message'] == 'Built-in event text'
    assert result['markup'] is keyboard
    assert result['media_type'] is None


def test_empty_button_override_intentionally_removes_the_default_keyboard():
    keyboard = InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text='Open', url='https://example.com')]])
    result = apply_notification_override(
        override={'overrides': {'buttons': []}, 'is_enabled_override': None},
        context={},
        default_message='Built-in event text',
        default_markup=keyboard,
    )

    assert result['markup'] is None


def test_callback_override_must_reuse_an_action_from_the_default_keyboard():
    keyboard = InlineKeyboardMarkup(
        inline_keyboard=[[InlineKeyboardButton(text='Open', callback_data='subscription:open:42')]]
    )
    markup = build_notification_markup(
        [[{'text': 'New label', 'action_type': 'callback', 'action_value': 'subscription:open:42'}]],
        {},
        default_markup=keyboard,
    )
    assert markup.inline_keyboard[0][0].callback_data == 'subscription:open:42'

    with pytest.raises(ValueError, match='стандартной кнопки этого уведомления'):
        build_notification_markup(
            [[{'text': 'Danger', 'action_type': 'callback', 'action_value': 'payment:charge'}]],
            {},
            default_markup=keyboard,
        )


def _user():
    return SimpleNamespace(
        id=7,
        status=UserStatus.ACTIVE.value,
        telegram_id=7007,
        email=None,
        email_verified=False,
        first_name='Ana & Co',
        username='ana',
        language='ru',
        notification_settings={},
    )


@pytest.mark.asyncio
async def test_override_patch_round_trips_and_reset_deletes_sparse_row(monkeypatch):
    aiosqlite_stub = sys.modules.get('aiosqlite')
    if aiosqlite_stub is not None and not hasattr(aiosqlite_stub, 'Connection'):
        monkeypatch.delitem(sys.modules, 'aiosqlite', raising=False)
    engine = create_async_engine('sqlite+aiosqlite:///:memory:')
    async with engine.begin() as connection:
        await connection.run_sync(SystemNotificationOverride.__table__.create)
    session_factory = async_sessionmaker(engine, expire_on_commit=False)

    async with session_factory() as db:
        saved = await save_notification_override(
            db,
            'balance_topup',
            'ru',
            {'text': 'Hello {name}', 'buttons': []},
            updated_by=None,
        )
        assert saved['overrides'] == {'text': 'Hello {name}', 'buttons': []}
        rows = await get_all_notification_overrides(db)
        assert len(rows) == 1
        assert rows[0]['language'] == 'ru'
        assert await reset_notification_override(db, 'balance_topup', 'ru') is True
        assert await get_all_notification_overrides(db) == []

    await engine.dispose()


@pytest.mark.asyncio
async def test_delivery_applies_text_override_but_keeps_builtin_flow(monkeypatch):
    import app.services.notification_delivery_service as delivery_module

    service = NotificationDeliveryService()
    service._is_allowed_by_preferences = lambda *_args: True
    service._send_telegram_notification = AsyncMock(return_value=True)
    monkeypatch.setattr(
        delivery_module,
        'get_notification_override',
        AsyncMock(return_value={'overrides': {'text': 'Здравствуйте, {name}!'}, 'is_enabled_override': None}),
    )

    result = await service.send_notification(
        user=_user(),
        notification_type=NotificationType.BALANCE_TOPUP,
        context={'amount': '100 ₽'},
        bot=SimpleNamespace(),
        telegram_message='Built-in message',
    )

    assert result is True
    kwargs = service._send_telegram_notification.await_args.kwargs
    assert kwargs['message'] == 'Здравствуйте, Ana &amp; Co!'
    assert kwargs['markup'] is None


@pytest.mark.asyncio
async def test_delivery_respects_type_disable_without_affecting_email_users(monkeypatch):
    import app.services.notification_delivery_service as delivery_module

    service = NotificationDeliveryService()
    service._is_allowed_by_preferences = lambda *_args: True
    service._send_telegram_notification = AsyncMock(return_value=True)
    monkeypatch.setattr(
        delivery_module,
        'get_notification_override',
        AsyncMock(return_value={'overrides': {}, 'is_enabled_override': False}),
    )

    telegram_result = await service.send_notification(
        user=_user(),
        notification_type=NotificationType.BALANCE_TOPUP,
        context={},
        bot=SimpleNamespace(),
        telegram_message='Default',
    )
    assert telegram_result is False
    service._send_telegram_notification.assert_not_awaited()

    email_user = _user()
    email_user.telegram_id = None
    email_user.email = 'user@example.com'
    email_user.email_verified = True
    service._send_email_notification = AsyncMock(return_value=True)
    service._send_websocket_notification = AsyncMock(return_value=False)
    email_result = await service.send_notification(
        user=email_user,
        notification_type=NotificationType.BALANCE_TOPUP,
        context={},
    )
    assert email_result is True
    service._send_email_notification.assert_awaited_once()
