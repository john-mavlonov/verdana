"""Catalog metadata for real notification types already used by the bot.

This catalog describes existing events only. It does not create new delivery
handlers or replace the event-specific message builders.
"""

from __future__ import annotations

import re
from functools import lru_cache
from typing import Any

from app.services.notification_types import NotificationType


LANGUAGES = ('ru', 'en', 'zh', 'ua', 'fa')

_FALLBACK_META: dict[str, dict[str, Any]] = {
    'balance_low': {
        'label': {
            'ru': 'Низкий баланс',
            'en': 'Low balance',
            'zh': '余额不足',
            'ua': 'Низький баланс',
            'fa': 'موجودی کم',
        },
        'description': {'ru': 'Предупреждение о низком балансе', 'en': 'Low balance warning'},
        'context_vars': ['balance', 'threshold'],
    },
    'broadcast': {
        'label': {'ru': 'Рассылка', 'en': 'Broadcast', 'zh': '群发', 'ua': 'Розсилка', 'fa': 'ارسال همگانی'},
        'description': {'ru': 'Ручная рассылка из панели администратора', 'en': 'Manual admin broadcast'},
        'context_vars': [],
    },
    'user_reminder': {
        'label': {
            'ru': 'Напоминание пользователю',
            'en': 'User reminder',
            'zh': '用户提醒',
            'ua': 'Нагадування користувачу',
            'fa': 'یادآوری کاربر',
        },
        'description': {
            'ru': 'Системное напоминание, созданное в разделе «Напоминания»',
            'en': 'Scheduled reminder configured in the Reminders section',
        },
        'context_vars': ['name', 'username'],
    },
}

CATEGORY_LABELS: dict[str, dict[str, str]] = {
    'account': {'ru': 'Аккаунт', 'en': 'Account', 'zh': '账户', 'ua': 'Обліковий запис', 'fa': 'حساب'},
    'balance': {'ru': 'Баланс', 'en': 'Balance', 'zh': '余额', 'ua': 'Баланс', 'fa': 'موجودی'},
    'guest': {
        'ru': 'Покупки и подарки',
        'en': 'Purchases & gifts',
        'zh': '购买与礼物',
        'ua': 'Покупки й подарунки',
        'fa': 'خرید و هدیه',
    },
    'partner': {
        'ru': 'Партнёры и выводы',
        'en': 'Partners & withdrawals',
        'zh': '合作伙伴与提现',
        'ua': 'Партнери й виведення',
        'fa': 'شرکا و برداشت',
    },
    'payments': {'ru': 'Платежи', 'en': 'Payments', 'zh': '支付', 'ua': 'Платежі', 'fa': 'پرداخت‌ها'},
    'referrals': {'ru': 'Рефералы', 'en': 'Referrals', 'zh': '推荐', 'ua': 'Реферали', 'fa': 'معرفی'},
    'security': {'ru': 'Безопасность', 'en': 'Security', 'zh': '安全', 'ua': 'Безпека', 'fa': 'امنیت'},
    'subscriptions': {'ru': 'Подписки', 'en': 'Subscriptions', 'zh': '订阅', 'ua': 'Підписки', 'fa': 'اشتراک‌ها'},
    'support': {'ru': 'Поддержка', 'en': 'Support', 'zh': '支持', 'ua': 'Підтримка', 'fa': 'پشتیبانی'},
    'traffic': {
        'ru': 'Трафик и устройства',
        'en': 'Traffic & devices',
        'zh': '流量与设备',
        'ua': 'Трафік і пристрої',
        'fa': 'ترافیک و دستگاه‌ها',
    },
    'webhooks': {
        'ru': 'События панели',
        'en': 'Panel events',
        'zh': '面板事件',
        'ua': 'Події панелі',
        'fa': 'رویدادهای پنل',
    },
    'other': {'ru': 'Прочее', 'en': 'Other', 'zh': '其他', 'ua': 'Інше', 'fa': 'سایر'},
}

EMAIL_ONLY_TYPES = frozenset(
    {
        NotificationType.EMAIL_VERIFICATION.value,
        NotificationType.PASSWORD_RESET.value,
        NotificationType.EMAIL_CHANGE_CODE.value,
        NotificationType.GUEST_SUBSCRIPTION_DELIVERED.value,
        NotificationType.GUEST_ACTIVATION_REQUIRED.value,
        NotificationType.GUEST_GIFT_RECEIVED.value,
        NotificationType.GUEST_CABINET_CREDENTIALS.value,
        NotificationType.GUEST_GIFT_LINK_BUYER.value,
    }
)

MANUAL_TYPES = frozenset(
    {
        NotificationType.BROADCAST.value,
        NotificationType.PROMO_OFFER.value,
        NotificationType.USER_REMINDER.value,
    }
)

SENSITIVE_VARIABLE_PARTS = ('password', 'token', 'secret', 'credential', 'jwt')
_TEMPLATE_VARIABLE_RE = re.compile(r'\{([a-zA-Z_][a-zA-Z0-9_]*)')
_DEFAULT_TEMPLATE_VARIABLE_ALIASES: dict[str, dict[str, str]] = {
    'traffic_reset': {'v0': 'reset_gb', 'v1': 'tariff_label', 'v2': 'current_limit_gb'},
    'referral_bonus': {'value1': 'formatted_reward'},
    'referral_registered': {'value1': 'referral_name'},
    'referral_welcome': {'value1': 'referrer_name'},
}
_BAN_TEMPLATE_SETTING_KEYS = {
    'BAN_DEFAULT_PUNISHMENT': 'BAN_MSG_PUNISHMENT',
    'BAN_DEFAULT_REVOKE': 'BAN_MSG_REVOKE',
    'BAN_DEFAULT_ENABLED': 'BAN_MSG_ENABLED',
    'BAN_DEFAULT_WARNING': 'BAN_MSG_WARNING',
}

_DEFAULT_TEXT_TEMPLATES: dict[str, tuple[tuple[str, str], ...]] = {
    'balance_topup': (
        ('USER_TOPUP_ACTIVE', 'Активная подписка'),
        ('USER_TOPUP_INACTIVE', 'Нет активной подписки'),
    ),
    'balance_change': (
        ('USER_BALANCE_CREDIT', 'Пополнение'),
        ('USER_BALANCE_DEBIT', 'Списание'),
    ),
    'balance_low': (('LOW_BALANCE_ALERT', 'Низкий баланс'),),
    'daily_debit': (('DAILY_NOTICE_000', 'Суточное списание'),),
    'daily_insufficient_funds': (('DAILY_NOTICE_001', 'Недостаточно средств'),),
    'subscription_expiring': (
        ('SUBSCRIPTION_EXPIRING', 'Обычное напоминание'),
        ('SUBSCRIPTION_EXPIRING_PAID', 'Платная подписка'),
    ),
    'subscription_expired': (('MONITOR_SUBSCRIPTION_EXPIRED', 'Подписка истекла'),),
    'autopay_success': (('AUTOPAY_SUCCESS', 'Автоплатёж прошёл'),),
    'autopay_failed': (
        ('AUTOPAY_FAILED', 'Ошибка автоплатежа'),
        ('AUTOPAY_FAILED_FINAL', 'Финальное напоминание'),
    ),
    'autopay_insufficient_funds': (('AUTOPAY_FAILED_FINAL', 'Финальное напоминание'),),
    'winback_expired_1d': (('SUBSCRIPTION_EXPIRED_1D', 'Первое напоминание'),),
    'winback_discount': (
        ('SUBSCRIPTION_EXPIRED_SECOND_WAVE', 'Вторая волна'),
        ('SUBSCRIPTION_EXPIRED_THIRD_WAVE', 'Третья волна'),
    ),
    'winback_trial_ending': (('MONITOR_TRIAL_ENDING', 'Завершение пробного периода'),),
    'grace_access_granted': (
        ('GRACE_ACCESS_GRANTED_LIMITED', 'После ограничения трафика'),
        ('GRACE_ACCESS_GRANTED_EXPIRED', 'После окончания подписки'),
    ),
    'grace_access_ended': (('GRACE_ACCESS_ENDED', 'Завершение временного доступа'),),
    'webhook_sub_expired': (
        ('WEBHOOK_SUB_EXPIRED', 'Подписка истекла'),
        ('WEBHOOK_SUB_EXPIRED_24H_AGO', 'Подписка истекла сутки назад'),
    ),
    'webhook_sub_disabled': (('WEBHOOK_SUB_DISABLED', 'Подписка отключена'),),
    'webhook_sub_enabled': (('WEBHOOK_SUB_ENABLED', 'Подписка включена'),),
    'webhook_sub_limited': (('WEBHOOK_SUB_LIMITED', 'Лимит трафика'),),
    'webhook_sub_traffic_reset': (('WEBHOOK_SUB_TRAFFIC_RESET', 'Трафик сброшен'),),
    'webhook_sub_deleted': (('WEBHOOK_SUB_DELETED', 'Подписка удалена'),),
    'webhook_sub_revoked': (('WEBHOOK_SUB_REVOKED', 'Ключ обновлён'),),
    'webhook_sub_expiring': (
        ('WEBHOOK_SUB_EXPIRES_72H', 'Истечение через 72 часа'),
        ('WEBHOOK_SUB_EXPIRES_48H', 'Истечение через 48 часов'),
        ('WEBHOOK_SUB_EXPIRES_24H', 'Истечение через 24 часа'),
    ),
    'webhook_sub_first_connected': (('WEBHOOK_SUB_FIRST_CONNECTED', 'Первое подключение'),),
    'webhook_sub_bandwidth_threshold': (('WEBHOOK_SUB_BANDWIDTH_THRESHOLD', 'Порог трафика'),),
    'webhook_user_not_connected': (('WEBHOOK_USER_NOT_CONNECTED', 'Нет подключений'),),
    'webhook_device_added': (('WEBHOOK_DEVICE_ADDED', 'Устройство добавлено'),),
    'webhook_device_deleted': (('WEBHOOK_DEVICE_DELETED', 'Устройство удалено'),),
    'webhook_torrent_detected': (('WEBHOOK_TORRENT_DETECTED', 'Обнаружен торрент-трафик'),),
    'promo_group_auto_assigned': (
        ('PROMO_GROUP_AUTO_ASSIGNED', 'С назначенными скидками'),
        ('PROMO_GROUP_AUTO_ASSIGNED_NO_DISCOUNTS', 'Без дополнительных скидок'),
    ),
    'traffic_reset': (('DAILY_NOTICE_002', 'Сброс докупленного трафика'),),
    'ban_notification': (
        ('BAN_DEFAULT_PUNISHMENT', 'Обычная блокировка'),
        ('BAN_DEFAULT_REVOKE', 'Блокировка со сбросом ключей'),
    ),
    'unban_notification': (('BAN_DEFAULT_ENABLED', 'Аккаунт разблокирован'),),
    'warning_notification': (('BAN_DEFAULT_WARNING', 'Предупреждение'),),
    'referral_bonus': (('REFERRAL_GIFT_UI_006', 'Реферальное вознаграждение'),),
    'referral_registered': (('REFERRAL_GIFT_UI_011', 'Новый реферал'),),
    'referral_welcome': (('REFERRAL_GIFT_UI_007', 'Приветствие нового реферала'),),
    'ticket_reply': (('TICKET_REPLY_NOTIFICATION', 'Ответ по тикету'),),
}

_DEFAULT_LITERAL_TEXT_TEMPLATES: dict[str, tuple[tuple[str, str, str, str], ...]] = {
    'partner_application_approved': (
        (
            'partner_approved_without_comment',
            'Без комментария',
            'Without a comment',
            '✅ Ваша заявка на партнёрство одобрена!\nКомиссия: {commission_percent}%',
        ),
        (
            'partner_approved_with_comment',
            'С комментарием',
            'With a comment',
            '✅ Ваша заявка на партнёрство одобрена!\nКомиссия: {commission_percent}%\n{comment}',
        ),
    ),
    'partner_application_rejected': (
        (
            'partner_rejected_without_comment',
            'Без причины',
            'Without a reason',
            '❌ Ваша заявка на партнёрство отклонена.',
        ),
        (
            'partner_rejected_with_comment',
            'С причиной',
            'With a reason',
            '❌ Ваша заявка на партнёрство отклонена.\nПричина: {comment}',
        ),
    ),
    'withdrawal_approved': (
        (
            'withdrawal_approved_without_comment',
            'Без комментария',
            'Without a comment',
            '✅ Ваш запрос на вывод {formatted_amount} одобрен.',
        ),
        (
            'withdrawal_approved_with_comment',
            'С комментарием',
            'With a comment',
            '✅ Ваш запрос на вывод {formatted_amount} одобрен.\n{comment}',
        ),
    ),
    'withdrawal_rejected': (
        (
            'withdrawal_rejected_without_comment',
            'Без причины',
            'Without a reason',
            '❌ Ваш запрос на вывод {formatted_amount} отклонён.',
        ),
        (
            'withdrawal_rejected_with_comment',
            'С причиной',
            'With a reason',
            '❌ Ваш запрос на вывод {formatted_amount} отклонён.\nПричина: {comment}',
        ),
    ),
}

_DEFAULT_BUTTON_PROFILES: dict[str, str] = {
    'subscription_expired': 'expired',
    'subscription_expiring': 'expiring',
    'autopay_failed': 'autopay_failed',
    'autopay_insufficient_funds': 'autopay_failed',
    'daily_insufficient_funds': 'daily_insufficient',
    'grace_access_granted': 'renew_close',
    'grace_access_ended': 'renew_close',
    'winback_expired_1d': 'winback_expired',
    'winback_discount': 'winback_discount',
    'winback_trial_ending': 'trial_ending',
    'webhook_sub_expired': 'renew_close',
    'webhook_sub_disabled': 'subscription_close',
    'webhook_sub_enabled': 'connect_close',
    'webhook_sub_limited': 'traffic_close',
    'webhook_sub_traffic_reset': 'subscription_close',
    'webhook_sub_deleted': 'renew_close',
    'webhook_sub_revoked': 'connect_close',
    'webhook_sub_expiring': 'renew_close',
    'webhook_sub_first_connected': 'subscription_close',
    'webhook_sub_bandwidth_threshold': 'traffic_close',
    'webhook_user_not_connected': 'connect_close',
    'webhook_device_added': 'subscription_close',
    'webhook_device_deleted': 'subscription_close',
    'webhook_torrent_detected': 'subscription_close',
    'promo_group_auto_assigned': 'close',
    'ban_notification': 'delete',
    'unban_notification': 'delete',
    'warning_notification': 'delete',
    'ticket_reply': 'ticket_reply',
}

_DEFAULT_CONTEXT_VARS: dict[str, tuple[str, ...]] = {
    'subscription_expired': ('subscription_id',),
    'subscription_expiring': ('subscription_id',),
    'autopay_success': ('tariff_label', 'subscription_id'),
    'autopay_failed': ('tariff_label', 'subscription_id'),
    'autopay_insufficient_funds': ('tariff_label', 'subscription_id'),
    'grace_access_granted': ('subscription_id',),
    'grace_access_ended': ('subscription_id',),
    'winback_expired_1d': ('subscription_id',),
    'winback_discount': ('subscription_id', 'offer_id'),
    'webhook_sub_expired': ('subscription_id',),
    'webhook_sub_deleted': ('subscription_id',),
    'webhook_sub_expiring': ('subscription_id',),
    'traffic_reset': ('reset_gb', 'tariff_label', 'current_limit_gb'),
    'ban_notification': ('ip_count', 'limit', 'ban_minutes', 'node_info'),
    'warning_notification': ('warning_message',),
    'referral_bonus': ('formatted_reward',),
    'referral_registered': ('referral_name',),
    'referral_welcome': ('referrer_name',),
    'partner_application_approved': ('commission_percent', 'comment'),
    'partner_application_rejected': ('comment',),
    'withdrawal_approved': ('formatted_amount', 'comment'),
    'withdrawal_rejected': ('formatted_amount', 'comment'),
    'ticket_reply': ('ticket_id', 'reply_preview'),
}

_NOTIFICATION_SETTINGS: dict[str, tuple[str, ...]] = {
    'winback_expired_1d': ('ENABLE_NOTIFICATIONS', 'NOTIFICATION_EXPIRED_1D_ENABLED'),
    'winback_discount': (
        'ENABLE_NOTIFICATIONS',
        'NOTIFICATION_EXPIRED_WAVE2_ENABLED',
        'NOTIFICATION_EXPIRED_WAVE2_DISCOUNT_PERCENT',
        'NOTIFICATION_EXPIRED_WAVE2_VALID_HOURS',
        'NOTIFICATION_EXPIRED_WAVE3_ENABLED',
        'NOTIFICATION_EXPIRED_WAVE3_DISCOUNT_PERCENT',
        'NOTIFICATION_EXPIRED_WAVE3_VALID_HOURS',
        'NOTIFICATION_EXPIRED_WAVE3_TRIGGER_DAYS',
    ),
    'webhook_sub_expired': ('WEBHOOK_NOTIFY_USER_ENABLED', 'WEBHOOK_NOTIFY_SUB_EXPIRED'),
    'webhook_sub_disabled': ('WEBHOOK_NOTIFY_USER_ENABLED', 'WEBHOOK_NOTIFY_SUB_STATUS'),
    'webhook_sub_enabled': ('WEBHOOK_NOTIFY_USER_ENABLED', 'WEBHOOK_NOTIFY_SUB_STATUS'),
    'webhook_sub_limited': ('WEBHOOK_NOTIFY_USER_ENABLED', 'WEBHOOK_NOTIFY_SUB_LIMITED'),
    'webhook_sub_traffic_reset': ('WEBHOOK_NOTIFY_USER_ENABLED', 'WEBHOOK_NOTIFY_TRAFFIC_RESET'),
    'webhook_sub_deleted': ('WEBHOOK_NOTIFY_USER_ENABLED', 'WEBHOOK_NOTIFY_SUB_DELETED'),
    'webhook_sub_revoked': ('WEBHOOK_NOTIFY_USER_ENABLED', 'WEBHOOK_NOTIFY_SUB_REVOKED'),
    'webhook_sub_expiring': ('WEBHOOK_NOTIFY_USER_ENABLED', 'WEBHOOK_NOTIFY_SUB_EXPIRING'),
    'webhook_sub_first_connected': ('WEBHOOK_NOTIFY_USER_ENABLED', 'WEBHOOK_NOTIFY_FIRST_CONNECTED'),
    'webhook_sub_bandwidth_threshold': ('WEBHOOK_NOTIFY_USER_ENABLED', 'WEBHOOK_NOTIFY_BANDWIDTH_THRESHOLD'),
    'webhook_user_not_connected': ('WEBHOOK_NOTIFY_USER_ENABLED', 'WEBHOOK_NOTIFY_NOT_CONNECTED'),
    'webhook_device_added': ('WEBHOOK_NOTIFY_USER_ENABLED', 'WEBHOOK_NOTIFY_DEVICES'),
    'webhook_device_deleted': ('WEBHOOK_NOTIFY_USER_ENABLED', 'WEBHOOK_NOTIFY_DEVICES'),
    'webhook_torrent_detected': ('WEBHOOK_NOTIFY_USER_ENABLED', 'WEBHOOK_NOTIFY_TORRENT_DETECTED'),
}

_NOTIFICATION_ENABLE_SETTINGS: dict[str, tuple[str, ...]] = {
    'winback_expired_1d': ('NOTIFICATION_EXPIRED_1D_ENABLED',),
    'winback_discount': ('NOTIFICATION_EXPIRED_WAVE2_ENABLED', 'NOTIFICATION_EXPIRED_WAVE3_ENABLED'),
    'webhook_sub_expired': ('WEBHOOK_NOTIFY_SUB_EXPIRED',),
    'webhook_sub_disabled': ('WEBHOOK_NOTIFY_SUB_STATUS',),
    'webhook_sub_enabled': ('WEBHOOK_NOTIFY_SUB_STATUS',),
    'webhook_sub_limited': ('WEBHOOK_NOTIFY_SUB_LIMITED',),
    'webhook_sub_traffic_reset': ('WEBHOOK_NOTIFY_TRAFFIC_RESET',),
    'webhook_sub_deleted': ('WEBHOOK_NOTIFY_SUB_DELETED',),
    'webhook_sub_revoked': ('WEBHOOK_NOTIFY_SUB_REVOKED',),
    'webhook_sub_expiring': ('WEBHOOK_NOTIFY_SUB_EXPIRING',),
    'webhook_sub_first_connected': ('WEBHOOK_NOTIFY_FIRST_CONNECTED',),
    'webhook_sub_bandwidth_threshold': ('WEBHOOK_NOTIFY_BANDWIDTH_THRESHOLD',),
    'webhook_user_not_connected': ('WEBHOOK_NOTIFY_NOT_CONNECTED',),
    'webhook_device_added': ('WEBHOOK_NOTIFY_DEVICES',),
    'webhook_device_deleted': ('WEBHOOK_NOTIFY_DEVICES',),
    'webhook_torrent_detected': ('WEBHOOK_NOTIFY_TORRENT_DETECTED',),
}


def get_notification_enable_settings(notification_type: NotificationType | str) -> tuple[str, ...]:
    value = notification_type.value if isinstance(notification_type, NotificationType) else str(notification_type)
    return _NOTIFICATION_ENABLE_SETTINGS.get(value, ())


def get_notification_settings(notification_type: NotificationType | str) -> list[dict[str, Any]]:
    value = notification_type.value if isinstance(notification_type, NotificationType) else str(notification_type)
    keys = _NOTIFICATION_SETTINGS.get(value, ())
    if not keys:
        return []

    from app.services.system_settings_service import bot_configuration_service

    result: list[dict[str, Any]] = []
    for key in keys:
        try:
            definition = bot_configuration_service.get_definition(key)
        except KeyError:
            continue
        guidance = bot_configuration_service.get_setting_guidance(key, 'ru')
        result.append(
            {
                'key': key,
                'name': definition.display_name,
                'type': 'boolean'
                if definition.python_type is bool
                else 'number'
                if definition.python_type in {int, float}
                else 'string',
                'current': bot_configuration_service.get_current_value(key),
                'default': bot_configuration_service.get_original_value(key),
                'description': guidance.get('description', ''),
                'format': guidance.get('format', ''),
                'warning': guidance.get('warning', ''),
                'dependencies': guidance.get('dependencies', ''),
                'read_only': bot_configuration_service.is_read_only(key),
                'env_locked': bot_configuration_service.is_env_locked(key),
                'is_master': key in {'ENABLE_NOTIFICATIONS', 'WEBHOOK_NOTIFY_USER_ENABLED'},
            }
        )
    return result


def _setting_enabled(notification_type: str) -> bool | None:
    enable_keys = get_notification_enable_settings(notification_type)
    if not enable_keys:
        return None

    from app.services.system_settings_service import bot_configuration_service

    values = [bool(bot_configuration_service.get_current_value(key)) for key in enable_keys]
    enabled = any(values) if notification_type == 'winback_discount' else all(values)
    master_keys = [
        key
        for key in _NOTIFICATION_SETTINGS.get(notification_type, ())
        if key in {'ENABLE_NOTIFICATIONS', 'WEBHOOK_NOTIFY_USER_ENABLED'}
    ]
    return enabled and all(bool(bot_configuration_service.get_current_value(key)) for key in master_keys)


def _category(notification_type: str) -> str:
    if notification_type.startswith('webhook_'):
        return 'webhooks'
    if notification_type.startswith(('subscription_', 'winback_', 'grace_access_')):
        return 'subscriptions'
    if notification_type.startswith(('balance_',)):
        return 'balance'
    if notification_type.startswith(('autopay_', 'daily_', 'payment_', 'nalogo_')):
        return 'payments'
    if notification_type.startswith('traffic_') or 'device' in notification_type:
        return 'traffic'
    if notification_type.startswith('referral_'):
        return 'referrals'
    if notification_type.startswith(('partner_', 'withdrawal_')):
        return 'partner'
    if notification_type.startswith(('ban_', 'unban_', 'warning_')) or 'torrent' in notification_type:
        return 'security'
    if notification_type.startswith(('guest_', 'gift_')):
        return 'guest'
    if notification_type.startswith('ticket_'):
        return 'support'
    if notification_type.startswith('email_') or notification_type == 'password_reset':
        return 'account'
    return 'other'


@lru_cache(maxsize=1)
def _source_metadata() -> tuple[dict[str, dict[str, Any]], dict[str, dict[str, Any]]]:
    """Reuse the live email-template catalog for shared names/variables.

    The email editor already maintains localized metadata for the same
    NotificationType values. Import lazily to avoid coupling service startup to
    the cabinet router graph.
    """
    try:
        from app.cabinet.routes.admin_email_templates import EDITOR_TEMPLATE_TYPES, SAMPLE_CONTEXTS
    except Exception:
        return {}, {}

    metadata = {item['type']: item for item in EDITOR_TEMPLATE_TYPES if item.get('type') != 'email_layout'}
    return metadata, SAMPLE_CONTEXTS


@lru_cache(maxsize=64)
def _default_template_context_vars(notification_type: str) -> tuple[str, ...]:
    specs = _DEFAULT_TEXT_TEMPLATES.get(notification_type, ())
    aliases = _DEFAULT_TEMPLATE_VARIABLE_ALIASES.get(notification_type, {})
    from app.localization.texts import get_texts

    texts = get_texts('en')
    variables = {
        aliases.get(name, name)
        for key, _label in specs
        for name in _TEMPLATE_VARIABLE_RE.findall(str(texts.get(key, '') or ''))
    }
    variables.update(_DEFAULT_CONTEXT_VARS.get(notification_type, ()))
    return tuple(sorted(variables))


def _localized_default_template_text(key: str, message: str) -> str:
    setting_name = _BAN_TEMPLATE_SETTING_KEYS.get(key)
    if not setting_name:
        return message

    from app.config import settings

    configured = getattr(settings, setting_name)
    original = type(settings).model_fields[setting_name].default
    return str(configured if configured != original else message)


def get_notification_default_templates(
    notification_type: NotificationType | str, language: str
) -> list[dict[str, Any]]:
    value = notification_type.value if isinstance(notification_type, NotificationType) else str(notification_type)
    specs = _DEFAULT_TEXT_TEMPLATES.get(value, ())

    from app.localization.texts import get_texts

    texts = get_texts(language)
    aliases = _DEFAULT_TEMPLATE_VARIABLE_ALIASES.get(value, {})
    templates = []
    for key, label in specs:
        message = str(texts.get(key, '') or '')
        if not message:
            continue
        message = _localized_default_template_text(key, message)
        for source, target in aliases.items():
            message = re.sub(rf'\{{{re.escape(source)}\}}', f'{{{target}}}', message)
        templates.append(
            {
                'key': key,
                'label': {'ru': label, 'en': key.replace('_', ' ').title()},
                'text': message,
                'variables': sorted(set(_TEMPLATE_VARIABLE_RE.findall(message))),
            }
        )

    for key, label_ru, label_en, message in _DEFAULT_LITERAL_TEXT_TEMPLATES.get(value, ()):
        templates.append(
            {
                'key': key,
                'label': {'ru': label_ru, 'en': label_en},
                'text': message,
                'variables': sorted(set(_TEMPLATE_VARIABLE_RE.findall(message))),
            }
        )

    if value in {'autopay_success', 'autopay_failed', 'autopay_insufficient_funds'}:
        tariff_line = str(texts.get('MONITOR_TARIFF_LINE', '') or '')
        if tariff_line:
            base_templates = list(templates)
            for template in base_templates:
                text = f'{template["text"]}{tariff_line}'
                templates.append(
                    {
                        'key': f'{template["key"]}+MONITOR_TARIFF_LINE',
                        'label': {
                            'ru': f'{template["label"]["ru"]} · с тарифом',
                            'en': f'{template["label"]["en"]} · with tariff',
                        },
                        'text': text,
                        'variables': sorted(set(_TEMPLATE_VARIABLE_RE.findall(text))),
                    }
                )
    return templates


def _button_descriptor(button: Any) -> dict[str, Any] | None:
    if getattr(button, 'url', None):
        action_type, action_value = 'url', button.url
    elif getattr(button, 'web_app', None):
        action_type, action_value = 'mini_app', button.web_app.url
    elif getattr(button, 'callback_data', None):
        action_type, action_value = 'callback', button.callback_data
    else:
        return None

    action_value = str(action_value)
    action_value = re.sub(r'^se:[0-9]+$', 'se:{subscription_id}', action_value)
    action_value = re.sub(r'^claim_discount_[0-9]+$', 'claim_discount_{offer_id}', action_value)
    action_value = re.sub(r'^view_ticket_[0-9]+$', 'view_ticket_{ticket_id}', action_value)
    action_value = re.sub(r'^close_ticket_notification_[0-9]+$', 'close_ticket_notification_{ticket_id}', action_value)
    action_value = re.sub(r'(/subscriptions/)[0-9]+(?=/|$)', r'\1{subscription_id}', action_value)
    result = {'text': button.text, 'action_type': action_type, 'action_value': action_value}
    emoji_id = getattr(button, 'icon_custom_emoji_id', None)
    if emoji_id:
        result['icon_custom_emoji_id'] = str(emoji_id)
    return result


def get_notification_default_buttons(
    notification_type: NotificationType | str, language: str
) -> list[list[dict[str, Any]]]:
    value = notification_type.value if isinstance(notification_type, NotificationType) else str(notification_type)
    profile = _DEFAULT_BUTTON_PROFILES.get(value)
    if not profile:
        return []

    from aiogram.types import InlineKeyboardButton

    from app.config import settings
    from app.localization.texts import get_texts
    from app.utils.miniapp_buttons import build_miniapp_or_callback_button, build_subscription_extend_button

    texts = get_texts(language)
    sample_subscription_id = 7319

    def menu_button(key: str, callback: str, fallback: str) -> Any:
        return build_miniapp_or_callback_button(
            text=texts.get(key, fallback),
            callback_data=callback,
        )

    def renew_button(*, webhook: bool = False) -> Any:
        if webhook:
            key, fallback = 'WEBHOOK_RENEW_BUTTON', '🔄 Renew subscription'
        elif profile == 'expiring':
            key, fallback = 'BTN_RENEW_SUBSCRIPTION', '⏰ Renew subscription'
        else:
            key, fallback = 'SUBSCRIPTION_EXTEND', '💎 Renew subscription'
        return build_subscription_extend_button(texts.get(key, fallback), sample_subscription_id)

    rows: list[list[Any]] = []
    if profile in {'renew_close', 'winback_expired', 'winback_discount', 'expired', 'expiring'}:
        rows.append([renew_button(webhook=value.startswith(('webhook_', 'grace_access_')))])
    if profile == 'subscription_close':
        rows.append([menu_button('MY_SUBSCRIPTION_BUTTON', 'menu_subscription', 'My subscription')])
    elif profile == 'connect_close':
        rows.append([menu_button('CONNECT_BUTTON', 'subscription_connect', 'Connect')])
    elif profile == 'traffic_close':
        rows.extend(
            [
                [menu_button('BUY_TRAFFIC_BUTTON', 'buy_traffic', 'Buy more traffic')],
                [menu_button('MY_SUBSCRIPTION_BUTTON', 'menu_subscription', 'My subscription')],
            ]
        )
    elif profile == 'expired':
        rows.append([menu_button('BALANCE_TOPUP', 'balance_topup', 'Top up balance')])
    elif profile == 'expiring':
        subscription_button_key = (
            'BTN_MY_SUBSCRIPTIONS' if settings.is_multi_tariff_enabled() else 'BTN_MY_SUBSCRIPTION'
        )
        subscription_button_fallback = (
            '📱 My subscriptions' if settings.is_multi_tariff_enabled() else '📱 My subscription'
        )
        rows.extend(
            [
                [menu_button('BTN_TOPUP_BALANCE', 'balance_topup', 'Top up balance')],
                [menu_button(subscription_button_key, 'menu_subscription', subscription_button_fallback)],
            ]
        )
    elif profile == 'autopay_failed':
        rows.extend(
            [
                [menu_button('BALANCE_TOPUP', 'balance_topup', 'Top up balance')],
                [menu_button('MY_SUBSCRIPTION_BUTTON', 'menu_subscription', 'My subscription')],
            ]
        )
    elif profile == 'daily_insufficient':
        rows.extend(
            [
                [menu_button('BALANCE_TOPUP', 'menu_balance', 'Top up balance')],
                [menu_button('MY_SUBSCRIPTION_BUTTON', 'menu_subscription', 'My subscription')],
            ]
        )
    elif profile == 'winback_expired':
        rows.extend(
            [
                [menu_button('BALANCE_TOPUP', 'balance_topup', 'Top up balance')],
                [menu_button('SUPPORT_BUTTON', 'menu_support', 'Support')],
            ]
        )
    elif profile == 'winback_discount':
        claim = build_miniapp_or_callback_button(
            text=texts.get('ADMIN_MONITORING_UI_BUILD_NOTIFICATION_PREVIEW_MESSAGE_019', 'Claim discount'),
            callback_data='claim_discount_7319',
        )
        rows.insert(0, [claim])
        rows.extend(
            [
                [menu_button('BALANCE_TOPUP', 'balance_topup', 'Top up balance')],
                [menu_button('SUPPORT_BUTTON', 'menu_support', 'Support')],
            ]
        )
    elif profile == 'trial_ending':
        rows.extend(
            [
                [menu_button('MENU_BUY_SUBSCRIPTION', 'menu_buy', 'Buy subscription')],
                [menu_button('BALANCE_TOPUP', 'balance_topup', 'Top up balance')],
            ]
        )
    elif profile == 'delete':
        rows.append(
            [InlineKeyboardButton(text=texts.get('BAN_NOTICE_016', '🗑 Удалить'), callback_data='ban_notify:delete')]
        )
    elif profile == 'ticket_reply':
        sample_ticket_id = 7319
        rows.extend(
            [
                [
                    InlineKeyboardButton(
                        text=texts.get('VIEW_TICKET', '👁️ Посмотреть тикет'),
                        callback_data=f'view_ticket_{sample_ticket_id}',
                    )
                ],
                [
                    InlineKeyboardButton(
                        text=texts.get('CLOSE_NOTIFICATION', '❌ Закрыть уведомление'),
                        callback_data=f'close_ticket_notification_{sample_ticket_id}',
                    )
                ],
            ]
        )

    if profile in {'renew_close', 'subscription_close', 'connect_close', 'traffic_close', 'close'}:
        rows.append(
            [InlineKeyboardButton(text=texts.get('WEBHOOK_CLOSE_BUTTON', 'Close'), callback_data='webhook:close')]
        )

    result: list[list[dict[str, Any]]] = []
    for row in rows:
        serialized = [descriptor for button in row if (descriptor := _button_descriptor(button)) is not None]
        if serialized:
            result.append(serialized)
    return result


def get_notification_metadata(notification_type: NotificationType | str) -> dict[str, Any]:
    value = notification_type.value if isinstance(notification_type, NotificationType) else str(notification_type)
    metadata, samples = _source_metadata()
    source = metadata.get(value) or _FALLBACK_META.get(value) or {}
    fallback_label = value.replace('_', ' ').strip().title()
    label = source.get('label') or dict.fromkeys(LANGUAGES, fallback_label)
    description = source.get('description') or {
        'ru': f'Существующее уведомление «{label.get("ru", fallback_label)}»',
        'en': f'Existing notification: {label.get("en", fallback_label)}',
    }
    context_vars = list(
        dict.fromkeys(
            name
            for name in [
                *source.get('context_vars', []),
                *_default_template_context_vars(value),
                *_DEFAULT_CONTEXT_VARS.get(value, ()),
            ]
            if not any(part in name.lower() for part in SENSITIVE_VARIABLE_PARTS)
        )
    )
    sample_values = {
        'tariff_label': ' «Премиум»',
        'percent': 80,
        'device': 'iPhone',
        'hours': 24,
        'days': 2,
        'days_text': '2 дня',
        'end_date': '30.11.2026 12:00',
        'expires_at': '30.11.2026 12:00',
        'trigger_days': 30,
        'price': '790 ₽',
        'subscription_id': 7319,
        'offer_id': 7319,
        'amount': '790 ₽',
        'balance': '1 250 ₽',
        'required': '990 ₽',
        'autopay_status': 'включён',
        'action_text': 'Продлите подписку вручную.',
        'allowed': 'Telegram',
        'group_name': 'Premium',
        'total_spent': '5 000 ₽',
        'discounts': 'Скидка 10%',
        'reset_gb': 10,
        'current_limit_gb': 100,
        'ip_count': 4,
        'limit': 3,
        'ban_minutes': 60,
        'node_info': 'vpn-node-01',
        'warning_message': 'Обнаружено нарушение правил сервиса.',
        'formatted_reward': '100 ₽',
        'referral_name': 'Алексей',
        'referrer_name': 'Мария',
        'commission_percent': 10,
        'comment': 'Проверка завершена администратором.',
        'formatted_amount': '500 ₽',
        'ticket_id': 7319,
        'reply_preview': 'Пожалуйста, попробуйте подключиться ещё раз.',
        **(samples.get(value, {}) or {}),
    }
    sample_context = {name: sample for name, sample in sample_values.items() if name in context_vars}
    category = _category(value)
    return {
        'notification_type': value,
        'label': label,
        'description': description,
        'category': category,
        'category_label': CATEGORY_LABELS[category],
        'recipient': 'users',
        'channels': ['email'] if value in EMAIL_ONLY_TYPES else ['telegram', 'email'],
        'context_vars': context_vars,
        'common_context_vars': ['name', 'username', 'date', 'cabinet_url', 'support_username'],
        'sample_context': sample_context,
        'workflow': 'manual' if value in MANUAL_TYPES else 'automatic',
        'settings': get_notification_settings(value),
        'enable_setting_keys': list(get_notification_enable_settings(value)),
        'enabled_from_settings': _setting_enabled(value),
        'default_text_source': 'localized-default' if value in _DEFAULT_TEXT_TEMPLATES else 'existing-handler',
        'default_text_available': value in _DEFAULT_TEXT_TEMPLATES or value in _DEFAULT_LITERAL_TEXT_TEMPLATES,
    }


def get_system_notification_registry() -> list[dict[str, Any]]:
    return [get_notification_metadata(notification_type) for notification_type in NotificationType]
