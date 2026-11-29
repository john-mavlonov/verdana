import asyncio
import json
import re
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from pydantic import ValidationError
from starlette.datastructures import Headers, UploadFile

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
    assert BrandingNameUpdate(name='Cabinet', font_family='Space Grotesk').font_family == 'Space Grotesk'
    with pytest.raises(ValidationError):
        BrandingNameUpdate(name='Cabinet', font_family='url(https://example.invalid)')


def test_video_background_update_validates_overlay_options() -> None:
    assert VideoBackgroundUpdate(overlay_color='#1a2B3c', overlay_opacity=45).overlay_opacity == 45
    with pytest.raises(ValidationError):
        VideoBackgroundUpdate(overlay_color='red')
    with pytest.raises(ValidationError):
        VideoBackgroundUpdate(overlay_opacity=101)


def test_popular_brand_font_families_are_allowlisted() -> None:
    assert 'Space Grotesk' in branding_routes.BRAND_FONT_FAMILIES
    assert len(branding_routes.BRAND_FONT_FAMILIES) >= 100


def test_every_frontend_display_font_is_accepted_by_the_api() -> None:
    repository_root = Path(__file__).resolve().parents[4]
    frontend_source = (repository_root / 'apps/cabinet/src/utils/brandName.ts').read_text(
        encoding='utf-8'
    )
    match = re.search(
        r'export const GOOGLE_BRAND_FONT_FAMILIES = \[(.*?)\] as const',
        frontend_source,
        re.DOTALL,
    )
    assert match is not None, 'Could not find the frontend display font list'
    frontend_fonts = set(re.findall(r"^\s*'([^']+)'\s*,?$", match.group(1), re.MULTILINE))
    missing_fonts = frontend_fonts - branding_routes.BRAND_FONT_FAMILIES
    assert not missing_fonts, f'API rejects frontend display fonts: {sorted(missing_fonts)}'


async def test_branding_name_and_new_font_are_saved_together(monkeypatch) -> None:
    values: dict[str, str] = {}

    async def get_setting(_db, key):
        return values.get(key)

    async def set_setting(_db, key, value):
        values[key] = value

    monkeypatch.setattr(branding_routes, 'get_setting_value', get_setting)
    monkeypatch.setattr(branding_routes, 'set_setting_value', set_setting)
    monkeypatch.setattr(branding_routes, 'get_logo_path', lambda: None)

    name = '{#B8F2E6}Re{#FFA69E}mna{cyan}wave'
    result = await branding_routes.update_branding_name(
        payload=BrandingNameUpdate(name=name, font_family='Abril Fatface'),
        admin=SimpleNamespace(telegram_id=1),
        db=AsyncMock(),
    )

    assert values[branding_routes.BRANDING_NAME_KEY] == name
    assert values[branding_routes.BRANDING_FONT_KEY] == 'Abril Fatface'
    assert result.name == name
    assert result.font_family == 'Abril Fatface'


async def test_branding_response_reads_shared_font_and_logo_settings(monkeypatch) -> None:
    values = {
        branding_routes.BRANDING_NAME_KEY: '{cyan}Bedolaga',
        branding_routes.BRANDING_FONT_KEY: 'Inter',
        branding_routes.BRANDING_LOGO_ENABLED_KEY: 'false',
    }

    async def get_setting(_db, key):
        return values.get(key)

    monkeypatch.setattr(branding_routes, 'get_setting_value', get_setting)
    monkeypatch.setattr(branding_routes, 'get_logo_path', lambda: None)

    result = await branding_routes.get_branding(db=AsyncMock())

    assert result.name == '{cyan}Bedolaga'
    assert result.logo_letter == 'B'
    assert result.font_family == 'Inter'
    assert result.logo_enabled is False


async def test_logo_url_changes_on_replace_and_after_delete(monkeypatch, tmp_path) -> None:
    monkeypatch.setattr(branding_routes, 'BRANDING_DIR', tmp_path)
    monkeypatch.setattr(branding_routes, 'logo_version', lambda path: 'same-clock' if path else None)
    values: dict[str, str] = {}

    async def get_setting(_db, key):
        return values.get(key)

    async def set_setting(_db, key, value):
        values[key] = value

    monkeypatch.setattr(branding_routes, 'get_setting_value', get_setting)
    monkeypatch.setattr(branding_routes, 'set_setting_value', set_setting)
    admin = SimpleNamespace(telegram_id=1)
    db = AsyncMock()

    async def upload(content: bytes):
        file = UploadFile(BytesIO(content), headers=Headers({'content-type': 'image/png'}))
        return await branding_routes.upload_logo(file=file, admin=admin, db=db)

    first = await upload(b'logo one')
    second = await upload(b'logo two')
    removed = await branding_routes.delete_logo(admin=admin, db=db)
    added_again = await upload(b'logo tri')

    assert first.logo_url.startswith('/cabinet/branding/logo?v=')
    assert not removed.has_custom_logo and removed.logo_url is None
    assert len({first.logo_url, second.logo_url, added_again.logo_url}) == 3
    assert (await branding_routes.get_branding(db=db)).logo_url == added_again.logo_url
    assert (tmp_path / 'logo.png').read_bytes() == b'logo tri'


async def test_video_background_update_persists_shared_settings(monkeypatch) -> None:
    values: dict[str, str] = {}

    async def get_setting(_db, key):
        return values.get(key)

    async def set_setting(_db, key, value):
        values[key] = value

    monkeypatch.setattr(branding_routes, 'get_setting_value', get_setting)
    monkeypatch.setattr(branding_routes, 'set_setting_value', set_setting)
    monkeypatch.setattr(branding_routes, '_video_background_path', lambda: None)
    monkeypatch.setattr(branding_routes, '_source_video_background_path', lambda: None)

    result = await branding_routes.update_video_background(
        payload=VideoBackgroundUpdate(
            enabled=False,
            sound=True,
            overlay_color='#223344',
            overlay_opacity=45,
        ),
        admin=SimpleNamespace(telegram_id=1),
        db=AsyncMock(),
    )

    assert result.enabled is False
    assert result.sound is True
    assert result.overlay_color == '#223344'
    assert result.overlay_opacity == 45
    assert json.loads(values[branding_routes.VIDEO_BACKGROUND_SETTINGS_KEY]) == {
        'enabled': False,
        'sound': True,
        'overlay_color': '#223344',
        'overlay_opacity': 45,
    }


async def test_video_background_optimizer_writes_a_smaller_derivative(monkeypatch, tmp_path) -> None:
    source = tmp_path / 'video-background.mp4'
    await asyncio.to_thread(source.write_bytes, b'original-video-data' * 10)
    monkeypatch.setattr(branding_routes, 'BRANDING_DIR', tmp_path)
    monkeypatch.setattr(branding_routes.shutil, 'which', lambda _name: '/usr/bin/ffmpeg')

    async def create_fake_process(*args, **_kwargs):
        await asyncio.to_thread(Path(args[-1]).write_bytes, b'compressed')
        return SimpleNamespace(
            returncode=0,
            communicate=AsyncMock(return_value=(b'', b'')),
        )

    monkeypatch.setattr(branding_routes.asyncio, 'create_subprocess_exec', create_fake_process)

    result = await branding_routes._ensure_optimized_video_background()

    assert result == tmp_path / branding_routes.VIDEO_BACKGROUND_OPTIMIZED_NAME
    assert result.read_bytes() == b'compressed'
    assert branding_routes._video_background_path() == result
