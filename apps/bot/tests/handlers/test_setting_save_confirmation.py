"""Значения настроек из админки имеют приоритет над .env fallback."""

from __future__ import annotations

from app.handlers.admin.bot_configuration import _build_save_confirmation
from app.services.system_settings_service import bot_configuration_service


def test_environment_value_setting_reports_success_when_db_takes_precedence(monkeypatch):
    monkeypatch.setattr(bot_configuration_service, '_env_override_keys', {'REFERRAL_COMMISSION_PERCENT'})

    assert _build_save_confirmation('REFERRAL_COMMISSION_PERCENT') == '✅ Настройка обновлена'


def test_regular_setting_reports_ok(monkeypatch):
    monkeypatch.setattr(bot_configuration_service, '_env_override_keys', set())

    assert _build_save_confirmation('SUPPORT_USERNAME') == '✅ Настройка обновлена'
