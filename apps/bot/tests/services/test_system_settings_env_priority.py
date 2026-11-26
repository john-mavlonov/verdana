import sys
from pathlib import Path
from types import SimpleNamespace

import pytest


ROOT_DIR = Path(__file__).resolve().parents[2]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.config import settings
from app.services.system_settings_service import (
    ReadOnlySettingError,
    bot_configuration_service,
)


class _StubSession:
    def __init__(self) -> None:
        self.commits = 0

    async def commit(self) -> None:
        self.commits += 1


async def test_admin_value_overrides_environment_value(monkeypatch):
    bot_configuration_service.initialize_definitions()
    env_value = 'env_support'
    monkeypatch.setattr(settings, 'SUPPORT_USERNAME', env_value)
    original_values = dict(bot_configuration_service._original_values)
    original_values['SUPPORT_USERNAME'] = env_value
    monkeypatch.setattr(bot_configuration_service, '_original_values', original_values)
    monkeypatch.setattr(bot_configuration_service, '_env_override_keys', {'SUPPORT_USERNAME'})
    monkeypatch.setattr(bot_configuration_service, '_overrides_raw', {})

    async def fake_upsert(db, key, value, description=None):
        return None

    monkeypatch.setattr('app.services.system_settings_service.upsert_system_setting', fake_upsert)
    db = _StubSession()
    await bot_configuration_service.set_value(db, 'SUPPORT_USERNAME', 'db_support')

    assert settings.SUPPORT_USERNAME == 'db_support'
    assert bot_configuration_service.has_override('SUPPORT_USERNAME')
    assert not bot_configuration_service.is_env_locked('SUPPORT_USERNAME')
    assert db.commits == 1


async def test_reset_returns_to_environment_value(monkeypatch):
    bot_configuration_service.initialize_definitions()
    env_value = 'env_support'
    monkeypatch.setattr(settings, 'SUPPORT_USERNAME', 'db_support')
    original_values = dict(bot_configuration_service._original_values)
    original_values['SUPPORT_USERNAME'] = env_value
    monkeypatch.setattr(bot_configuration_service, '_original_values', original_values)
    monkeypatch.setattr(bot_configuration_service, '_env_override_keys', {'SUPPORT_USERNAME'})
    monkeypatch.setattr(bot_configuration_service, '_overrides_raw', {'SUPPORT_USERNAME': 'db_support'})

    async def fake_delete(db, key):
        return None

    monkeypatch.setattr('app.services.system_settings_service.delete_system_setting', fake_delete)
    await bot_configuration_service.reset_value(_StubSession(), 'SUPPORT_USERNAME')

    assert env_value == settings.SUPPORT_USERNAME
    assert not bot_configuration_service.has_override('SUPPORT_USERNAME')


async def test_initialize_applies_database_value_even_when_environment_sets_key(monkeypatch):
    bot_configuration_service.initialize_definitions()
    env_value = 'env_support'
    monkeypatch.setattr(settings, 'SUPPORT_USERNAME', env_value)
    original_values = dict(bot_configuration_service._original_values)
    original_values['SUPPORT_USERNAME'] = env_value
    monkeypatch.setattr(bot_configuration_service, '_original_values', original_values)
    monkeypatch.setattr(bot_configuration_service, '_env_override_keys', {'SUPPORT_USERNAME'})
    monkeypatch.setattr(bot_configuration_service, '_overrides_raw', {})

    class DummyResult:
        def scalars(self):
            return self

        def all(self):
            return [SimpleNamespace(key='SUPPORT_USERNAME', value='db_support')]

    class DummySession:
        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def execute(self, query):
            return DummyResult()

    monkeypatch.setattr('app.services.system_settings_service.AsyncSessionLocal', DummySession)
    await bot_configuration_service.initialize(sync_web_api_token=False)

    assert settings.SUPPORT_USERNAME == 'db_support'
    assert bot_configuration_service.has_override('SUPPORT_USERNAME')


async def test_initialize_seeds_editable_environment_settings_into_database(monkeypatch):
    bot_configuration_service.initialize_definitions()
    env_value = 'env_support'
    monkeypatch.setattr(settings, 'SUPPORT_USERNAME', env_value)
    original_values = dict(bot_configuration_service._original_values)
    original_values['SUPPORT_USERNAME'] = env_value
    monkeypatch.setattr(bot_configuration_service, '_original_values', original_values)
    monkeypatch.setattr(
        bot_configuration_service,
        '_env_override_keys',
        {'SUPPORT_USERNAME', 'DATABASE_URL', 'BOT_TOKEN'},
    )
    monkeypatch.setattr(bot_configuration_service, '_overrides_raw', {})

    class DummyResult:
        def scalars(self):
            return self

        def all(self):
            return []

    class DummySession:
        def __init__(self):
            self.added = []
            self.commits = 0

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def execute(self, query):
            return DummyResult()

        def add_all(self, rows):
            self.added.extend(rows)

        async def commit(self):
            self.commits += 1

        async def rollback(self):
            return None

    session = DummySession()
    monkeypatch.setattr('app.services.system_settings_service.AsyncSessionLocal', lambda: session)
    await bot_configuration_service.initialize(sync_web_api_token=False)

    assert [(row.key, row.value) for row in session.added] == [('SUPPORT_USERNAME', env_value)]
    assert session.commits == 1
    assert bot_configuration_service.has_override('SUPPORT_USERNAME')
    assert env_value == settings.SUPPORT_USERNAME


async def test_database_bootstrap_settings_remain_environment_only(monkeypatch):
    monkeypatch.setattr(bot_configuration_service, '_env_override_keys', {'DATABASE_URL'})
    assert bot_configuration_service.is_read_only('DATABASE_URL')
    assert bot_configuration_service.is_env_locked('DATABASE_URL')

    with pytest.raises(ReadOnlySettingError):
        await bot_configuration_service.set_value(_StubSession(), 'DATABASE_URL', 'postgresql://new-db')
