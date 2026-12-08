from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import UUID

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from app.cabinet.routes.subscription_modules import purchase
from app.cabinet.schemas.subscription import TariffCheckoutRequest
from app.database.models import GuestPurchaseStatus
from app.services.guest_purchase_service import fulfill_purchase


CHECKOUT_ID = '2f39eb9d-71f2-4c5c-9100-32e11e9ab3ef'
QUOTE_ID = '87b375b9-5a2a-450a-a70c-0776cd0ea81e'


def gateway_request(**changes):
    return TariffCheckoutRequest.model_validate(
        {
            'tariff_id': 7,
            'period_days': 30,
            'checkout_id': CHECKOUT_ID,
            'quote_id': QUOTE_ID,
            'payment_mode': 'gateway',
            'payment_method': 'payhot_sberpay',
            **changes,
        }
    )


def test_gateway_checkout_requires_a_bound_quote_and_provider():
    assert gateway_request().payment_mode == 'gateway'
    with pytest.raises(ValidationError):
        TariffCheckoutRequest.model_validate(
            {'tariff_id': 7, 'period_days': 30, 'checkout_id': CHECKOUT_ID, 'payment_mode': 'gateway'}
        )
    with pytest.raises(ValidationError):
        TariffCheckoutRequest.model_validate(
            {
                'tariff_id': 7,
                'period_days': 30,
                'checkout_id': CHECKOUT_ID,
                'quote_id': QUOTE_ID,
                'payment_mode': 'gateway',
            }
        )


def test_gateway_method_must_be_a_configured_method_or_option():
    methods = [
        {
            'id': 'payhot',
            'options': [{'id': 'card'}, {'id': 'sberpay'}],
        },
        {'id': 'telegram_stars', 'options': None},
    ]
    assert purchase._resolve_configured_gateway_method(methods, 'payhot_sberpay') is methods[0]
    assert purchase._resolve_configured_gateway_method(methods, 'telegram_stars') is methods[1]
    assert purchase._resolve_configured_gateway_method(methods, 'payhot_crypto') is None


@pytest.mark.asyncio
async def test_gateway_checkout_rejects_a_stale_quote_before_creating_pending_payment(monkeypatch):
    from app.services import payment_method_config_service, tariff_purchase_quote

    user = SimpleNamespace(id=10, restriction_subscription=False, get_primary_promo_group=lambda: None)
    tariff = SimpleNamespace(
        id=7,
        name='Starter',
        is_active=True,
        is_daily=False,
        is_available_for_promo_group=lambda _group_id: True,
    )
    quote = SimpleNamespace(pricing=SimpleNamespace(final_total=50000, promo_offer_discount=0))
    db = AsyncMock()
    db.scalar.return_value = None
    monkeypatch.setattr('app.database.crud.user.lock_user_for_pricing', AsyncMock(return_value=user))
    monkeypatch.setattr(purchase, 'get_tariff_by_id', AsyncMock(return_value=tariff))
    monkeypatch.setattr(purchase, '_resolve_tariff_purchase_target', AsyncMock(return_value=None))
    monkeypatch.setattr(payment_method_config_service, 'get_enabled_methods_for_user', AsyncMock(return_value=[
        {'id': 'payhot', 'min_amount_kopeks': 100, 'max_amount_kopeks': 1_000_000, 'options': [{'id': 'sberpay'}]},
    ]))
    monkeypatch.setattr(tariff_purchase_quote, 'calculate_purchase_quote', AsyncMock(return_value=quote))
    monkeypatch.setattr(tariff_purchase_quote, 'load_purchase_quote', AsyncMock(return_value={'old': 'quote'}))
    monkeypatch.setattr(tariff_purchase_quote, 'purchase_quote_terms', lambda *_args: {'new': 'quote'})
    monkeypatch.setattr(purchase.settings, 'SALES_MODE', 'tariffs')

    with pytest.raises(HTTPException) as error:
        await purchase._create_gateway_tariff_checkout(
            gateway_request(payment_phone='+79990000000'), user, db
        )

    assert error.value.status_code == 409
    assert error.value.detail == {'code': 'quote_changed'}
    db.add.assert_not_called()


@pytest.mark.asyncio
async def test_guest_tariff_is_not_activated_before_paid_status(monkeypatch):
    pending = SimpleNamespace(
        id=1,
        status=GuestPurchaseStatus.PENDING.value,
        source='cabinet_tariff',
        is_gift=False,
    )
    result = SimpleNamespace(scalars=lambda: SimpleNamespace(first=lambda: pending))
    db = AsyncMock()
    db.execute.return_value = result
    settle = AsyncMock()
    monkeypatch.setattr(purchase, 'settle_tariff_gateway_purchase', settle)

    returned = await fulfill_purchase(db, 'pending-token')

    assert returned is pending
    settle.assert_not_awaited()


@pytest.mark.asyncio
async def test_verified_gateway_settlement_completes_once(monkeypatch):
    intent = SimpleNamespace(
        id=12,
        user_id=10,
        checkout_id=CHECKOUT_ID,
        fingerprint='fingerprint',
        parameters={
            'request': {
                'tariff_id': 7,
                'period_days': 30,
                'checkout_id': CHECKOUT_ID,
                'quote_id': QUOTE_ID,
                'payment_mode': 'gateway',
                'payment_method': 'payhot_sberpay',
            },
            'quote_terms': {'request': {'tariff_id': 7}},
        },
        charged_kopeks=50000,
        payment_method='payhot_sberpay',
        status='pending',
        subscription_id=None,
    )
    purchase_record = SimpleNamespace(
        source='cabinet_tariff',
        is_gift=False,
        idempotency_key=CHECKOUT_ID,
        buyer_user_id=10,
        payment_id='provider-payment-1',
        payment_method='payhot_sberpay',
        amount_kopeks=50000,
        status=GuestPurchaseStatus.PAID.value,
        delivered_at=None,
        user_id=None,
    )
    user = SimpleNamespace(id=10)
    db = AsyncMock()
    db.scalar.return_value = intent
    monkeypatch.setattr(purchase, 'get_user_by_id', AsyncMock(return_value=user))
    process = AsyncMock(return_value={'success': True, 'subscription_id': 55})
    monkeypatch.setattr(purchase, '_process_tariff_purchase', process)

    response = await purchase.settle_tariff_gateway_purchase(db, purchase_record)

    assert response == {'success': True, 'subscription_id': 55}
    process.assert_awaited_once()
    verified = process.await_args.kwargs['verified_payment']
    assert verified['amount_kopeks'] == 50000
    assert verified['provider_payment_id'] == 'provider-payment-1'
    assert purchase_record.status == GuestPurchaseStatus.DELIVERED.value
    assert intent.status == 'pending'
    db.commit.assert_awaited_once()

    intent.status = 'completed'
    process.reset_mock()
    await purchase.settle_tariff_gateway_purchase(db, purchase_record)
    process.assert_not_awaited()


def test_quote_id_type_is_uuid():
    assert isinstance(gateway_request().quote_id, UUID)


@pytest.mark.asyncio
async def test_purchase_tariff_rejects_gateway_mode_in_cabinet(monkeypatch):
    create_gateway = AsyncMock()
    monkeypatch.setattr(purchase, '_create_gateway_tariff_checkout', create_gateway)
    user = SimpleNamespace(id=10)
    db = AsyncMock()

    with pytest.raises(HTTPException) as error:
        await purchase.purchase_tariff(gateway_request(payment_phone='+79990000000'), user=user, db=db)

    assert error.value.status_code == 400
    assert error.value.detail == {'code': 'payment_method_unavailable'}
    create_gateway.assert_not_awaited()
