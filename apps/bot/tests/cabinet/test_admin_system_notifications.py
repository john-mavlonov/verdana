from unittest.mock import AsyncMock, patch

import pytest
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup
from fastapi import HTTPException

from app.cabinet.routes.admin_system_notifications import (
    NotificationButton,
    NotificationOverrideUpdate,
    PreviewRequest,
    TestRequest,
    _validate_html_message,
    _validate_media_reference,
    _validated_patch,
    list_system_notifications,
    preview_system_notification,
    send_test_system_notification,
)
from app.services.notification_types import NotificationType
from app.services.system_notification_catalog import (
    get_notification_default_buttons,
    get_notification_default_templates,
    get_notification_enable_settings,
    get_notification_metadata,
    get_system_notification_registry,
)
from app.services.system_notification_overrides import build_notification_markup


def test_registry_includes_only_real_notification_types():
    items = get_system_notification_registry()
    assert {item['notification_type'] for item in items} == {item.value for item in NotificationType}
    assert all('default_text_available' in item for item in items)
    assert (
        next(item for item in items if item['notification_type'] == 'broadcast')['default_text_source']
        == 'existing-handler'
    )


@pytest.mark.asyncio
async def test_registry_database_failure_is_logged_and_reraised():
    error = RuntimeError('database unavailable')

    with (
        patch('app.cabinet.routes.admin_system_notifications.get_system_notification_registry', return_value=[]),
        patch(
            'app.cabinet.routes.admin_system_notifications.get_all_notification_overrides',
            new_callable=AsyncMock,
            side_effect=error,
        ),
        patch('app.cabinet.routes.admin_system_notifications.logger.error') as log_error,
    ):
        with pytest.raises(RuntimeError, match='database unavailable'):
            await list_system_notifications(_admin=None, db=object())

    log_error.assert_called_once()
    assert log_error.call_args.args[0] == 'Не удалось загрузить реестр системных уведомлений'
    assert log_error.call_args.kwargs['endpoint'] == 'GET /cabinet/admin/system-notifications'
    assert log_error.call_args.kwargs['exc_info'] is True


def test_existing_localized_messages_and_buttons_are_exposed_by_language():
    templates = get_notification_default_templates('webhook_sub_expiring', 'en')
    assert [template['key'] for template in templates] == [
        'WEBHOOK_SUB_EXPIRES_72H',
        'WEBHOOK_SUB_EXPIRES_48H',
        'WEBHOOK_SUB_EXPIRES_24H',
    ]
    assert '{tariff_label}' in templates[0]['text']
    assert templates[0]['variables'] == ['tariff_label']

    buttons = get_notification_default_buttons('webhook_sub_expiring', 'en')
    assert buttons[-1][0]['action_value'] == 'webhook:close'
    assert buttons[-1][0]['text'] == '✖️ Close'


def test_real_automatic_notification_defaults_are_available_in_all_languages():
    notification_types = (
        'traffic_reset',
        'ban_notification',
        'unban_notification',
        'warning_notification',
        'referral_bonus',
        'referral_registered',
        'referral_welcome',
        'partner_application_approved',
        'partner_application_rejected',
        'withdrawal_approved',
        'withdrawal_rejected',
        'ticket_reply',
    )
    registry = {item['notification_type']: item for item in get_system_notification_registry()}

    for notification_type in notification_types:
        assert registry[notification_type]['default_text_available'] is True
        for language in ('ru', 'en', 'zh', 'ua', 'fa'):
            templates = get_notification_default_templates(notification_type, language)
            assert templates
            assert all(template['text'].strip() for template in templates)


def test_default_templates_use_variables_the_handlers_actually_supply():
    assert 'reset_gb' in get_notification_default_templates('traffic_reset', 'ru')[0]['variables']
    assert 'v0' not in get_notification_default_templates('traffic_reset', 'ru')[0]['variables']
    assert get_notification_default_templates('referral_bonus', 'ru')[0]['variables'] == ['formatted_reward']
    assert 'referral_name' in get_notification_default_templates('referral_registered', 'ru')[0]['variables']
    assert 'referrer_name' in get_notification_default_templates('referral_welcome', 'ru')[0]['variables']
    assert 'commission_percent' in get_notification_default_templates(
        'partner_application_approved', 'ru'
    )[0]['variables']
    assert 'formatted_amount' in get_notification_default_templates('withdrawal_approved', 'ru')[0]['variables']
    assert 'ticket_id' in get_notification_metadata('ticket_reply')['sample_context']


def test_default_keyboard_profiles_include_ban_and_ticket_actions():
    ban_buttons = get_notification_default_buttons('ban_notification', 'ru')
    assert ban_buttons[0][0]['action_value'] == 'ban_notify:delete'

    ticket_buttons = get_notification_default_buttons('ticket_reply', 'ru')
    assert ticket_buttons[0][0]['action_value'] == 'view_ticket_{ticket_id}'
    assert ticket_buttons[1][0]['action_value'] == 'close_ticket_notification_{ticket_id}'


def test_notification_toggles_reuse_existing_system_settings():
    assert get_notification_enable_settings('winback_expired_1d') == ('NOTIFICATION_EXPIRED_1D_ENABLED',)
    assert get_notification_enable_settings('webhook_sub_disabled') == ('WEBHOOK_NOTIFY_SUB_STATUS',)
    assert get_notification_enable_settings('balance_topup') == ()


def test_html_validator_accepts_telegram_custom_emoji_and_known_variables():
    _validate_html_message(
        '<b>Hello {name}</b> <tg-emoji emoji-id="5368324170671202286">⭐</tg-emoji>',
        {'name'},
    )


@pytest.mark.parametrize(
    'message',
    [
        '<script>alert(1)</script>',
        '<b>not closed',
        '<a href="javascript:alert(1)">unsafe</a>',
        'Unknown {secret_value}',
    ],
)
def test_html_validator_rejects_unsupported_markup_and_variables(message):
    with pytest.raises(HTTPException):
        _validate_html_message(message, {'name'})


def test_html_validator_enforces_telegram_caption_limit():
    with pytest.raises(HTTPException, match='1024'):
        _validate_html_message('x' * 1025, set(), media=True)


def test_text_update_uses_caption_limit_when_media_is_already_saved():
    with pytest.raises(HTTPException, match='1024'):
        _validated_patch(
            'balance_topup',
            'ru',
            NotificationOverrideUpdate(text='x' * 1025),
            {'media_type': 'photo', 'media_file_id': 'file-id'},
        )


def test_preview_and_test_require_a_file_for_media_overrides():
    with pytest.raises(HTTPException, match='Загрузите фото или видео'):
        _validate_media_reference({'media_type': 'photo', 'media_file_id': None})


def test_dynamic_callback_is_interpolated_then_checked_against_real_keyboard():
    default_markup = InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text='Renew', callback_data='se:42')]])
    buttons = [[{'text': 'Open renewal', 'action_type': 'callback', 'action_value': 'se:{subscription_id}'}]]

    result = build_notification_markup(buttons, {'subscription_id': 42}, default_markup=default_markup)

    assert result.inline_keyboard[0][0].callback_data == 'se:42'
    with pytest.raises(ValueError, match='Callback должен совпадать'):
        build_notification_markup(buttons, {'subscription_id': 43}, default_markup=default_markup)


def test_button_variables_must_be_available_for_the_notification():
    with pytest.raises(HTTPException, match='Неизвестные переменные в кнопке'):
        _validated_patch(
            'balance_topup',
            'ru',
            NotificationOverrideUpdate(
                buttons=[
                    [
                        NotificationButton(
                            text='Open {name}',
                            action_type='url',
                            action_value='https://example.com/{secret_token}',
                        )
                    ]
                ]
            ),
            {},
        )


@pytest.mark.asyncio
async def test_preview_returns_real_localized_message_and_keyboard():
    with patch(
        'app.cabinet.routes.admin_system_notifications.get_all_notification_overrides',
        new_callable=AsyncMock,
        return_value=[],
    ):
        result = await preview_system_notification(
            'webhook_sub_expiring',
            PreviewRequest(language='en'),
            _admin=None,
            db=object(),
        )

    assert result['inherited'] is True
    assert '3 days' in result['text']
    assert result['buttons']
    assert result['buttons'][-1][0]['action_value'] == 'webhook:close'


class _FakeBot:
    def __init__(self):
        self.send_message = AsyncMock()

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return None


@pytest.mark.asyncio
async def test_test_delivery_targets_only_admin_and_suppresses_callback_buttons():
    bot = _FakeBot()
    admin = type('Admin', (), {'id': 1, 'telegram_id': 4242})()
    data = TestRequest(
        language='en',
        text='Hello {name}',
        buttons=[
            [NotificationButton(text='Open', action_type='url', action_value='https://example.com')],
            [NotificationButton(text='Delete', action_type='callback', action_value='ban_notify:delete')],
        ],
    )
    with (
        patch(
            'app.cabinet.routes.admin_system_notifications.get_all_notification_overrides',
            new_callable=AsyncMock,
            return_value=[],
        ),
        patch(
            'app.cabinet.routes.admin_system_notifications.get_notification_default_templates',
            return_value=[],
        ),
        patch(
            'app.cabinet.routes.admin_system_notifications.get_notification_default_buttons',
            return_value=[],
        ),
        patch('app.cabinet.routes.admin_system_notifications._sample_context', return_value={'name': 'Admin'}),
        patch('app.cabinet.routes.admin_system_notifications.create_bot', return_value=bot),
    ):
        result = await send_test_system_notification(
            'balance_topup',
            data,
            admin=admin,
            db=object(),
        )

    bot.send_message.assert_awaited_once()
    sent = bot.send_message.await_args.kwargs
    assert sent['chat_id'] == admin.telegram_id
    assert sent['text'] == 'Hello Admin'
    assert len(sent['reply_markup'].inline_keyboard) == 1
    assert len(sent['reply_markup'].inline_keyboard[0]) == 1
    assert sent['reply_markup'].inline_keyboard[0][0].url == 'https://example.com'
    assert result == {'status': 'sent', 'sent_to': '4242', 'callbacks_suppressed': True}
