"""Sparse, cached overrides for existing Telegram notification handlers."""

from __future__ import annotations

import asyncio
import copy
import html
import re
import time
from datetime import UTC, datetime
from typing import Any
from urllib.parse import quote, urlsplit

import structlog
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, WebAppInfo
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database.database import AsyncSessionLocal
from app.database.models import SystemNotificationOverride


logger = structlog.get_logger(__name__)

_CACHE_TTL_SECONDS = 8.0
_CACHE: dict[tuple[str, str], dict[str, Any]] = {}
_CACHE_EXPIRES_AT = 0.0
_CACHE_LOCK = asyncio.Lock()
_PLACEHOLDER_RE = re.compile(r'\{([a-zA-Z_][a-zA-Z0-9_]*)\}')
_START_PARAMETER_RE = re.compile(r'^[A-Za-z0-9_-]{1,64}$')
_CUSTOM_EMOJI_RE = re.compile(r'^[0-9]{1,32}$')


def _invalidate_cache() -> None:
    global _CACHE_EXPIRES_AT
    _CACHE_EXPIRES_AT = 0.0


def _plain_row(row: SystemNotificationOverride) -> dict[str, Any]:
    return {
        'notification_type': row.notification_type,
        'language': row.language,
        'overrides': copy.deepcopy(row.overrides or {}),
        'is_enabled_override': row.is_enabled_override,
        'updated_by': row.updated_by,
        'updated_at': row.updated_at.isoformat() if row.updated_at else None,
    }


async def get_all_notification_overrides(db: AsyncSession) -> list[dict[str, Any]]:
    result = await db.execute(select(SystemNotificationOverride).order_by(SystemNotificationOverride.notification_type))
    return [_plain_row(row) for row in result.scalars().all()]


async def _refresh_cache() -> None:
    global _CACHE, _CACHE_EXPIRES_AT
    async with AsyncSessionLocal() as db:
        rows = await get_all_notification_overrides(db)
    _CACHE = {(row['notification_type'], row['language']): row for row in rows}
    _CACHE_EXPIRES_AT = time.monotonic() + _CACHE_TTL_SECONDS


async def get_notification_override(notification_type: str, language: str) -> dict[str, Any]:
    """Read an exact-language override and global enable switch from one short-lived snapshot."""
    if time.monotonic() >= _CACHE_EXPIRES_AT:
        async with _CACHE_LOCK:
            if time.monotonic() >= _CACHE_EXPIRES_AT:
                try:
                    await _refresh_cache()
                except Exception as error:
                    logger.warning('Не удалось обновить кеш системных уведомлений', error=error)
                    return {'overrides': {}, 'is_enabled_override': None}

    exact = _CACHE.get((notification_type, language)) or _CACHE.get((notification_type, 'ru'))
    global_row = _CACHE.get((notification_type, '*'))
    return {
        'overrides': copy.deepcopy(exact.get('overrides', {})) if exact else {},
        'is_enabled_override': global_row.get('is_enabled_override') if global_row else None,
    }


async def save_notification_override(
    db: AsyncSession,
    notification_type: str,
    language: str,
    patch: dict[str, Any],
    updated_by: int | None,
) -> dict[str, Any]:
    row = await db.scalar(
        select(SystemNotificationOverride)
        .where(
            SystemNotificationOverride.notification_type == notification_type,
            SystemNotificationOverride.language == language,
        )
        .with_for_update()
    )
    if row is None:
        row = SystemNotificationOverride(
            notification_type=notification_type,
            language=language,
            overrides={},
            updated_by=updated_by,
        )
        db.add(row)

    values = dict(row.overrides or {})
    for key in ('text', 'buttons', 'media_type', 'media_file_id'):
        if key not in patch:
            continue
        if patch[key] is None:
            values.pop(key, None)
        else:
            values[key] = copy.deepcopy(patch[key])
    row.overrides = values
    row.updated_by = updated_by
    row.updated_at = datetime.now(UTC)
    if not values and row.is_enabled_override is None:
        await db.delete(row)
        await db.commit()
        _invalidate_cache()
        return {
            'notification_type': notification_type,
            'language': language,
            'overrides': {},
            'is_enabled_override': None,
        }

    await db.commit()
    await db.refresh(row)
    _invalidate_cache()
    return _plain_row(row)


async def set_notification_enabled(
    db: AsyncSession,
    notification_type: str,
    enabled: bool | None,
    updated_by: int | None,
) -> bool | None:
    row = await db.scalar(
        select(SystemNotificationOverride)
        .where(
            SystemNotificationOverride.notification_type == notification_type,
            SystemNotificationOverride.language == '*',
        )
        .with_for_update()
    )
    if enabled is None:
        if row is not None:
            await db.delete(row)
        await db.commit()
        _invalidate_cache()
        return None

    if row is None:
        row = SystemNotificationOverride(
            notification_type=notification_type,
            language='*',
            overrides={},
            updated_by=updated_by,
        )
        db.add(row)
    row.is_enabled_override = enabled
    row.updated_by = updated_by
    row.updated_at = datetime.now(UTC)
    await db.commit()
    _invalidate_cache()
    return enabled


async def reset_notification_override(
    db: AsyncSession,
    notification_type: str,
    language: str,
) -> bool:
    result = await db.execute(
        delete(SystemNotificationOverride).where(
            SystemNotificationOverride.notification_type == notification_type,
            SystemNotificationOverride.language == language,
        )
    )
    await db.commit()
    _invalidate_cache()
    return bool(result.rowcount)


def render_context_template(template: str, context: dict[str, Any]) -> str:
    """Resolve simple {name} variables; never evaluate code or expose raw HTML values."""

    def replace(match: re.Match[str]) -> str:
        value = context.get(match.group(1))
        return '' if value is None else html.escape(str(value), quote=False)

    return _PLACEHOLDER_RE.sub(replace, template)


def _interpolate_button_value(value: str, context: dict[str, Any], *, encode: bool = False) -> str:
    def replace(match: re.Match[str]) -> str:
        raw = context.get(match.group(1))
        text = '' if raw is None else str(raw)
        return quote(text, safe='') if encode else text

    return _PLACEHOLDER_RE.sub(replace, value)


def _valid_https_url(value: str) -> bool:
    try:
        parsed = urlsplit(value)
    except ValueError:
        return False
    return parsed.scheme == 'https' and bool(parsed.netloc) and parsed.username is None and parsed.password is None


def _default_callbacks(markup: InlineKeyboardMarkup | None) -> set[str]:
    if not markup:
        return set()
    return {button.callback_data for row in markup.inline_keyboard for button in row if button.callback_data}


def build_notification_markup(
    buttons: list[list[dict[str, Any]]],
    context: dict[str, Any],
    *,
    default_markup: InlineKeyboardMarkup | None = None,
) -> InlineKeyboardMarkup | None:
    if not buttons:
        return None
    callbacks = _default_callbacks(default_markup)
    bot_username = (settings.get_bot_username() or '').lstrip('@')
    rows: list[list[InlineKeyboardButton]] = []
    for row in buttons:
        built_row: list[InlineKeyboardButton] = []
        for item in row:
            text = _interpolate_button_value(str(item.get('text', '')), context)
            if not text or len(text) > 64:
                raise ValueError('Текст кнопки должен содержать от 1 до 64 символов')
            emoji_id = item.get('icon_custom_emoji_id')
            if emoji_id is not None and not _CUSTOM_EMOJI_RE.fullmatch(str(emoji_id)):
                raise ValueError('Некорректный Telegram custom emoji ID')

            action_type = item.get('action_type')
            action_value = str(item.get('action_value') or '')
            if action_type == 'url':
                target = _interpolate_button_value(action_value, context, encode=True)
                if not _valid_https_url(target):
                    raise ValueError('URL-кнопка должна вести на корректный HTTPS-адрес')
                built_row.append(InlineKeyboardButton(text=text, url=target, icon_custom_emoji_id=emoji_id))
            elif action_type == 'deep_link':
                if not bot_username or not _START_PARAMETER_RE.fullmatch(action_value):
                    raise ValueError('Для deep link нужен username бота и допустимый start-параметр')
                target = f'https://t.me/{bot_username}?start={quote(action_value, safe="")}'
                built_row.append(InlineKeyboardButton(text=text, url=target, icon_custom_emoji_id=emoji_id))
            elif action_type == 'mini_app':
                target = _interpolate_button_value(action_value, context, encode=True)
                if not _valid_https_url(target):
                    raise ValueError('Mini App должен использовать HTTPS')
                built_row.append(
                    InlineKeyboardButton(text=text, web_app=WebAppInfo(url=target), icon_custom_emoji_id=emoji_id)
                )
            elif action_type == 'callback':
                # A custom callback may only reuse an action already present in
                # this event's real handler-generated keyboard. Dynamic IDs are
                # interpolated first, then checked against that exact keyboard.
                resolved_action = _interpolate_button_value(action_value, context)
                if resolved_action not in callbacks:
                    raise ValueError('Callback должен совпадать с действием стандартной кнопки этого уведомления')
                built_row.append(
                    InlineKeyboardButton(
                        text=text,
                        callback_data=resolved_action,
                        icon_custom_emoji_id=emoji_id,
                    )
                )
            else:
                raise ValueError('Неизвестный тип действия кнопки')
        if built_row:
            rows.append(built_row)
    return InlineKeyboardMarkup(inline_keyboard=rows) if rows else None


def apply_notification_override(
    *,
    override: dict[str, Any],
    context: dict[str, Any],
    default_message: str | None,
    default_markup: InlineKeyboardMarkup | None,
) -> dict[str, Any]:
    fields = override.get('overrides') or {}
    message = default_message
    if 'text' in fields:
        message = render_context_template(str(fields['text']), context)

    markup = default_markup
    if 'buttons' in fields:
        try:
            markup = build_notification_markup(fields['buttons'], context, default_markup=default_markup)
        except (TypeError, ValueError) as error:
            # An invalid button override must not disable or corrupt the built-in
            # keyboard; the rest of the message can still be delivered.
            logger.warning('Некорректные кнопки override; оставляем штатную клавиатуру', error=error)
            markup = default_markup

    media_type = fields.get('media_type')
    media_file_id = fields.get('media_file_id')
    if media_type == 'none':
        media_type = None
        media_file_id = None
    return {
        'message': message,
        'markup': markup,
        'media_type': media_type,
        'media_file_id': media_file_id,
    }
