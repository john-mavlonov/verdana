"""Admin API for editing sparse overrides of existing bot notifications."""

from __future__ import annotations

import html
import re
from html.parser import HTMLParser
from typing import Any, Literal

import structlog
from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import InlineKeyboardMarkup
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy.ext.asyncio import AsyncSession

from app.bot_factory import create_bot
from app.database.models import User
from app.services.notification_types import NotificationType
from app.services.system_notification_catalog import (
    LANGUAGES,
    get_notification_default_buttons,
    get_notification_default_templates,
    get_notification_enable_settings,
    get_notification_metadata,
    get_system_notification_registry,
)
from app.services.system_notification_overrides import (
    build_notification_markup,
    get_all_notification_overrides,
    render_context_template,
    reset_notification_override,
    save_notification_override,
    set_notification_enabled,
)

from ..dependencies import get_cabinet_db, require_permission


logger = structlog.get_logger(__name__)

router = APIRouter(prefix='/admin/system-notifications', tags=['Admin System Notifications'])
_VARIABLE_RE = re.compile(r'\{([a-zA-Z_][a-zA-Z0-9_]*)\}')
_TAG_RE = re.compile(r'<[^>]+>')
_COMMON_CONTEXT_VARS = ['name', 'username', 'date', 'cabinet_url', 'support_username']
_ALLOWED_TAGS = {
    'b',
    'strong',
    'i',
    'em',
    'u',
    'ins',
    's',
    'strike',
    'del',
    'span',
    'a',
    'code',
    'pre',
    'blockquote',
    'tg-emoji',
    'br',
}
_ALLOWED_ATTRIBUTES = {'href', 'class', 'emoji-id'}


class _TelegramHtmlValidator(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.stack: list[str] = []
        self.error: str | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag not in _ALLOWED_TAGS:
            self.error = f'HTML-тег <{tag}> не поддерживается Telegram'
            return
        for name, value in attrs:
            if name not in _ALLOWED_ATTRIBUTES:
                self.error = f'Атрибут {name} не разрешён'
                return
            if tag == 'tg-emoji' and name == 'emoji-id' and not (value or '').isdigit():
                self.error = 'Telegram custom emoji требует числовой emoji-id'
                return
            if tag == 'span' and (name != 'class' or value != 'tg-spoiler'):
                self.error = 'Для span разрешён только class="tg-spoiler"'
                return
            if tag == 'a' and name == 'href' and not (value or '').startswith(('https://', 'tg://')):
                self.error = 'Ссылки в сообщении должны начинаться с https:// или tg://'
                return
        if tag != 'br':
            self.stack.append(tag)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)
        if tag != 'br' and self.stack and self.stack[-1] == tag:
            self.stack.pop()

    def handle_endtag(self, tag: str) -> None:
        if tag == 'br':
            self.error = 'Тег br не закрывается'
        elif not self.stack or self.stack[-1] != tag:
            self.error = f'Непарный HTML-тег </{tag}>'
        else:
            self.stack.pop()

    def handle_decl(self, decl: str) -> None:
        self.error = 'DOCTYPE и объявления HTML не поддерживаются'


def _validate_html_message(text: str, allowed_vars: set[str], *, media: bool = False) -> None:
    validator = _TelegramHtmlValidator()
    try:
        validator.feed(text)
        validator.close()
    except Exception as error:
        raise HTTPException(status_code=400, detail='Не удалось разобрать HTML сообщения') from error
    if validator.error:
        raise HTTPException(status_code=400, detail=validator.error)
    if validator.stack:
        raise HTTPException(status_code=400, detail=f'Не закрыт HTML-тег <{validator.stack[-1]}>')

    unknown = sorted(set(_VARIABLE_RE.findall(text)) - allowed_vars)
    if unknown:
        raise HTTPException(
            status_code=400,
            detail='Неизвестные переменные: ' + ', '.join(f'{{{name}}}' for name in unknown),
        )
    visible = html.unescape(_TAG_RE.sub('', text))
    limit = 1024 if media else 4096
    if len(visible) > limit:
        raise HTTPException(
            status_code=400,
            detail=f'Длина сообщения превышает ограничение Telegram ({limit} символов)',
        )


class NotificationButton(BaseModel):
    text: str = Field(min_length=1, max_length=64)
    action_type: Literal['url', 'deep_link', 'mini_app', 'callback']
    action_value: str = Field(min_length=1, max_length=2048)
    icon_custom_emoji_id: str | None = Field(default=None, pattern=r'^[0-9]{1,32}$')

    @field_validator('text')
    @classmethod
    def trim_button_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError('Button text cannot be empty')
        return value


class NotificationOverrideUpdate(BaseModel):
    text: str | None = Field(default=None, max_length=4096)
    buttons: list[list[NotificationButton]] | None = None
    media_type: Literal['none', 'photo', 'video'] | None = None
    media_file_id: str | None = Field(default=None, max_length=512)

    @model_validator(mode='after')
    def validate_button_layout(self) -> NotificationOverrideUpdate:
        if self.buttons is not None:
            if len(self.buttons) > 10 or any(len(row) > 8 for row in self.buttons):
                raise ValueError('Клавиатура может содержать до 10 строк и до 8 кнопок в строке')
        return self


class EnabledUpdate(BaseModel):
    enabled: bool | None


class PreviewRequest(NotificationOverrideUpdate):
    language: str = 'ru'


class TestRequest(PreviewRequest):
    pass


def _enum_type(value: str) -> NotificationType:
    try:
        return NotificationType(value)
    except ValueError as error:
        raise HTTPException(status_code=404, detail='Unknown notification type') from error


def _sample_context(notification_type: str) -> dict[str, Any]:
    metadata = get_notification_metadata(notification_type)
    context = {
        'name': 'Алексей',
        'username': 'alex',
        'date': '25.11.2026',
        'cabinet_url': 'https://example.com/cabinet',
        'support_username': 'support',
        **metadata.get('sample_context', {}),
    }
    return context


def _merge_preview_fields(saved: dict[str, Any], data: PreviewRequest) -> dict[str, Any]:
    fields = dict(saved)
    patch = data.model_dump(exclude={'language'}, exclude_unset=True)
    for key, value in patch.items():
        if value is None:
            fields.pop(key, None)
        elif key == 'buttons':
            fields[key] = [
                [button.model_dump() if isinstance(button, NotificationButton) else button for button in row]
                for row in data.buttons or []
            ]
        else:
            fields[key] = value
    return fields


def _override_rows_by_type(rows: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    grouped: dict[str, dict[str, Any]] = {}
    for row in rows:
        state = grouped.setdefault(row['notification_type'], {'languages': {}, 'enabled_override': None})
        if row['language'] == '*':
            state['enabled_override'] = row['is_enabled_override']
        else:
            state['languages'][row['language']] = row['overrides']
    return grouped


def _registry_item(metadata: dict[str, Any], state: dict[str, Any] | None = None) -> dict[str, Any]:
    state = state or {'languages': {}, 'enabled_override': None}
    language_overrides = state['languages']
    modified = any(bool(fields) for fields in language_overrides.values()) or any(
        setting['current'] != setting['default']
        for setting in metadata.get('settings', [])
        if not setting.get('is_master')
    )
    enabled_override = state.get('enabled_override')
    setting_state = metadata.get('enabled_from_settings')
    enabled = setting_state if setting_state is not None else enabled_override is not False
    return {
        **metadata,
        'enabled': enabled,
        'enabled_override': enabled_override if setting_state is None else None,
        'enabled_source': 'system_settings' if setting_state is not None else 'override',
        'is_modified': modified,
        'languages': {
            language: {
                'has_custom': bool(language_overrides.get(language)),
                'custom_fields': sorted((language_overrides.get(language) or {}).keys()),
            }
            for language in LANGUAGES
        },
    }


def _validated_patch(
    notification_type: str,
    language: str,
    data: NotificationOverrideUpdate,
    current: dict[str, Any],
) -> dict[str, Any]:
    patch = data.model_dump(exclude_unset=True)
    metadata = get_notification_metadata(notification_type)
    allowed = set(metadata.get('context_vars', [])) | set(_COMMON_CONTEXT_VARS)
    if data.text is not None:
        media_type = patch.get('media_type', current.get('media_type'))
        _validate_html_message(data.text, allowed, media=media_type in {'photo', 'video'})
    if data.buttons is not None:
        for row in data.buttons:
            for button in row:
                unknown = sorted(
                    {
                        variable
                        for value in (button.text, button.action_value)
                        for variable in _VARIABLE_RE.findall(value)
                        if variable not in allowed
                    }
                )
                if unknown:
                    raise HTTPException(
                        status_code=400,
                        detail='Неизвестные переменные в кнопке: ' + ', '.join(f'{{{name}}}' for name in unknown),
                    )
    merged = dict(current)
    for key, value in patch.items():
        if key == 'buttons' and value is not None:
            value = [
                [button.model_dump() if isinstance(button, NotificationButton) else button for button in row]
                for row in data.buttons or []
            ]
        merged[key] = value
    media_type = merged.get('media_type')
    media_file_id = merged.get('media_file_id')
    if media_type in {'photo', 'video'} and not media_file_id:
        raise HTTPException(status_code=400, detail='Загрузите фото или видео перед сохранением')
    if media_type == 'none':
        merged.pop('media_file_id', None)
    return patch


def _validate_media_reference(fields: dict[str, Any]) -> None:
    if fields.get('media_type') in {'photo', 'video'} and not fields.get('media_file_id'):
        raise HTTPException(status_code=400, detail='Загрузите фото или видео перед предпросмотром или тестом')


@router.get('', summary='List all existing system notifications')
async def list_system_notifications(
    _admin: User = Depends(require_permission('email_templates:read')),
    db: AsyncSession = Depends(get_cabinet_db),
) -> dict[str, Any]:
    try:
        items = get_system_notification_registry()
        states = _override_rows_by_type(await get_all_notification_overrides(db))
        result = [_registry_item(item, states.get(item['notification_type'])) for item in items]
        return {
            'items': result,
            'available_languages': list(LANGUAGES),
            'summary': {
                'total': len(result),
                'active': sum(1 for item in result if item['enabled']),
                'disabled': sum(1 for item in result if not item['enabled']),
                'modified': sum(1 for item in result if item['is_modified']),
            },
        }
    except Exception:
        logger.error(
            'Не удалось загрузить реестр системных уведомлений',
            endpoint='GET /cabinet/admin/system-notifications',
            exc_info=True,
        )
        raise


@router.get('/{notification_type}', summary='Get a system notification descriptor and overrides')
async def get_system_notification(
    notification_type: str,
    _admin: User = Depends(require_permission('email_templates:read')),
    db: AsyncSession = Depends(get_cabinet_db),
) -> dict[str, Any]:
    event = _enum_type(notification_type)
    metadata = get_notification_metadata(event)
    states = _override_rows_by_type(await get_all_notification_overrides(db))
    state = states.get(notification_type, {'languages': {}, 'enabled_override': None})
    return {
        **_registry_item(metadata, state),
        'overrides': {language: state['languages'].get(language, {}) for language in LANGUAGES},
        'default_templates_by_language': {
            language: get_notification_default_templates(event, language) for language in LANGUAGES
        },
        'default_buttons_by_language': {
            language: get_notification_default_buttons(event, language) for language in LANGUAGES
        },
        'default_message_note': (
            'Встроенный шаблон показан ниже; пока override не сохранён, обработчик использует штатный текст и клавиатуру.'
            if metadata['default_text_available']
            else 'Текст и клавиатура формируются действующим обработчиком и остаются без изменений до создания override.'
        ),
    }


@router.patch('/{notification_type}/enabled', summary='Enable or disable an existing notification type')
async def update_notification_enabled(
    notification_type: str,
    data: EnabledUpdate,
    admin: User = Depends(require_permission('email_templates:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
) -> dict[str, Any]:
    _enum_type(notification_type)
    if get_notification_enable_settings(notification_type):
        raise HTTPException(
            status_code=409,
            detail='Для этого уведомления используется существующая настройка бота; измените её в разделе настроек.',
        )
    enabled = await set_notification_enabled(db, notification_type, data.enabled, admin.id)
    return {'status': 'ok', 'enabled_override': enabled, 'enabled': enabled is not False}


@router.patch('/{notification_type}/settings-enabled', summary='Update existing notification settings')
async def update_notification_settings_enabled(
    notification_type: str,
    data: EnabledUpdate,
    admin: User = Depends(require_permission('settings:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
) -> dict[str, Any]:
    _enum_type(notification_type)
    keys = get_notification_enable_settings(notification_type)
    if not keys:
        raise HTTPException(status_code=404, detail='No existing enable settings are linked to this notification')

    from app.services.system_settings_service import bot_configuration_service

    for key in keys:
        if bot_configuration_service.is_env_locked(key) or bot_configuration_service.is_read_only(key):
            raise HTTPException(status_code=409, detail=f'Настройка {key} недоступна для изменения из панели')

    try:
        for key in keys:
            if data.enabled is None:
                await bot_configuration_service.reset_value(db, key, commit=False)
            else:
                await bot_configuration_service.set_value(db, key, data.enabled, commit=False)
        await db.commit()
    except ValueError as error:
        await db.rollback()
        raise HTTPException(status_code=409, detail=str(error)) from error

    metadata = get_notification_metadata(notification_type)
    return {
        'status': 'ok',
        'enabled': metadata['enabled_from_settings'],
        'enabled_override': None,
        'updated_settings': list(keys),
        'updated_by': admin.id,
    }


@router.patch('/{notification_type}/{language}', summary='Save notification content overrides')
async def update_notification_override(
    notification_type: str,
    language: str,
    data: NotificationOverrideUpdate,
    admin: User = Depends(require_permission('email_templates:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
) -> dict[str, Any]:
    _enum_type(notification_type)
    if language not in LANGUAGES:
        raise HTTPException(status_code=400, detail=f'Invalid language: {language}')

    rows = await get_all_notification_overrides(db)
    current = next(
        (
            row['overrides']
            for row in rows
            if row['notification_type'] == notification_type and row['language'] == language
        ),
        {},
    )
    patch = _validated_patch(notification_type, language, data, current)
    saved = await save_notification_override(db, notification_type, language, patch, admin.id)
    return {'status': 'ok', 'override': saved}


@router.delete('/{notification_type}/{language}', summary='Reset one notification language to the built-in handler')
async def reset_system_notification(
    notification_type: str,
    language: str,
    admin: User = Depends(require_permission('email_templates:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
) -> dict[str, Any]:
    _enum_type(notification_type)
    if language not in LANGUAGES:
        raise HTTPException(status_code=400, detail=f'Invalid language: {language}')
    deleted = await reset_notification_override(db, notification_type, language)
    return {'status': 'ok', 'was_custom': deleted, 'reset_by': admin.id}


@router.post('/{notification_type}/preview', summary='Preview an override without sending')
async def preview_system_notification(
    notification_type: str,
    data: PreviewRequest,
    _admin: User = Depends(require_permission('email_templates:read')),
    db: AsyncSession = Depends(get_cabinet_db),
) -> dict[str, Any]:
    _enum_type(notification_type)
    if data.language not in LANGUAGES:
        raise HTTPException(status_code=400, detail='Invalid language')
    saved_rows = await get_all_notification_overrides(db)
    saved = next(
        (
            row['overrides']
            for row in saved_rows
            if row['notification_type'] == notification_type and row['language'] == data.language
        ),
        {},
    )
    fields = _merge_preview_fields(saved, data)
    _validate_media_reference(fields)
    context = _sample_context(notification_type)
    default_templates = get_notification_default_templates(notification_type, data.language)
    message_template = fields.get('text') or (default_templates[0]['text'] if default_templates else None)
    text = render_context_template(str(message_template), context) if message_template else None
    buttons = fields.get('buttons')
    if buttons is None:
        buttons = get_notification_default_buttons(notification_type, data.language)
    return {
        'notification_type': notification_type,
        'language': data.language,
        'inherited': not bool(fields.get('text')),
        'text': text,
        'media_type': fields.get('media_type'),
        'media_file_id': fields.get('media_file_id'),
        'buttons': buttons,
        'sample_context': context,
        'default_message_note': (
            'Показан штатный локализованный шаблон; несколько вариантов перечислены в редакторе.'
            if default_templates
            else 'Штатный текст формируется обработчиком события и для preview недоступен.'
        ),
    }


@router.post('/{notification_type}/test', summary='Send a safe test to the requesting administrator')
async def send_test_system_notification(
    notification_type: str,
    data: TestRequest,
    admin: User = Depends(require_permission('email_templates:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
) -> dict[str, Any]:
    _enum_type(notification_type)
    if not admin.telegram_id:
        raise HTTPException(status_code=400, detail='У администратора нет Telegram ID для тестовой доставки')
    if data.language not in LANGUAGES:
        raise HTTPException(status_code=400, detail='Invalid language')

    saved_rows = await get_all_notification_overrides(db)
    saved = next(
        (
            row['overrides']
            for row in saved_rows
            if row['notification_type'] == notification_type and row['language'] == data.language
        ),
        {},
    )
    fields = _merge_preview_fields(saved, data)
    _validate_media_reference(fields)
    default_templates = get_notification_default_templates(notification_type, data.language)
    message_template = fields.get('text') or (default_templates[0]['text'] if default_templates else None)
    if not message_template:
        raise HTTPException(
            status_code=400,
            detail='Для этого типа нет готового шаблона для теста. Сначала задайте текст override.',
        )

    context = _sample_context(notification_type)
    _validate_html_message(
        str(message_template),
        set(get_notification_metadata(notification_type)['context_vars']) | set(_COMMON_CONTEXT_VARS),
        media=fields.get('media_type') in {'photo', 'video'},
    )
    message = render_context_template(str(message_template), context)
    markup: InlineKeyboardMarkup | None = None
    default_buttons = get_notification_default_buttons(notification_type, data.language)
    button_rows = fields.get('buttons', default_buttons)
    safe_url_buttons = [[button for button in row if button.get('action_type') == 'url'] for row in button_rows or []]
    safe_url_buttons = [row for row in safe_url_buttons if row]
    if safe_url_buttons:
        try:
            markup = build_notification_markup(safe_url_buttons, context)
        except ValueError as error:
            raise HTTPException(status_code=400, detail=str(error)) from error

    bot: Bot = create_bot()
    try:
        async with bot:
            media_type = fields.get('media_type')
            media_file_id = fields.get('media_file_id')
            if media_type == 'photo' and media_file_id:
                await bot.send_photo(
                    chat_id=admin.telegram_id,
                    photo=media_file_id,
                    caption=message,
                    reply_markup=markup,
                    parse_mode='HTML',
                )
            elif media_type == 'video' and media_file_id:
                await bot.send_video(
                    chat_id=admin.telegram_id,
                    video=media_file_id,
                    caption=message,
                    reply_markup=markup,
                    parse_mode='HTML',
                )
            else:
                await bot.send_message(
                    chat_id=admin.telegram_id,
                    text=message,
                    reply_markup=markup,
                    parse_mode='HTML',
                )
    except TelegramAPIError as error:
        raise HTTPException(status_code=502, detail=f'Telegram не принял тестовое сообщение: {error!s}') from error
    except Exception as error:
        raise HTTPException(status_code=500, detail='Не удалось отправить тестовое уведомление') from error

    return {'status': 'sent', 'sent_to': str(admin.telegram_id), 'callbacks_suppressed': True}
