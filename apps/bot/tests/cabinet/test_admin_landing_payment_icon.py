from io import BytesIO
from types import SimpleNamespace

import pytest
from fastapi import UploadFile
from pydantic import ValidationError

from app.cabinet.routes import admin_landings
from app.cabinet.routes.admin_landings import LandingPaymentMethodInput


def test_landing_payment_method_accepts_icon_color() -> None:
    method = LandingPaymentMethodInput(
        method_id='custom',
        display_name='Custom payment',
        icon_url='/uploads/payment-icons/icon.svg',
        icon_color='#a1B2c3',
    )

    assert method.icon_color == '#a1B2c3'
    assert method.model_dump()['icon_color'] == '#a1B2c3'


async def test_upload_payment_icon_stores_sanitized_asset(monkeypatch, tmp_path) -> None:
    monkeypatch.setattr(
        type(admin_landings.settings),
        'get_media_upload_path',
        lambda _settings: tmp_path,
    )
    upload = UploadFile(
        filename='custom.svg',
        file=BytesIO(
            b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script>'
            b'<path d="M0 0h2v2H0z" fill="#123456" /></svg>'
        ),
    )

    response = await admin_landings.upload_payment_icon(upload, SimpleNamespace(id=7))

    assert response['icon_url'].startswith('/uploads/payment-icons/')
    saved_file = tmp_path / response['icon_url'].removeprefix('/uploads/')
    saved_content = saved_file.read_text(encoding='utf-8')
    assert '<path' in saved_content
    assert '<script' not in saved_content


@pytest.mark.parametrize('color', ['red', 'rgb(1, 2, 3)', '#fff', '#12345678', 'javascript:alert(1)'])
def test_landing_payment_method_rejects_invalid_icon_colors(color: str) -> None:
    with pytest.raises(ValidationError):
        LandingPaymentMethodInput(
            method_id='custom',
            display_name='Custom payment',
            icon_color=color,
        )
