"""Keep every real Settings field discoverable in the admin API.

New fields must not silently disappear because a frontend category is missing.
The frontend tree includes a catch-all category for unrecognized categories.
"""

from __future__ import annotations

from app.config import Settings
from app.services.system_settings_service import bot_configuration_service as service


def test_all_supported_settings_fields_are_registered() -> None:
    service.initialize_definitions()
    expected = set(Settings.model_fields) - service.EXCLUDED_KEYS
    assert set(service._definitions) == expected
    assert 'MINIAPP_CUSTOM_URL' in service._definitions
    assert 'MAIN_MENU_MODE' in service._definitions
    assert 'CONNECT_BUTTON_MODE' in service._definitions
    assert 'MENU_BUTTON_WEBAPP_ENABLED' in service._definitions


def test_sensitive_bootstrap_settings_are_not_editable() -> None:
    service.initialize_definitions()
    for key in service.EXCLUDED_KEYS:
        assert key not in service._definitions
    for key in service.ENV_ONLY_KEYS & set(service._definitions):
        assert service.is_read_only(key)
