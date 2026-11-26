"""Техработы не должны включаться сами после перезапуска.

Значение MAINTENANCE_MODE, сохранённое в system_settings, теперь имеет приоритет
над .env и восстанавливается при старте. Статус техработ кэшируется на час, чтобы
перезапуск во время аварии не снимал автоматически включённый режим, но ручной
режим восстанавливается только из сохранённой настройки.
"""

from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from app.config import settings
from app.services.maintenance_service import MaintenanceService


@pytest.fixture
def service() -> MaintenanceService:
    return MaintenanceService()


class TestCacheDoesNotResurrectManualMode:
    async def test_manual_mode_is_not_restored_when_setting_says_off(self, service, monkeypatch):
        monkeypatch.setattr(settings, 'MAINTENANCE_MODE', False, raising=False)
        monkeypatch.setattr(
            'app.services.maintenance_service.cache',
            SimpleNamespace(get=AsyncMock(return_value={'is_active': True, 'auto_enabled': False})),
        )

        await service._load_status_from_cache()

        assert service.is_maintenance_active() is False

    async def test_auto_mode_survives_restart(self, service, monkeypatch):
        """Перезапуск во время аварии не должен снимать авто-режим."""
        monkeypatch.setattr(settings, 'MAINTENANCE_MODE', False, raising=False)
        monkeypatch.setattr(
            'app.services.maintenance_service.cache',
            SimpleNamespace(get=AsyncMock(return_value={'is_active': True, 'auto_enabled': True})),
        )

        await service._load_status_from_cache()

        assert service.is_maintenance_active() is True

    async def test_manual_mode_is_restored_when_setting_agrees(self, service, monkeypatch):
        monkeypatch.setattr(settings, 'MAINTENANCE_MODE', True, raising=False)
        monkeypatch.setattr(
            'app.services.maintenance_service.cache',
            SimpleNamespace(get=AsyncMock(return_value={'is_active': True, 'auto_enabled': False})),
        )

        await service._load_status_from_cache()

        assert service.is_maintenance_active() is True


class TestEnvironmentFallback:
    def test_env_example_does_not_set_maintenance_defaults(self):
        """Admin values remain the source of truth after a setting has been saved."""
        from pathlib import Path

        root = Path(__file__).resolve().parents[2]
        lines = (root / '.env.example').read_text(encoding='utf-8').splitlines()

        pinned = [line for line in lines if line.strip().startswith('MAINTENANCE_')]

        assert pinned == [], f'These settings should use their application defaults: {pinned}'

    def test_editable_maintenance_keys_are_declared(self):
        """Страховка от обратного: ключи действительно редактируются из админки."""
        from app.services.system_settings_service import BotConfigurationService

        overrides = BotConfigurationService.CATEGORY_KEY_OVERRIDES
        hints = BotConfigurationService.SETTING_HINTS

        for key in ('MAINTENANCE_MODE', 'MAINTENANCE_AUTO_ENABLE', 'MAINTENANCE_MESSAGE'):
            assert key in overrides or key in hints, key


class TestReferralKeysAreEditable:
    """Referral settings remain editable when .env supplies their fallback values."""

    def test_env_example_does_not_pin_referral_keys(self):
        from pathlib import Path

        root = Path(__file__).resolve().parents[2]
        lines = (root / '.env.example').read_text(encoding='utf-8').splitlines()

        pinned = [line for line in lines if line.strip().startswith('REFERRAL_')]

        assert pinned == [], f'Эти ключи перестанут редактироваться из админки: {pinned}'

    def test_settings_screen_keeps_environment_values_editable(self):
        from app.handlers.admin import referrals

        hint = referrals._settings_hint()
        assert 'кабинете' in hint
        assert '.env' not in hint
