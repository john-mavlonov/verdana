from __future__ import annotations

from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.cabinet.routes.subscription_modules import helpers as subscription_helpers, purchase as purchase_routes
from app.config import settings


def _tariff(identifier: int) -> SimpleNamespace:
    return SimpleNamespace(id=identifier)


def test_all_available_tariffs_purchased_uses_available_catalog_ids():
    tariffs = [_tariff(1), _tariff(2)]

    assert purchase_routes._all_available_tariffs_purchased(tariffs, {1}) is False
    assert purchase_routes._all_available_tariffs_purchased(tariffs, {1, 2}) is True


def test_empty_available_catalog_is_not_reported_as_all_purchased():
    assert purchase_routes._all_available_tariffs_purchased([], {1, 2, 3}) is False


def test_changed_promo_catalog_is_compared_by_its_own_ids():
    # A tariff removed from a promo group must not make the smaller visible catalog
    # look fully owned just because the total number of historical purchases is high.
    visible_for_promo_group = [_tariff(2), _tariff(3)]

    assert purchase_routes._all_available_tariffs_purchased(visible_for_promo_group, {1, 2}) is False
    assert purchase_routes._all_available_tariffs_purchased(visible_for_promo_group, {2, 3}) is True


@pytest.mark.asyncio
async def test_unscoped_multi_tariff_api_does_not_select_an_arbitrary_active_row(monkeypatch):
    monkeypatch.setattr(type(settings), 'is_multi_tariff_enabled', lambda self: True)

    result = await subscription_helpers.resolve_subscription(
        db=object(),
        user=SimpleNamespace(id=7),
        subscription_id=None,
    )

    assert result is None


@pytest.mark.asyncio
async def test_unscoped_multi_tariff_purchase_does_not_resolve_existing_row(monkeypatch):
    monkeypatch.setattr(type(settings), 'is_multi_tariff_enabled', lambda self: True)

    async def unexpected_lookup(*args, **kwargs):
        raise AssertionError('unscoped new purchase must not look up an existing target')

    monkeypatch.setattr(purchase_routes, 'get_subscription_by_id_for_user', unexpected_lookup)

    target = await purchase_routes._resolve_tariff_purchase_target(
        db=object(),
        user=SimpleNamespace(id=7),
        tariff=_tariff(3),
        request=SimpleNamespace(subscription_id=None),
    )

    assert target is None


@pytest.mark.asyncio
async def test_explicit_foreign_or_deleted_subscription_is_not_replaced(monkeypatch):
    monkeypatch.setattr(type(settings), 'is_multi_tariff_enabled', lambda self: True)

    async def not_owned(*args, **kwargs):
        return None

    monkeypatch.setattr(purchase_routes, 'get_subscription_by_id_for_user', not_owned)

    with pytest.raises(HTTPException) as error:
        await purchase_routes._resolve_tariff_purchase_target(
            db=object(),
            user=SimpleNamespace(id=7),
            tariff=_tariff(3),
            request=SimpleNamespace(subscription_id=55),
        )

    assert error.value.status_code == 404
