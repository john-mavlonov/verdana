import pytest
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup
from fastapi import HTTPException

from app.cabinet.routes.admin_system_notifications import (
    NotificationButton,
    NotificationOverrideUpdate,
    _validate_html_message,
    _validate_media_reference,
    _validated_patch,
)
from app.services.notification_types import NotificationType
from app.services.system_notification_catalog import (
    get_notification_default_buttons,
    get_notification_default_templates,
    get_notification_enable_settings,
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
