"""Mini App diagnostics must reject private targets without sending HTTP requests."""

from __future__ import annotations

import pytest

from app.services.miniapp_diagnostics_service import check_miniapp_url


@pytest.mark.asyncio
@pytest.mark.parametrize(
    'url',
    [
        '',
        'http://example.com',
        'https://',
        'https://localhost/',
        'https://user:password@example.com/',
        'https://example.com:8443/',
        'https://example.com/path with space',
    ],
)
async def test_invalid_or_non_https_destinations_are_rejected(url: str) -> None:
    result = await check_miniapp_url(url)
    assert result['status'] == 'error'
    assert all(not check['ok'] for check in result['checks'])


@pytest.mark.asyncio
async def test_private_ip_never_reaches_http_client() -> None:
    for url in ('https://127.0.0.1/', 'https://192.168.1.1/', 'https://169.254.169.254/'):
        result = await check_miniapp_url(url)
        assert result['status'] == 'error'
        assert result['checks'][0]['name'] == 'url_dns'
        assert not result['checks'][0]['ok']
