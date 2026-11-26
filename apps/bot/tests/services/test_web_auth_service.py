import asyncio
from copy import deepcopy

import pytest

from app.services import web_auth_service


class FakeWebAuthCache:
    def __init__(self):
        self.values = {}

    async def set(self, key, value, expire=None, **kwargs):
        self.values[key] = deepcopy(value)
        return True

    async def get(self, key, **kwargs):
        return deepcopy(self.values.get(key))

    async def getdel(self, key, **kwargs):
        return self.values.pop(key, None)

    async def update_json_if_field(self, key, field, expected, updates, expire):
        value = self.values.get(key)
        if not isinstance(value, dict) or value.get(field) != expected:
            return False
        value.update(deepcopy(updates))
        self.values[key] = value
        return True


@pytest.fixture
def fake_web_auth_cache(monkeypatch):
    fake = FakeWebAuthCache()
    monkeypatch.setattr(web_auth_service, 'cache', fake)
    return fake


async def test_web_auth_token_moves_from_pending_to_linked_atomically(fake_web_auth_cache, monkeypatch):
    monkeypatch.setattr(web_auth_service.secrets, 'token_urlsafe', lambda _: 'unit-test-token-123456')
    token = await web_auth_service.create_web_auth_token()
    key = web_auth_service.cache_key(web_auth_service.WEB_AUTH_PREFIX, token)

    assert (await web_auth_service.poll_web_auth_token(token))['status'] == 'pending'
    assert await web_auth_service.link_web_auth_token(token, telegram_id=7101, user_id=81)
    linked = await web_auth_service.poll_web_auth_token(token)
    assert linked['status'] == 'linked'
    assert linked['telegram_id'] == 7101
    assert linked['user_id'] == 81
    assert key in fake_web_auth_cache.values


async def test_only_one_concurrent_bot_confirmation_can_link_a_token(fake_web_auth_cache):
    token = await web_auth_service.create_web_auth_token()
    results = await asyncio.gather(
        web_auth_service.link_web_auth_token(token, telegram_id=7101, user_id=81),
        web_auth_service.link_web_auth_token(token, telegram_id=7102, user_id=82),
    )

    assert results.count(True) == 1
    linked = await web_auth_service.poll_web_auth_token(token)
    assert linked['status'] == 'linked'


async def test_consumed_web_auth_token_cannot_be_reused(fake_web_auth_cache):
    token = await web_auth_service.create_web_auth_token()
    await web_auth_service.link_web_auth_token(token, telegram_id=7101, user_id=81)

    first = await web_auth_service.consume_web_auth_token(token)
    second = await web_auth_service.consume_web_auth_token(token)

    assert first['status'] == 'linked'
    assert second is None
