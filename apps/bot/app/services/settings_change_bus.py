"""Post-commit setting invalidation across cabinet and Telegram bot processes.

Publish only the changed field names, never values or credentials. SQLAlchemy
sync-session events are fired for AsyncSession commits as well, including
multi-field settings forms that use set_value(..., commit=False).
Redis loss is nonfatal: the bot has a periodic PostgreSQL refresh fallback.
"""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable

import structlog
from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from app.utils.redis_client import create_redis

logger = structlog.get_logger(__name__)

CHANNEL = 'verdana:settings:changed:v1'
_SESSION_KEY = 'verdana_settings_to_publish'


def register_changed_setting(db: AsyncSession, key: str) -> None:
    """Remember an edited field until the enclosing DB transaction commits."""
    db.sync_session.info.setdefault(_SESSION_KEY, set()).add(key)


@event.listens_for(Session, 'after_commit')
def _notify_after_commit(session: Session) -> None:
    changes = session.info.pop(_SESSION_KEY, None)
    if not changes:
        return
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        # Synchronous CLI without a running event loop: fallback refresh catches it.
        return
    loop.create_task(publish_changes(tuple(sorted(changes))))


@event.listens_for(Session, 'after_rollback')
def _clear_after_rollback(session: Session) -> None:
    session.info.pop(_SESSION_KEY, None)


async def publish_changes(keys: tuple[str, ...]) -> None:
    """Notify subscribers without exposing any stored setting values."""
    redis = create_redis(socket_connect_timeout=3, socket_timeout=3)
    try:
        await redis.publish(CHANNEL, ','.join(keys))
    except Exception as error:
        logger.warning('Settings pubsub unavailable; periodic DB refresh will recover', error_type=type(error).__name__)
    finally:
        await redis.aclose()


async def watch_changes(refresh: Callable[[], Awaitable[None]]) -> None:
    """Subscribe until cancelled; reconnect on transient Redis outages."""
    while True:
        redis = create_redis(socket_connect_timeout=3, socket_timeout=15)
        try:
            async with redis.pubsub() as subscriber:
                await subscriber.subscribe(CHANNEL)
                while True:
                    event_message = await subscriber.get_message(ignore_subscribe_messages=True, timeout=10)
                    if event_message and event_message.get('type') == 'message':
                        try:
                            await refresh()
                        except asyncio.CancelledError:
                            raise
                        except Exception as error:
                            logger.warning(
                                'Setting refresh failed after Redis notification',
                                error_type=type(error).__name__,
                            )
        except asyncio.CancelledError:
            raise
        except Exception as error:
            logger.warning('Settings Redis subscriber reconnecting', error_type=type(error).__name__)
            await asyncio.sleep(3)
        finally:
            await redis.aclose()
