"""Editable layout and wording of the Telegram main-menu card."""

from __future__ import annotations

from datetime import UTC, datetime
from html import escape
from typing import TYPE_CHECKING

from app.utils.subscription_time import local_days_until
from app.utils.timezone import format_local_datetime


if TYPE_CHECKING:
    from app.database.models import Subscription, Tariff


HEADER = '╔═══ ❖ 𝕍𝔼ℝ𝔻𝔸ℕ𝔸 ═════'
DIVIDER = '╠══════════════'
FOOTER = '╚════════════════════'
EMPTY_ROW = '║'
ROW_PREFIX = '║  '
ROW_ICONS = {'status': '◉', 'tariff': '⌬', 'until': '▦', 'remaining': '◴'}

# Main-menu strings only. The rest of the bot uses its regular locale files.
LABELS = {
    'ru': {
        'none': 'Нет активной подписки',
        'trial': 'Тестовая подписка',
        'active': 'Активная подписка',
        'expired': 'Подписка истекла',
        'disabled': 'Подписка отключена',
        'limited': 'Трафик исчерпан',
        'pending': 'Ожидает активации',
        'unknown': 'Неизвестный статус подписки',
        'tariff': 'Тариф: {name}',
        'until': 'До: {date}',
        'remaining': 'Осталось: {days} дн.',
    },
    'en': {
        'none': 'No active subscription',
        'trial': 'Trial subscription',
        'active': 'Active subscription',
        'expired': 'Subscription expired',
        'disabled': 'Subscription disabled',
        'limited': 'Traffic exhausted',
        'pending': 'Pending activation',
        'unknown': 'Unknown subscription status',
        'tariff': 'Plan: {name}',
        'until': 'Until: {date}',
        'remaining': 'Remaining: {days} d',
    },
    'ua': {
        'none': 'Немає активної підписки',
        'trial': 'Пробна підписка',
        'active': 'Активна підписка',
        'expired': 'Підписка закінчилася',
        'disabled': 'Підписку вимкнено',
        'limited': 'Трафік вичерпано',
        'pending': 'Очікує активації',
        'unknown': 'Невідомий стан підписки',
        'tariff': 'Тариф: {name}',
        'until': 'До: {date}',
        'remaining': 'Залишилося: {days} дн.',
    },
    'zh': {
        'none': '没有有效订阅',
        'trial': '试用订阅',
        'active': '订阅有效',
        'expired': '订阅已到期',
        'disabled': '订阅已停用',
        'limited': '流量已用尽',
        'pending': '等待激活',
        'unknown': '未知的订阅状态',
        'tariff': '套餐：{name}',
        'until': '到期：{date}',
        'remaining': '剩余：{days} 天',
    },
    'fa': {
        'none': 'اشتراک فعالی وجود ندارد',
        'trial': 'اشتراک آزمایشی',
        'active': 'اشتراک فعال',
        'expired': 'اشتراک منقضی شده است',
        'disabled': 'اشتراک غیرفعال است',
        'limited': 'حجم مصرفی تمام شده است',
        'pending': 'در انتظار فعال‌سازی',
        'unknown': 'وضعیت اشتراک نامشخص است',
        'tariff': 'طرح: {name}',
        'until': 'تا: {date}',
        'remaining': 'باقی‌مانده: {days} روز',
    },
}


def subscription_rows(
    subscription: Subscription | None,
    texts,
    tariff: Tariff | None = None,
    *,
    now: datetime | None = None,
) -> list[str]:
    """Return the localized status and available subscription details."""
    language = (getattr(texts, 'language', None) or 'ru').lower().split('-')[0]
    labels = LABELS.get('ua' if language == 'uk' else language, LABELS['ru'])
    if subscription is None or getattr(subscription, 'is_pending_trial', False):
        return [f'{ROW_ICONS["status"]} {escape(labels["none"])}']

    status = (subscription.actual_status or '').lower()
    is_trial = getattr(subscription, 'is_trial', False)
    if status == 'active' and is_trial:
        status = 'trial'
    rows = [f'{ROW_ICONS["status"]} {escape(labels.get(status, labels["unknown"]))}']
    details = []
    if tariff:
        name = ' '.join(tariff.name.splitlines())
        details.append(f'{ROW_ICONS["tariff"]} {escape(labels["tariff"].format(name=name))}')

    end_date = getattr(subscription, 'end_date', None)
    is_daily = getattr(tariff, 'is_daily', False) and not is_trial
    if end_date and not is_daily and status in {'active', 'trial', 'limited', 'expired'}:
        date = format_local_datetime(end_date, '%d.%m.%Y')
        details.append(f'{ROW_ICONS["until"]} {escape(labels["until"].format(date=date))}')
        if status != 'expired':
            days = local_days_until(end_date, now or datetime.now(UTC))
            details.append(f'{ROW_ICONS["remaining"]} {escape(labels["remaining"].format(days=days))}')
    if details:
        rows.extend(['', *details])
    return rows


def render_menu_frame(user_name_html: str, cards: list[list[str]], *, rich: bool = False) -> str:
    """Render the same card in regular Telegram HTML and rich HTML."""
    prefix = ROW_PREFIX.replace(' ', '\u00a0') if rich else ROW_PREFIX
    lines = [HEADER, f'{prefix}{user_name_html}']
    if cards:
        lines.append(DIVIDER)
        for index, card in enumerate(cards):
            lines.append(EMPTY_ROW if index == 0 else DIVIDER)
            lines.extend(f'{prefix}{line}' if line else EMPTY_ROW for line in card)
            lines.append(EMPTY_ROW)
    lines.append(FOOTER)
    return f'<p>{"<br>".join(lines)}</p>' if rich else '\n'.join(lines)
