from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from app.localization.main_menu import LABELS, render_menu_frame, subscription_rows
from tests.fixtures.local_day import reset_local_timezone_cache, use_timezone  # noqa: F401


NOW = datetime(2026, 11, 21, 11, 21, tzinfo=UTC)


def make_subscription(end_date, *, status='active', is_trial=True):
    return SimpleNamespace(actual_status=status, is_trial=is_trial, end_date=end_date)


@pytest.fixture(autouse=True)
def operator_timezone(monkeypatch, reset_local_timezone_cache):
    use_timezone(monkeypatch, 'Europe/Moscow')


def test_trial_menu_matches_requested_layout():
    sub = make_subscription(datetime(2026, 11, 23, 11, 17, tzinfo=UTC))
    tariff = SimpleNamespace(name='START', is_daily=False)
    frame = render_menu_frame('John', [subscription_rows(sub, SimpleNamespace(language='ru'), tariff, now=NOW)])

    assert frame == (
        '╔═══ ❖ 𝕍𝔼ℝ𝔻𝔸ℕ𝔸 ═════\n'
        '║  John\n'
        '╠══════════════\n'
        '║\n'
        '║  ◉ Тестовая подписка\n'
        '║\n'
        '║  ⌬ Тариф: START\n'
        '║  ▦ До: 23.11.2026\n'
        '║  ◴ Осталось: 2 дн.\n'
        '║\n'
        '╚════════════════════'
    )


@pytest.mark.parametrize(
    ('end_date', 'expected_days'),
    [
        (datetime(2026, 11, 21, 20, 0, tzinfo=UTC), 0),
        (datetime(2026, 11, 21, 22, 0, tzinfo=UTC), 1),
    ],
)
def test_remaining_uses_calendar_days_in_operator_timezone(end_date, expected_days):
    sub = make_subscription(end_date, is_trial=False)
    rows = subscription_rows(sub, SimpleNamespace(language='ru'), now=NOW)

    assert f'◴ Осталось: {expected_days} дн.' in rows


@pytest.mark.parametrize('language', list(LABELS))
def test_empty_menu_uses_the_selected_locale(language):
    rows = subscription_rows(None, SimpleNamespace(language=language))

    assert rows == [f'◉ {LABELS[language]["none"]}']


def test_tariff_html_is_escaped_and_expired_subscription_has_no_remaining_row():
    sub = make_subscription(datetime(2026, 11, 20, 11, 17, tzinfo=UTC), status='expired')
    rows = subscription_rows(sub, SimpleNamespace(language='en'), SimpleNamespace(name='A<b> & B'), now=NOW)

    assert rows == ['◉ Subscription expired', '', '⌬ Plan: A&lt;b&gt; &amp; B', '▦ Until: 20.11.2026']


@pytest.mark.asyncio
async def test_classic_menu_keeps_hints_and_random_text_after_the_frame(monkeypatch):
    from app.handlers import menu
    from app.localization.texts import get_texts

    monkeypatch.setattr(type(menu.settings), 'is_multi_tariff_enabled', lambda self: False)
    monkeypatch.setattr(menu, 'build_promo_offer_hint', AsyncMock(return_value='Промо'))
    monkeypatch.setattr(menu, 'build_test_access_hint', AsyncMock(return_value='Тестовый доступ'))
    monkeypatch.setattr(menu, 'get_random_active_message', AsyncMock(return_value='Сообщение'))
    user = SimpleNamespace(full_name='Выберите действие: <John>', subscription=None)

    body = await menu.get_main_menu_text(user, get_texts('ru'), AsyncMock())

    assert '║  Выберите действие: &lt;John&gt;' in body
    assert body.index('╚') < body.index('Промо') < body.index('Тестовый доступ') < body.index('Сообщение')
    assert body.endswith('Выберите действие:')
