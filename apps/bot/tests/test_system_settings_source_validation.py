"""Regression tests for DB-led settings and WebApp button dependencies."""

from __future__ import annotations

import pytest

from app.config import settings
from app.services.system_settings_service import bot_configuration_service as service


@pytest.mark.parametrize(
    ('url', 'valid'),
    [
        ('https://la.verdana.space', True),
        ('https://example.com/miniapp?start=1', True),
        ('', False),
        ('   ', False),
        ('http://example.com', False),
        ('https://', False),
        ('https://example.com:bad', False),
        ('https://user:password@example.com', False),
        ('https://example.com/path with space', False),
    ],
)
def test_custom_miniapp_url_requires_valid_https(url: str, valid: bool) -> None:
    assert service._valid_miniapp_url(url) is valid


def test_switch_to_custom_requires_https_url(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, 'MINIAPP_CUSTOM_URL', '')
    with pytest.raises(ValueError, match='MINIAPP_CUSTOM_URL'):
        service._validate_connect_button_dependency('CONNECT_BUTTON_MODE', 'miniapp_custom')

    monkeypatch.setattr(settings, 'MINIAPP_CUSTOM_URL', 'https://la.verdana.space')
    service._validate_connect_button_dependency('CONNECT_BUTTON_MODE', 'miniapp_custom')


def test_cannot_clear_custom_url_while_mode_active(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, 'CONNECT_BUTTON_MODE', 'miniapp_custom')
    with pytest.raises(ValueError, match='MINIAPP_CUSTOM_URL'):
        service._validate_connect_button_dependency('MINIAPP_CUSTOM_URL', '')

    service._validate_connect_button_dependency('MINIAPP_CUSTOM_URL', 'https://la.verdana.space')


def test_normal_mode_does_not_require_miniapp_url(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, 'CONNECT_BUTTON_MODE', 'miniapp_subscription')
    monkeypatch.setattr(settings, 'MAIN_MENU_MODE', 'default')
    monkeypatch.setattr(settings, 'MENU_BUTTON_WEBAPP_ENABLED', False)
    monkeypatch.setattr(settings, 'MINIAPP_CUSTOM_URL', '')
    service._validate_connect_button_dependency('CONNECT_BUTTON_MODE', 'miniapp_subscription')
    service._validate_connect_button_dependency('MINIAPP_CUSTOM_URL', '')


def test_source_reports_actual_configuration_authority(monkeypatch: pytest.MonkeyPatch) -> None:
    service.initialize_definitions()
    monkeypatch.setattr(service, '_overrides_raw', {})
    monkeypatch.setattr(service, '_env_override_keys', set())
    assert service.get_setting_source('CONNECT_BUTTON_MODE') == 'default'

    monkeypatch.setattr(service, '_env_override_keys', {'CONNECT_BUTTON_MODE'})
    assert service.get_setting_source('CONNECT_BUTTON_MODE') == 'environment'

    monkeypatch.setattr(service, '_overrides_raw', {'CONNECT_BUTTON_MODE': 'miniapp_custom'})
    assert service.get_setting_source('CONNECT_BUTTON_MODE') == 'database'

def test_cabinet_mode_requires_custom_https_url(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, 'CONNECT_BUTTON_MODE', 'miniapp_subscription')
    monkeypatch.setattr(settings, 'MINIAPP_CUSTOM_URL', '')
    with pytest.raises(ValueError, match='MINIAPP_CUSTOM_URL'):
        service._validate_connect_button_dependency('MAIN_MENU_MODE', 'cabinet')


def test_webapp_menu_requires_usable_url(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, 'CONNECT_BUTTON_MODE', 'miniapp_subscription')
    monkeypatch.setattr(settings, 'MAIN_MENU_MODE', 'default')
    monkeypatch.setattr(settings, 'MINIAPP_CUSTOM_URL', '')
    monkeypatch.setattr(settings, 'MENU_BUTTON_WEBAPP_URL', '')
    with pytest.raises(ValueError, match='MENU_BUTTON_WEBAPP_URL'):
        service._validate_connect_button_dependency('MENU_BUTTON_WEBAPP_ENABLED', True)

    service._validate_connect_button_dependency(
        'MENU_BUTTON_WEBAPP_URL', 'https://la.verdana.space'
    )

def test_invalid_legacy_mode_can_be_corrected_without_url(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, 'CONNECT_BUTTON_MODE', 'miniapp_custom')
    monkeypatch.setattr(settings, 'MAIN_MENU_MODE', 'default')
    monkeypatch.setattr(settings, 'MENU_BUTTON_WEBAPP_ENABLED', False)
    monkeypatch.setattr(settings, 'MINIAPP_CUSTOM_URL', '')
    # The current database state may already be invalid; disabling the broken
    # mode must remain possible without first configuring an unused URL.
    service._validate_connect_button_dependency('CONNECT_BUTTON_MODE', 'miniapp_subscription')
    service._validate_connect_button_dependency('MAIN_MENU_MODE', 'default')
    service._validate_connect_button_dependency('MENU_BUTTON_WEBAPP_ENABLED', False)


def test_payment_integration_cannot_be_enabled_without_credentials(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, 'YOOKASSA_SHOP_ID', None)
    monkeypatch.setattr(settings, 'YOOKASSA_SECRET_KEY', None)
    with pytest.raises(ValueError, match='YOOKASSA_SHOP_ID'):
        service._validate_enabled_integration('YOOKASSA_ENABLED', True)

    # Disabling an invalid integration must always remain possible.
    service._validate_enabled_integration('YOOKASSA_ENABLED', False)

    monkeypatch.setattr(settings, 'YOOKASSA_SHOP_ID', '123456')
    monkeypatch.setattr(settings, 'YOOKASSA_SECRET_KEY', 'configured')
    service._validate_enabled_integration('YOOKASSA_ENABLED', True)


def test_other_integrations_are_not_blocked_by_unrelated_credentials() -> None:
    service._validate_enabled_integration('MAIN_MENU_MODE', 'cabinet')
