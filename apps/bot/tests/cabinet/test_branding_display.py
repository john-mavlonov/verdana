import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from pydantic import ValidationError

from app.cabinet.routes import branding as branding_routes
from app.cabinet.routes.branding import BrandingNameUpdate, VideoBackgroundUpdate, _brand_letter


def test_brand_letter_ignores_color_markup() -> None:
    assert _brand_letter('{#B8F2E6}Remnawave') == 'R'
    assert _brand_letter('  Bedolaga') == 'B'
    assert _brand_letter('{red}') == 'C'


@pytest.mark.parametrize(
    'name',
    [
        'Bedolaga',
        '{#B8F2E6}Re{#FFA69E}mna{cyan}wave',
        '{rebeccapurple}Cabinet',
        '{#abcd}Cabinet',
    ],
)
def test_brand_name_accepts_plain_text_and_css_color_markers(name: str) -> None:
    assert BrandingNameUpdate(name=name).name == name


@pytest.mark.parametrize('name', ['{not-a-color}Cabinet', '{#12345}Cabinet', '{red;url(x)}Cabinet'])
def test_brand_name_rejects_unsafe_color_markers(name: str) -> None:
    with pytest.raises(ValidationError):
        BrandingNameUpdate(name=name)


def test_brand_name_accepts_only_supported_font_families() -> None:
    assert BrandingNameUpdate(name='Cabinet', font_family='IBM Plex Mono').font_family == 'IBM Plex Mono'
    with pytest.raises(ValidationError):
        BrandingNameUpdate(name='Cabinet', font_family='url(https://example.invalid)')


async def test_branding_response_reads_shared_font_and_logo_settings(monkeypatch) -> None:
    values = {
        branding_routes.BRANDING_NAME_KEY: '{cyan}Bedolaga',
        branding_routes.BRANDING_FONT_KEY: 'Inter',
        branding_routes.BRANDING_LOGO_ENABLED_KEY: 'false',
    }

    async def get_setting(_db, key):
        return values.get(key)

    monkeypatch.setattr(branding_routes, 'get_setting_value', get_setting)
    monkeypatch.setattr(branding_routes, 'has_custom_logo', lambda: False)

    result = await branding_routes.get_branding(db=AsyncMock())

    assert result.name == '{cyan}Bedolaga'
    assert result.logo_letter == 'B'
    assert result.font_family == 'Inter'
    assert result.logo_enabled is False


async def test_video_background_update_persists_shared_settings(monkeypatch) -> None:
    values: dict[str, str] = {}

    async def get_setting(_db, key):
        return values.get(key)

    async def set_setting(_db, key, value):
        values[key] = value

    monkeypatch.setattr(branding_routes, 'get_setting_value', get_setting)
    monkeypatch.setattr(branding_routes, 'set_setting_value', set_setting)
    monkeypatch.setattr(branding_routes, '_video_background_path', lambda: None)

    result = await branding_routes.update_video_background(
        payload=VideoBackgroundUpdate(enabled=False, sound=True),
        admin=SimpleNamespace(telegram_id=1),
        db=AsyncMock(),
    )

    assert result.enabled is False
    assert result.sound is True
    assert json.loads(values[branding_routes.VIDEO_BACKGROUND_SETTINGS_KEY]) == {
        'enabled': False,
        'sound': True,
    }
