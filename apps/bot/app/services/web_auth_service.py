"""Web auth deep-link token service.

Allows cabinet frontend to authenticate users via Telegram bot deep link
when oauth.telegram.org is blocked/unreachable.

Flow:
1. Frontend requests token: POST /cabinet/auth/deeplink/request
2. User clicks t.me/bot?start=webauth_TOKEN
3. Bot receives /start, links token to Telegram user
4. Frontend polls: POST /cabinet/auth/deeplink/poll -> gets JWT tokens
"""

import secrets
from datetime import UTC, datetime
from typing import Any

import structlog

from app.utils.cache import cache, cache_key


logger = structlog.get_logger(__name__)

WEB_AUTH_TOKEN_TTL = 300  # 5 minutes
WEB_AUTH_LINKED_TTL = 120  # seconds — poll window after token is linked
WEB_AUTH_TOKEN_MIN_LENGTH = 16
WEB_AUTH_PREFIX = 'web_auth'


async def create_web_auth_token() -> str:
    """Generate a web auth token and store it in Redis (pending state).

    Returns the raw token string (URL-safe, 24 bytes of entropy).
    """
    token = secrets.token_urlsafe(24)
    key = cache_key(WEB_AUTH_PREFIX, token)
    value: dict[str, Any] = {
        'status': 'pending',
        'created_at': datetime.now(UTC).isoformat(),
    }
    stored = await cache.set(key, value, expire=WEB_AUTH_TOKEN_TTL, log_key=False)
    if not stored:
        logger.error('Failed to store web auth token in Redis')
        raise RuntimeError('Failed to create web auth token')

    logger.debug('Web auth token created')
    return token


async def link_web_auth_token(token: str, telegram_id: int, user_id: int) -> bool:
    """Link a web auth token to a Telegram user (called by bot on /start).

    The Redis compare-and-update is atomic, so polling can observe either the
    pending or linked state but never a temporary missing key.
    """
    key = cache_key(WEB_AUTH_PREFIX, token)
    linked = await cache.update_json_if_field(
        key,
        'status',
        'pending',
        {
            'status': 'linked',
            'telegram_id': telegram_id,
            'user_id': user_id,
            'linked_at': datetime.now(UTC).isoformat(),
        },
        expire=WEB_AUTH_LINKED_TTL,
    )

    if not linked:
        logger.warning('Web auth token not found, expired, or already linked')
        return False

    logger.info('Web auth token linked', telegram_id=telegram_id)
    return True


async def poll_web_auth_token(token: str) -> dict[str, Any] | None:
    """Poll for web auth token status (non-destructive).

    Returns:
        - None if token doesn't exist or is expired
        - dict with status='pending' if not yet linked
        - dict with status='linked' and user_id/telegram_id if linked
    """
    key = cache_key(WEB_AUTH_PREFIX, token)
    data: Any = await cache.get(key, log_key=False)

    if not data or not isinstance(data, dict):
        return None

    return data


async def consume_web_auth_token(token: str) -> dict[str, Any] | None:
    """Atomically get and delete a web auth token.

    Used after successful poll to prevent token reuse.
    Returns the token data or None.
    """
    key = cache_key(WEB_AUTH_PREFIX, token)
    data = await cache.getdel(key, log_key=False)
    if not data or not isinstance(data, dict):
        return None
    return data
