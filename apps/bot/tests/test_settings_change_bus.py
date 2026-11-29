"""Ensure Redis invalidations are emitted after commit, not on rollback."""

from __future__ import annotations

import asyncio
from unittest.mock import AsyncMock

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

import app.services.settings_change_bus as bus


@pytest.mark.asyncio
async def test_commit_emits_field_names_only(monkeypatch: pytest.MonkeyPatch) -> None:
    publish = AsyncMock()
    monkeypatch.setattr(bus, 'publish_changes', publish)
    async with AsyncSession() as session:
        bus.register_changed_setting(session, 'MINIAPP_CUSTOM_URL')
        bus.register_changed_setting(session, 'MAIN_MENU_MODE')
        assert publish.await_count == 0
        await session.commit()
        await asyncio.sleep(0)
    publish.assert_awaited_once_with(('MAIN_MENU_MODE', 'MINIAPP_CUSTOM_URL'))


@pytest.mark.asyncio
async def test_rollback_does_not_notify(monkeypatch: pytest.MonkeyPatch) -> None:
    publish = AsyncMock()
    monkeypatch.setattr(bus, 'publish_changes', publish)
    async with AsyncSession() as session:
        bus.register_changed_setting(session, 'CONNECT_BUTTON_MODE')
        await session.rollback()
        await asyncio.sleep(0)
    publish.assert_not_awaited()


@pytest.mark.asyncio
async def test_publisher_does_not_crash_when_redis_unavailable(monkeypatch: pytest.MonkeyPatch) -> None:
    client = AsyncMock()
    client.publish.side_effect = OSError('redis offline')
    monkeypatch.setattr(bus, 'create_redis', lambda **kwargs: client)
    await bus.publish_changes(('MAIN_MENU_MODE',))
    client.aclose.assert_awaited_once()
