from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi import UploadFile
from pydantic import ValidationError

from app.cabinet.routes import admin_payment_methods as routes
from app.config import settings
from app.services import payment_method_config_service as service


def config():
    return SimpleNamespace(
        method_id='cispay',
        sort_order=0,
        is_enabled=True,
        display_name=None,
        description=None,
        icon_url='/uploads/payment-icons/0123456789abcdef0123456789abcdef.svg',
        icon_color='#123456',
        sub_options={'card': True, 'sbp': True, 'crypto': False},
        quick_amounts=None,
        min_amount_kopeks=None,
        max_amount_kopeks=None,
        user_type_filter='all',
        first_topup_filter='any',
        promo_group_filter_mode='all',
        allowed_promo_groups=[],
        open_url_direct=False,
        created_at=None,
        updated_at=None,
    )


@pytest.mark.parametrize('endpoint', ['detail', 'list'])
@pytest.mark.parametrize('crypto_enabled', [False, True])
async def test_admin_shows_crypto_even_when_provider_switch_is_off(monkeypatch, crypto_enabled, endpoint):
    monkeypatch.setattr(settings, 'CISPAY_CRYPTO_ENABLED', crypto_enabled)
    monkeypatch.setattr(routes, 'get_config_by_method_id', AsyncMock(return_value=config()))
    monkeypatch.setattr(routes, 'get_all_configs', AsyncMock(return_value=[config()]))
    if endpoint == 'detail':
        result = await routes.get_payment_method('cispay', admin=SimpleNamespace(), db=AsyncMock())
    else:
        result = (await routes.list_payment_methods(admin=SimpleNamespace(), db=AsyncMock()))[0]
    options = {opt.id: opt for opt in result.available_sub_options}
    assert result.icon_url == '/uploads/payment-icons/0123456789abcdef0123456789abcdef.svg'
    assert result.icon_color == '#123456'
    assert set(options) == {'card', 'sbp', 'crypto'}
    assert options['crypto'].is_provider_enabled is crypto_enabled
    assert result.sub_options['crypto'] is False


def test_payment_icon_update_validates_uploaded_asset_path_and_color():
    request = routes.PaymentMethodConfigUpdateRequest(
        icon_url='/uploads/payment-icons/0123456789abcdef0123456789abcdef.svg',
        icon_color='#aBc123',
    )
    assert request.icon_color == '#aBc123'

    with pytest.raises(ValidationError):
        routes.PaymentMethodConfigUpdateRequest(icon_url='https://example.com/icon.svg')
    with pytest.raises(ValidationError):
        routes.PaymentMethodConfigUpdateRequest(icon_color='red')


async def test_payment_icon_upload_saves_sanitized_svg(monkeypatch, tmp_path):
    monkeypatch.setattr(type(routes.settings), 'get_media_upload_path', lambda _self: tmp_path)
    file = UploadFile(
        filename='provider.svg',
        file=BytesIO(b'<svg xmlns="http://www.w3.org/2000/svg"><path d="M1 1h4v4H1z" /></svg>'),
    )

    result = await routes.upload_payment_method_icon(file=file, admin=SimpleNamespace(id=7))

    assert result['icon_url'].startswith('/uploads/payment-icons/')
    saved_path = tmp_path / result['icon_url'].removeprefix('/uploads/')
    assert saved_path.is_file()
    assert b'<path' in saved_path.read_bytes()


async def test_payment_icon_settings_are_saved_to_config(monkeypatch):
    row = config()
    monkeypatch.setattr(service, 'get_config_by_method_id', AsyncMock(return_value=row))
    monkeypatch.setattr(service, 'refresh_display_name_overrides', AsyncMock())

    await service.update_config(
        AsyncMock(),
        'cispay',
        {'icon_url': '/uploads/payment-icons/0123456789abcdef0123456789abcdef.svg', 'icon_color': '#654321'},
    )

    assert row.icon_url == '/uploads/payment-icons/0123456789abcdef0123456789abcdef.svg'
    assert row.icon_color == '#654321'


@pytest.mark.parametrize('crypto_enabled', [False, True])
@pytest.mark.parametrize('cabinet_enabled', [False, True])
async def test_admin_catalog_does_not_enable_customer_checkout(monkeypatch, crypto_enabled, cabinet_enabled):
    monkeypatch.setattr(settings, 'CISPAY_ENABLED', True)
    monkeypatch.setattr(settings, 'CISPAY_SHOP_ID', 'masked-shop')
    monkeypatch.setattr(settings, 'CISPAY_API_KEY', 'synthetic-key')
    monkeypatch.setattr(settings, 'CISPAY_CRYPTO_ENABLED', crypto_enabled)
    row = config()
    row.sub_options['crypto'] = cabinet_enabled
    monkeypatch.setattr(service, 'get_all_configs', AsyncMock(return_value=[row]))
    monkeypatch.setattr(service, 'get_config_by_method_id', AsyncMock(return_value=row))
    methods = await service.get_enabled_methods_for_user(AsyncMock())
    assert methods[0]['icon_url'] == '/uploads/payment-icons/0123456789abcdef0123456789abcdef.svg'
    assert methods[0]['icon_color'] == '#123456'
    ids = {opt['id'] for opt in methods[0]['options']}
    assert ('crypto' in ids) is (crypto_enabled and cabinet_enabled)
    policy = await service.get_cispay_checkout_policy(AsyncMock(), None, 'crypto')
    assert (policy is not None) is (crypto_enabled and cabinet_enabled)
