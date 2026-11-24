from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException
from starlette.requests import Request

from app.cabinet.routes import auth as auth_routes
from app.cabinet.schemas.auth import DeepLinkPollRequest


def make_request() -> Request:
    return Request(
        {
            'type': 'http',
            'asgi': {'version': '3.0'},
            'http_version': '1.1',
            'method': 'POST',
            'scheme': 'http',
            'path': '/cabinet/auth/deeplink/poll',
            'raw_path': b'/cabinet/auth/deeplink/poll',
            'query_string': b'',
            'headers': [],
            'client': ('127.0.0.1', 54321),
            'server': ('testserver', 80),
        }
    )


async def test_pending_poll_returns_202_without_consuming_token(monkeypatch):
    async def no_rate_limit(*args, **kwargs):
        return False

    monkeypatch.setattr(auth_routes.RateLimitCache, 'is_ip_rate_limited', staticmethod(no_rate_limit))
    monkeypatch.setattr(auth_routes, 'poll_web_auth_token', AsyncMock(return_value={'status': 'pending'}))
    consume = AsyncMock()
    monkeypatch.setattr(auth_routes, 'consume_web_auth_token', consume)

    with pytest.raises(HTTPException) as raised:
        await auth_routes.poll_deep_link_token(
            DeepLinkPollRequest(token='unit-test-token-123456'),
            make_request(),
            db=None,
        )

    assert raised.value.status_code == 202
    consume.assert_not_awaited()
