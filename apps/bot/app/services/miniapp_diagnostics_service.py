"""Read-only public Mini App checks, with DNS-pinned outbound requests.

Never request arbitrary URLs from the browser: only the saved Mini App URL is
eligible. DNS is resolved once, rejected unless *every* answer is globally
routable, then pinned in the aiohttp connector to prevent DNS-rebinding SSRF.
Redirects and proxies are disabled; only HTTPS on port 443 is permitted.
"""

from __future__ import annotations

import asyncio
import ipaddress
import socket
from urllib.parse import urlsplit

import aiohttp

from app.config import settings


class _PinnedResolver(aiohttp.abc.AbstractResolver):
    def __init__(self, host: str, addresses: list[tuple[int, str]]) -> None:
        self.host = host.casefold().rstrip('.')
        self.addresses = addresses

    async def resolve(self, host: str, port: int = 0, family: socket.AddressFamily = socket.AF_INET) -> list[dict]:
        if host.casefold().rstrip('.') != self.host or port != 443:
            raise OSError('Unexpected DNS target blocked')
        return [
            {'hostname': host, 'host': ip, 'port': port, 'family': family, 'proto': 0, 'flags': 0}
            for family, ip in self.addresses
        ]

    async def close(self) -> None:
        pass


async def _public_dns_addresses(hostname: str) -> list[tuple[int, str]]:
    answers = await asyncio.wait_for(
        asyncio.get_running_loop().getaddrinfo(hostname, 443, type=socket.SOCK_STREAM),
        timeout=4,
    )
    addresses = []
    for family, _, _, _, sockaddr in answers:
        ip_text = sockaddr[0]
        address = ipaddress.ip_address(ip_text)
        if not address.is_global:
            raise ValueError('DNS returned a non-public IP address; check was blocked')
        item = family, str(address)
        if item not in addresses:
            addresses.append(item)
    if not addresses:
        raise ValueError('No public DNS records found')
    return addresses


async def check_miniapp_url(url: str) -> dict:
    """Check HTML, API health and auth route without submitting credentials."""
    result = {
        'status': 'error',
        'url_configured': bool(url),
        'checks': [],
        'note': 'This does not perform an authenticated Telegram login.',
    }
    if not url:
        result['checks'].append({'name': 'config', 'ok': False, 'detail': 'MINIAPP_CUSTOM_URL is empty'})
        return result

    try:
        parsed = urlsplit(url.strip())
        if (
            parsed.scheme != 'https'
            or not parsed.hostname
            or parsed.username is not None
            or parsed.password is not None
            or parsed.port not in (None, 443)
            or any(character.isspace() for character in url)
        ):
            raise ValueError('Only HTTPS URLs on port 443 without credentials are allowed')
        host = parsed.hostname.rstrip('.')
        if not host or '.' not in host:
            raise ValueError('A publicly resolvable domain is required')
        addresses = await _public_dns_addresses(host)
    except (ValueError, OSError, UnicodeError, asyncio.TimeoutError) as error:
        result['checks'].append({'name': 'url_dns', 'ok': False, 'detail': str(error)[:160]})
        return result

    result['checks'].append({'name': 'url_dns', 'ok': True, 'detail': 'Public DNS verified'})
    origin = f'https://{parsed.netloc}'
    targets = [
        ('page', url.strip(), {200}),
        ('api_health', origin + '/api/health', {200}),
        ('auth_route', origin + '/api/cabinet/auth/me', {401, 403}),
    ]
    connector = aiohttp.TCPConnector(
        resolver=_PinnedResolver(host, addresses),
        use_dns_cache=False,
        ssl=True,
        limit=1,
        force_close=True,
    )
    timeout = aiohttp.ClientTimeout(total=6, connect=4)
    try:
        async with aiohttp.ClientSession(connector=connector, timeout=timeout, trust_env=False) as session:
            for name, target, expected in targets:
                try:
                    async with session.get(target, allow_redirects=False, max_line_size=8190) as response:
                        code = response.status
                        ok = code in expected
                        detail = f'HTTP {code}'
                        if code in {301, 302, 303, 307, 308}:
                            detail += ' (redirect; not followed)'
                        elif name == 'page' and ok and 'html' not in response.headers.get('Content-Type', '').lower():
                            ok = False
                            detail += ' (not HTML)'
                        result['checks'].append({'name': name, 'ok': ok, 'detail': detail})
                except (aiohttp.ClientError, asyncio.TimeoutError, OSError) as error:
                    # aiohttp exception texts can include URL query secrets.
                    result['checks'].append({
                        'name': name,
                        'ok': False,
                        'detail': type(error).__name__,
                    })
    except (aiohttp.ClientError, OSError, asyncio.TimeoutError) as error:
        result['checks'].append({'name': 'network', 'ok': False, 'detail': type(error).__name__})

    if all(check['ok'] for check in result['checks']):
        result['status'] = 'ok'
    elif any(check['ok'] for check in result['checks'][1:]):
        result['status'] = 'warning'
    return result


async def current_miniapp_diagnostics() -> dict:
    return await check_miniapp_url(settings.MINIAPP_CUSTOM_URL)
