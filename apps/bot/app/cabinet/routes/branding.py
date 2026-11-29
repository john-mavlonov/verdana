"""Branding routes for cabinet - logo, project name, and theme colors management."""

import asyncio
import hashlib
import json
import os
import re
import shutil
import uuid
from pathlib import Path
from typing import Literal

import structlog
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.cabinet.auth.email_auth_gate import EMAIL_AUTH_ENABLED_KEY, is_email_auth_enabled
from app.config import settings
from app.database.crud.system_setting import get_setting_value
from app.database.models import SystemSetting, User
from app.services.gift_purchase_service import GIFT_ENABLED_KEY, is_gift_enabled
from app.utils.logo_fingerprint import logo_version

from ..dependencies import get_cabinet_db, get_current_cabinet_user, require_permission
from ..utils import app_icon, brand_monogram, favicon_tile
from ..utils.brand_monogram import monogram_svg


logger = structlog.get_logger(__name__)

router = APIRouter(prefix='/branding', tags=['Branding'])

# Directory for storing branding assets
BRANDING_DIR = Path('data/branding')
LOGO_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.svg']

# Settings keys
BRANDING_NAME_KEY = 'CABINET_BRANDING_NAME'
BRANDING_LOGO_KEY = 'CABINET_BRANDING_LOGO'  # Stores "custom:<version>" or "default"
BRANDING_FONT_KEY = 'CABINET_BRANDING_FONT_FAMILY'
BRANDING_LOGO_ENABLED_KEY = 'CABINET_BRANDING_LOGO_ENABLED'
VIDEO_BACKGROUND_SETTINGS_KEY = 'CABINET_VIDEO_BACKGROUND_SETTINGS'
THEME_COLORS_KEY = 'CABINET_THEME_COLORS'  # Stores JSON with theme colors
ENABLED_THEMES_KEY = 'CABINET_ENABLED_THEMES'  # Stores JSON with enabled themes {"dark": true, "light": false}
ANIMATION_ENABLED_KEY = 'CABINET_ANIMATION_ENABLED'  # Stores "true" or "false"
FULLSCREEN_ENABLED_KEY = 'CABINET_FULLSCREEN_ENABLED'  # Stores "true" or "false"
YANDEX_METRIKA_ID_KEY = 'CABINET_YANDEX_METRIKA_ID'  # Stores counter ID (numeric string)
GOOGLE_ADS_ID_KEY = 'CABINET_GOOGLE_ADS_ID'  # Stores conversion ID (e.g. "AW-123456789")
GOOGLE_ADS_LABEL_KEY = 'CABINET_GOOGLE_ADS_LABEL'  # Stores conversion label (alphanumeric)
LITE_MODE_ENABLED_KEY = 'CABINET_LITE_MODE_ENABLED'  # Stores "true" or "false"
ANIMATION_CONFIG_KEY = 'CABINET_ANIMATION_CONFIG'  # Stores JSON with animation config
TELEGRAM_WIDGET_SIZE_KEY = 'TELEGRAM_WIDGET_SIZE'
TELEGRAM_WIDGET_RADIUS_KEY = 'TELEGRAM_WIDGET_RADIUS'
TELEGRAM_WIDGET_USERPIC_KEY = 'TELEGRAM_WIDGET_USERPIC'
TELEGRAM_WIDGET_REQUEST_ACCESS_KEY = 'TELEGRAM_WIDGET_REQUEST_ACCESS'
TELEGRAM_OIDC_ENABLED_KEY = 'TELEGRAM_OIDC_ENABLED'
TELEGRAM_OIDC_CLIENT_ID_KEY = 'TELEGRAM_OIDC_CLIENT_ID'

# Default animation config
DEFAULT_ANIMATION_CONFIG = {
    'enabled': True,
    'type': 'aurora',
    'settings': {},
    'opacity': 1.0,
    'blur': 0,
    'reducedOnMobile': True,
}

# Allowed image types
ALLOWED_CONTENT_TYPES = {'image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/svg+xml'}
MAX_FILE_SIZE = 5 * 1024 * 1024  # 5MB for larger logos


# ============ Schemas ============


class BrandingResponse(BaseModel):
    """Current branding settings."""

    name: str
    logo_url: str | None = None
    logo_letter: str
    has_custom_logo: bool
    font_family: str = 'inherit'
    logo_enabled: bool = True


class BrandingNameUpdate(BaseModel):
    """Request to update the project name and its display options."""

    name: str
    font_family: str | None = None
    logo_enabled: bool | None = None

    @field_validator('font_family')
    @classmethod
    def validate_font_family(cls, value: str | None) -> str | None:
        if value is None:
            return value
        if value not in BRAND_FONT_FAMILIES:
            raise ValueError('Unsupported font family')
        return value

    @field_validator('name')
    @classmethod
    def validate_name_markup(cls, value: str) -> str:
        for match in re.finditer(r'\{([^{}]+)\}', value):
            color = match.group(1)
            if not (
                re.fullmatch(r'#[0-9a-fA-F]{3}(?:[0-9a-fA-F]|[0-9a-fA-F]{3}|[0-9a-fA-F]{5})?', color)
                or re.fullmatch(r'[A-Za-z]{1,32}', color)
            ):
                raise ValueError('Invalid brand name color')
        return value


BRAND_FONT_FAMILIES = {
    'inherit',
    'Arial',
    'Helvetica',
    'Georgia',
    'Times New Roman',
    'Courier New',
    'Verdana',
    'Tahoma',
    'Trebuchet MS',
    'system-ui',
    'Inter',
    'Roboto',
    'Open Sans',
    'Lato',
    'Montserrat',
    'Manrope',
    'Outfit',
    'IBM Plex Mono',
}
BRAND_FONT_FAMILIES.update(
    {
        'Inter',
        'Roboto',
        'Open Sans',
        'Lato',
        'Montserrat',
        'Poppins',
        'Oswald',
        'Source Sans 3',
        'Noto Sans',
        'Raleway',
        'Ubuntu',
        'Nunito Sans',
        'Merriweather',
        'Playfair Display',
        'Lora',
        'PT Sans',
        'PT Serif',
        'Rubik',
        'Work Sans',
        'DM Sans',
        'Fira Sans',
        'Fira Code',
        'IBM Plex Sans',
        'IBM Plex Serif',
        'IBM Plex Mono',
        'Manrope',
        'Outfit',
        'Space Grotesk',
        'Space Mono',
        'JetBrains Mono',
        'Source Code Pro',
        'Plus Jakarta Sans',
        'Libre Franklin',
        'Libre Baskerville',
        'Source Serif 4',
        'Crimson Pro',
        'EB Garamond',
        'Cormorant Garamond',
        'Bitter',
        'Spectral',
        'Cardo',
        'Arvo',
        'Cabin',
        'Karla',
        'Mulish',
        'Quicksand',
        'Comfortaa',
        'Josefin Sans',
        'Barlow',
        'Barlow Condensed',
        'Archivo',
        'Asap',
        'Assistant',
        'Hind',
        'Heebo',
        'Oxygen',
        'PT Mono',
        'Inconsolata',
        'Red Hat Display',
        'Red Hat Text',
        'Dosis',
        'Titillium Web',
        'Exo 2',
        'Rajdhani',
        'Sora',
        'Urbanist',
        'Albert Sans',
        'Figtree',
        'Onest',
        'Instrument Sans',
        'Geist',
        'Anton',
        'Bebas Neue',
        'Bree Serif',
        'Cairo',
        'Catamaran',
        'Chakra Petch',
        'Cinzel',
        'Dancing Script',
        'DM Mono',
        'DM Serif Display',
        'Domine',
        'Encode Sans',
        'Epilogue',
        'Frank Ruhl Libre',
        'Gabarito',
        'Golos Text',
        'IBM Plex Sans Condensed',
        'Inria Sans',
        'Inter Tight',
        'Kanit',
        'Kumbh Sans',
        'League Spartan',
        'Lexend',
        'M PLUS 1',
        'M PLUS Rounded 1c',
        'Merriweather Sans',
        'Newsreader',
        'Nunito',
        'Overpass',
    }
)

# Keep every display font offered by the cabinet frontend saveable by this API.
BRAND_FONT_FAMILIES.update(
    {
        'Abril Fatface',
        'Alfa Slab One',
        'Archivo Black',
        'Big Shoulders Display',
        'Black Ops One',
        'Bodoni Moda',
        'Bowlby One SC',
        'Bungee',
        'Bungee Hairline',
        'Bungee Inline',
        'Bungee Outline',
        'Bungee Shade',
        'Bungee Spice',
        'Bungee Tint',
        'Chango',
        'Chonburi',
        'Cinzel Decorative',
        'Cormorant SC',
        'Cormorant Unicase',
        'Courgette',
        'Dela Gothic One',
        'DynaPuff',
        'Ewert',
        'Fascinate',
        'Fascinate Inline',
        'Faster One',
        'Fjalla One',
        'Fraunces',
        'Fredoka',
        'Fugaz One',
        'Gloock',
        'Graduate',
        'Grandstander',
        'Great Vibes',
        'Grenze Gotisch',
        'Holtwood One SC',
        'Inknut Antiqua',
        'Italiana',
        'Kaushan Script',
        'Knewave',
        'League Gothic',
        'Lilita One',
        'Limelight',
        'Lobster',
        'Lobster Two',
        'Londrina Outline',
        'Londrina Shadow',
        'Londrina Sketch',
        'Londrina Solid',
        'Luckiest Guy',
        'Major Mono Display',
        'Marcellus',
        'Michroma',
        'Monoton',
        'Montserrat Alternates',
        'MuseoModerno',
        'Neonderthaw',
        'New Rocker',
        'Nosifer',
        'Oi',
        'Oleo Script',
        'Orbitron',
        'Passion One',
        'Permanent Marker',
        'Pirata One',
        'Poiret One',
        'Poller One',
        'Prata',
        'Press Start 2P',
        'Racing Sans One',
        'Rakkas',
        'Righteous',
        'Russo One',
        'Rye',
        'Saira Stencil One',
        'Shrikhand',
        'Six Caps',
        'Slackey',
        'Special Elite',
        'Staatliches',
        'Stardos Stencil',
        'Teko',
        'Titan One',
        'Trade Winds',
        'Truculenta',
        'UnifrakturCook',
        'UnifrakturMaguntia',
        'Yellowtail',
        'Yeseva One',
    }
)


class VideoBackgroundResponse(BaseModel):
    enabled: bool = False
    sound: bool = False
    overlay_color: str = '#000000'
    overlay_opacity: int = Field(default=0, ge=0, le=100)
    # Optional visual layer: disabling it restores unmodified legacy CSS.
    contrast_enabled: bool = False
    contrast_text: str = '#FFF4F6'
    contrast_muted: str = '#E2C7CD'
    contrast_action_bg: str = '#32151F'
    contrast_action_text: str = '#FFF4F6'
    contrast_card_bg: str = '#231117'
    contrast_badge_bg: str = '#FFE4A3'
    contrast_badge_text: str = '#352400'
    has_video: bool = False
    video_url: str | None = None


class VideoBackgroundUpdate(BaseModel):
    enabled: bool | None = None
    sound: bool | None = None
    overlay_color: str | None = None
    overlay_opacity: int | None = Field(default=None, ge=0, le=100, strict=True)
    contrast_enabled: bool | None = None
    contrast_text: str | None = None
    contrast_muted: str | None = None
    contrast_action_bg: str | None = None
    contrast_action_text: str | None = None
    contrast_card_bg: str | None = None
    contrast_badge_bg: str | None = None
    contrast_badge_text: str | None = None

    @field_validator(
        'overlay_color',
        'contrast_text',
        'contrast_muted',
        'contrast_action_bg',
        'contrast_action_text',
        'contrast_card_bg',
        'contrast_badge_bg',
        'contrast_badge_text',
    )
    @classmethod
    def validate_overlay_color(cls, value: str | None) -> str | None:
        if value is not None and not re.fullmatch(r'#[0-9a-fA-F]{6}', value):
            raise ValueError('Overlay color must be a six-digit hex value')
        return value


class ThemeColorsResponse(BaseModel):
    """Theme colors settings."""

    accent: str = '#3b82f6'
    darkBackground: str = '#0a0f1a'
    darkSurface: str = '#0f172a'
    darkText: str = '#f1f5f9'
    darkTextSecondary: str = '#94a3b8'
    lightBackground: str = '#F7E7CE'
    lightSurface: str = '#FEF9F0'
    lightText: str = '#1F1A12'
    lightTextSecondary: str = '#7D6B48'
    success: str = '#22c55e'
    warning: str = '#f59e0b'
    error: str = '#ef4444'


class ThemeColorsUpdate(BaseModel):
    """Request to update theme colors (partial update allowed)."""

    accent: str | None = None
    darkBackground: str | None = None
    darkSurface: str | None = None
    darkText: str | None = None
    darkTextSecondary: str | None = None
    lightBackground: str | None = None
    lightSurface: str | None = None
    lightText: str | None = None
    lightTextSecondary: str | None = None
    success: str | None = None
    warning: str | None = None
    error: str | None = None


class EnabledThemesResponse(BaseModel):
    """Enabled themes settings."""

    dark: bool = True
    light: bool = True


class EnabledThemesUpdate(BaseModel):
    """Request to update enabled themes."""

    dark: bool | None = None
    light: bool | None = None


class AnimationEnabledResponse(BaseModel):
    """Animation enabled setting."""

    enabled: bool = True


class AnimationEnabledUpdate(BaseModel):
    """Request to update animation setting."""

    enabled: bool


ALLOWED_BG_TYPES = (
    'aurora',
    'sparkles',
    'vortex',
    'shooting-stars',
    'background-beams',
    'background-beams-collision',
    'gradient-animation',
    'wavy',
    'background-lines',
    'boxes',
    'meteors',
    'grid',
    'dots',
    'spotlight',
    'ripple',
    'fireflies',
    'snowfall',
    'starfield',
    'matrix-rain',
    'liquid-gradient',
    'constellation',
    'none',
)

MAX_SETTINGS_KEYS = 20
MAX_SETTINGS_VALUE_LEN = 200


def _validate_settings(v: dict) -> dict:
    """Validate settings dict: flat structure, bounded size, no nested objects."""
    if len(v) > MAX_SETTINGS_KEYS:
        raise ValueError(f'Settings must have at most {MAX_SETTINGS_KEYS} keys')
    for key, val in v.items():
        if not isinstance(key, str) or len(key) > 50:
            raise ValueError('Setting keys must be strings under 50 characters')
        if isinstance(val, dict | list):
            raise ValueError('Nested objects/arrays not allowed in settings')
        if isinstance(val, str) and len(val) > MAX_SETTINGS_VALUE_LEN:
            raise ValueError(f'String setting values must be under {MAX_SETTINGS_VALUE_LEN} characters')
    return v


class AnimationConfigResponse(BaseModel):
    """Full animation config."""

    enabled: bool = True
    type: str = 'aurora'
    settings: dict = Field(default_factory=dict)
    opacity: float = Field(default=1.0, ge=0.0, le=1.0)
    blur: float = Field(default=0, ge=0, le=100)
    reducedOnMobile: bool = True


class AnimationConfigUpdate(BaseModel):
    """Request to update animation config (partial update)."""

    enabled: bool | None = None
    type: (
        Literal[
            'aurora',
            'sparkles',
            'vortex',
            'shooting-stars',
            'background-beams',
            'background-beams-collision',
            'gradient-animation',
            'wavy',
            'background-lines',
            'boxes',
            'meteors',
            'grid',
            'dots',
            'spotlight',
            'ripple',
            'fireflies',
            'snowfall',
            'starfield',
            'matrix-rain',
            'liquid-gradient',
            'constellation',
            'none',
        ]
        | None
    ) = None
    settings: dict | None = None
    opacity: float | None = Field(default=None, ge=0.0, le=1.0)
    blur: float | None = Field(default=None, ge=0, le=100)
    reducedOnMobile: bool | None = None

    @field_validator('settings')
    @classmethod
    def validate_settings(cls, v: dict | None) -> dict | None:
        if v is None:
            return v
        return _validate_settings(v)


class FullscreenEnabledResponse(BaseModel):
    """Fullscreen enabled setting."""

    enabled: bool = False


class FullscreenEnabledUpdate(BaseModel):
    """Request to update fullscreen setting."""

    enabled: bool


class EmailAuthEnabledResponse(BaseModel):
    """Email auth enabled setting."""

    enabled: bool = True
    verification_enabled: bool = True


class EmailAuthEnabledUpdate(BaseModel):
    """Request to update email auth setting."""

    enabled: bool


class TelegramWidgetConfigResponse(BaseModel):
    """Public Telegram Login Widget configuration."""

    bot_username: str
    size: Literal['large', 'medium', 'small'] = 'large'
    radius: int = Field(default=8, ge=0, le=20)
    userpic: bool = True
    request_access: bool = True

    # OIDC fields (frontend decides which flow to use)
    oidc_enabled: bool = False
    oidc_client_id: str = ''


class LiteModeEnabledResponse(BaseModel):
    """Lite mode enabled setting."""

    enabled: bool = False


class LiteModeEnabledUpdate(BaseModel):
    """Request to update lite mode setting."""

    enabled: bool


class GiftEnabledResponse(BaseModel):
    """Gift feature enabled setting."""

    enabled: bool = False


class GiftEnabledUpdate(BaseModel):
    """Request to update gift feature setting."""

    enabled: bool


class OfflineConvGoal(BaseModel):
    """Yandex Metrika offline conversion goal descriptor."""

    name: str
    event_id: str
    dedup: str


class AnalyticsCountersResponse(BaseModel):
    """Analytics counter settings."""

    yandex_metrika_id: str = ''
    google_ads_id: str = ''
    google_ads_label: str = ''
    offline_conv_enabled: bool = False
    offline_conv_counter_id: str = ''
    offline_conv_measurement_secret_masked: str = ''
    offline_conv_goals: list[OfflineConvGoal] = []


class AnalyticsCountersUpdate(BaseModel):
    """Request to update analytics counters (partial update allowed)."""

    yandex_metrika_id: str | None = None
    google_ads_id: str | None = None
    google_ads_label: str | None = None


# Default theme colors
DEFAULT_THEME_COLORS = {
    'accent': '#3b82f6',
    'darkBackground': '#0a0f1a',
    'darkSurface': '#0f172a',
    'darkText': '#f1f5f9',
    'darkTextSecondary': '#94a3b8',
    'lightBackground': '#F7E7CE',
    'lightSurface': '#FEF9F0',
    'lightText': '#1F1A12',
    'lightTextSecondary': '#7D6B48',
    'success': '#22c55e',
    'warning': '#f59e0b',
    'error': '#ef4444',
}


# ============ Helper Functions ============


def ensure_branding_dir():
    """Ensure branding directory exists."""
    BRANDING_DIR.mkdir(parents=True, exist_ok=True)


async def set_setting_value(db: AsyncSession, key: str, value: str):
    """Set a setting value in database."""
    result = await db.execute(select(SystemSetting).where(SystemSetting.key == key))
    setting = result.scalar_one_or_none()

    if setting:
        setting.value = value
    else:
        setting = SystemSetting(key=key, value=value)
        db.add(setting)

    await db.commit()


def _visible_brand_name(name: str) -> str:
    return re.sub(r'\{(?:#[0-9a-fA-F]{3}(?:[0-9a-fA-F]|[0-9a-fA-F]{3}|[0-9a-fA-F]{5})?|[A-Za-z]{1,32})\}', '', name)


def _brand_letter(name: str) -> str:
    return _visible_brand_name(name).strip()[:1].upper() or 'C'


async def _branding_response(db: AsyncSession, name: str | None = None) -> BrandingResponse:
    resolved_name = name if name is not None else await _resolve_branding_name(db)
    font_family = await get_setting_value(db, BRANDING_FONT_KEY)
    logo_enabled = await get_setting_value(db, BRANDING_LOGO_ENABLED_KEY)
    version = logo_version(get_logo_path())
    if version:
        logo_setting = await get_setting_value(db, BRANDING_LOGO_KEY)
        if logo_setting and re.fullmatch(r'custom:[a-f0-9]{16}', logo_setting):
            version = f'{version}-{logo_setting.removeprefix("custom:")}'
    return BrandingResponse(
        name=resolved_name,
        logo_url=f'/cabinet/branding/logo?v={version}' if version else None,
        logo_letter=_brand_letter(resolved_name),
        has_custom_logo=version is not None,
        font_family=font_family if font_family in BRAND_FONT_FAMILIES else 'inherit',
        logo_enabled=logo_enabled != 'false',
    )


def get_logo_path() -> Path | None:
    """Get the path to the custom logo file (any supported format)."""
    if not BRANDING_DIR.exists():
        return None

    # Search for logo file with any supported extension
    for ext in LOGO_EXTENSIONS:
        logo_path = BRANDING_DIR / f'logo{ext}'
        if logo_path.is_file():
            return logo_path

    return None


# ============ Routes ============


_LOGO_MEDIA_TYPES = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
}
_LOGO_MAX_AGE_SECONDS = 3600
# Фавикон живёт в <link rel="icon"> кабинета, а Safari перезапрашивает иконку
# редко: кеш короткий, чтобы новый логотип из админки доехал без пересборки.
_FAVICON_MAX_AGE_SECONDS = 300


async def _resolve_branding_name(db: AsyncSession) -> str:
    """Имя из настроек; фолбэк только если оно не задано вовсе (пустая строка — значение)."""
    name = await get_setting_value(db, BRANDING_NAME_KEY)
    if name is None:
        name = getattr(settings, 'CABINET_BRANDING_NAME', None) or os.getenv('VITE_APP_NAME', 'Cabinet')
    return name


def _image_headers(max_age: int) -> dict[str, str]:
    return {
        'Cache-Control': f'public, max-age={max_age}',
        # Одну и ту же картинку браузер запрашивает двумя способами: <link rel="icon">
        # и <img> — без заголовка Origin, fetch() кабинета — с ним. CORS-заголовки
        # появляются только в ответ на Origin, и без Vary кеш отдаёт fetch()
        # ответ от no-cors запроса — браузер блокирует его как CORS-ошибку.
        'Vary': 'Origin',
        # The logo may be an SVG (admin-uploaded). Rendering via <img> never
        # runs SVG scripts, but opening /branding/logo as a top-level document
        # would. Block that XSS surface: nosniff + a sandboxed CSP that forbids
        # script execution. CSP on this image response is ignored when loaded
        # as an <img> subresource, so logo display is unaffected.
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    }


def _logo_file_response(logo_path: Path, *, max_age: int) -> FileResponse:
    media_type = _LOGO_MEDIA_TYPES.get(logo_path.suffix.lower(), 'image/png')
    return FileResponse(logo_path, media_type=media_type, headers=_image_headers(max_age))


@router.get('', response_model=BrandingResponse)
async def get_branding(
    db: AsyncSession = Depends(get_cabinet_db),
):
    """
    Get current branding settings.
    This is a public endpoint - no authentication required.
    """
    return await _branding_response(db)


@router.get('/logo')
async def get_logo():
    """
    Get the custom logo image.
    Returns 404 if no custom logo is set.
    """
    logo_path = get_logo_path()

    if logo_path is None or not await asyncio.to_thread(logo_path.exists):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='No custom logo set')

    return _logo_file_response(logo_path, max_age=_LOGO_MAX_AGE_SECONDS)


async def _logo_favicon_response(logo_path: Path) -> Response:
    """Скруглённая плитка из логотипа (как в шапке кабинета); SVG и нечитаемый файл — как есть."""
    if favicon_tile.is_raster_logo(logo_path):
        try:
            tile = await asyncio.to_thread(favicon_tile.cached_rounded_logo_tile, logo_path)
        except Exception:
            logger.warning(
                'Не удалось скруглить плитку фавикона из логотипа, отдаём файл как есть',
                path=str(logo_path),
                exc_info=True,
            )
        else:
            return Response(content=tile, media_type='image/png', headers=_image_headers(_FAVICON_MAX_AGE_SECONDS))
    return _logo_file_response(logo_path, max_age=_FAVICON_MAX_AGE_SECONDS)


@router.get('/favicon')
async def get_favicon(
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Иконка для <link rel="icon"> кабинета: логотип из админки или монограмма.

    Safari берёт фавикон только при первой загрузке страницы и не замечает
    смену через JS (Chrome и Firefox замечают), поэтому статическая ссылка в
    index.html кабинета ведёт сюда, а не на монограмму сборки. Никогда не 404:
    на месте несуществующей иконки Safari показывает пустоту.

    Монограмма — PNG, не SVG: SVG-фавикон Safari рисует монохромной плиткой с
    буквой, теряя цвета. SVG остаётся запасным ответом, если PNG не отрисовался.
    """
    logo_path = get_logo_path()
    if logo_path is not None and await asyncio.to_thread(logo_path.exists):
        return await _logo_favicon_response(logo_path)

    name = await _resolve_branding_name(db)
    letter = _brand_letter(name)
    headers = _image_headers(_FAVICON_MAX_AGE_SECONDS)
    try:
        png = await asyncio.to_thread(brand_monogram.monogram_png, letter)
    except Exception:
        logger.warning('Не удалось отрисовать PNG-монограмму фавикона, отдаём SVG', name=name, exc_info=True)
        return Response(content=monogram_svg(letter), media_type='image/svg+xml', headers=headers)
    return Response(content=png, media_type='image/png', headers=headers)


# ============ Web app manifest ============
#
# Кабинет строит манифест у себя на canvas и отдаёт его ссылкой data:, вместе с
# иконками. iOS и десктоп так приложение ставят, а Chrome на Android собирает
# WebAPK на серверах Google: те скачивают манифест и иконки по адресам, data:
# им недоступен — и вместо приложения ставится ярлык во вкладке браузера.
# Поэтому манифест и его иконки отдаются здесь, по обычным URL.

_MANIFEST_MAX_AGE_SECONDS = 300
_MANIFEST_BASE_MAX_LENGTH = 200


def _manifest_base_path(base: str | None) -> str:
    """Путь, от которого открывается кабинет: только путь на том же сайте, иначе «/».

    Кабинет передаёт свой BASE_URL; чужой адрес (``https://…``, ``//host``) в
    ``start_url`` уводил бы установленное приложение на другой сайт.
    """
    if (
        not base
        or len(base) > _MANIFEST_BASE_MAX_LENGTH
        or not base.startswith('/')
        or base.startswith('//')
        or '\\' in base
        or any(ch.isspace() or ord(ch) < 0x20 for ch in base)
    ):
        return '/'
    return base if base.endswith('/') else f'{base}/'


async def _resolve_manifest_colors(db: AsyncSession) -> tuple[str, str]:
    """(фон, акцент) для манифеста и иконок из цветов темы кабинета.

    Фон — тёмной темы, если она включена (как по умолчанию у кабинета), иначе светлой.
    """
    colors = dict(DEFAULT_THEME_COLORS)
    colors_json = await get_setting_value(db, THEME_COLORS_KEY)
    if colors_json:
        try:
            stored = json.loads(colors_json)
        except (json.JSONDecodeError, TypeError):
            stored = None
        if isinstance(stored, dict):
            colors.update({key: value for key, value in stored.items() if app_icon.is_hex_color(value)})

    dark_enabled = DEFAULT_ENABLED_THEMES['dark']
    themes_json = await get_setting_value(db, ENABLED_THEMES_KEY)
    if themes_json:
        try:
            themes = json.loads(themes_json)
        except (json.JSONDecodeError, TypeError):
            themes = None
        if isinstance(themes, dict) and isinstance(themes.get('dark'), bool):
            dark_enabled = themes['dark']

    background = colors['darkBackground'] if dark_enabled else colors['lightBackground']
    return background, colors['accent']


def _existing_logo_path() -> Path | None:
    logo_path = get_logo_path()
    return logo_path if logo_path is not None and logo_path.exists() else None


@router.get('/manifest.webmanifest')
async def get_web_manifest(
    base: str = '/',
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Web app manifest кабинета: имя, цвета темы и иконки из брендинга.

    Адреса иконок относительные — разрешаются от адреса самого манифеста, поэтому
    работают при любом префиксе API у инсталляции. ``?v=`` меняется вместе с
    логотипом, именем и цветами: Chrome увидит новый адрес и обновит иконку уже
    установленного приложения.
    """
    raw_name = await _resolve_branding_name(db)
    name = _visible_brand_name(raw_name).strip() or os.getenv('VITE_APP_NAME') or 'Cabinet'
    background, accent = await _resolve_manifest_colors(db)
    logo_path = await asyncio.to_thread(_existing_logo_path)
    letter = _brand_letter(name)
    fingerprint = await asyncio.to_thread(app_icon.logo_fingerprint, logo_path)
    version = hashlib.sha256(
        f'{app_icon.RENDER_REVISION}|{fingerprint}|{letter}|{background}|{accent}'.encode()
    ).hexdigest()[:12]

    icons = [
        {
            'src': f'app-icon/{variant}{size}.png?v={version}',
            'sizes': f'{size}x{size}',
            'type': 'image/png',
            'purpose': purpose,
        }
        for size in app_icon.APP_ICON_SIZES
        for variant, purpose in (('', 'any'), ('maskable/', 'maskable'))
    ]
    start = _manifest_base_path(base)
    manifest = {
        'name': name,
        'short_name': name,
        'start_url': start,
        'scope': start,
        'display': 'standalone',
        'background_color': background,
        'theme_color': background,
        'icons': icons,
    }
    return Response(
        content=json.dumps(manifest, ensure_ascii=False),
        media_type='application/manifest+json',
        headers={
            'Cache-Control': f'public, max-age={_MANIFEST_MAX_AGE_SECONDS}',
            'Vary': 'Origin',
            'X-Content-Type-Options': 'nosniff',
        },
    )


async def _app_icon_response(size: int, *, maskable: bool, db: AsyncSession) -> Response:
    if size not in app_icon.APP_ICON_SIZES:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Unsupported icon size')

    name = await _resolve_branding_name(db)
    background, accent = await _resolve_manifest_colors(db)
    logo_path = await asyncio.to_thread(_existing_logo_path)
    render = {'letter': name, 'size': size, 'maskable': maskable, 'background': background, 'accent': accent}
    try:
        png = await asyncio.to_thread(app_icon.render_app_icon, logo_path=logo_path, **render)
    except Exception:
        if logo_path is None:
            raise
        logger.warning(
            'Не удалось отрисовать иконку приложения из логотипа, отдаём монограмму',
            path=str(logo_path),
            exc_info=True,
        )
        png = await asyncio.to_thread(app_icon.render_app_icon, logo_path=None, **render)
    return Response(content=png, media_type='image/png', headers=_image_headers(_FAVICON_MAX_AGE_SECONDS))


@router.get('/app-icon/{size}.png')
async def get_app_icon(
    size: int,
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Иконка приложения для манифеста: непрозрачный квадрат ``size``×``size``."""
    return await _app_icon_response(size, maskable=False, db=db)


@router.get('/app-icon/maskable/{size}.png')
async def get_maskable_app_icon(
    size: int,
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Maskable-иконка для Android: содержимое в безопасной зоне, края под маску системы."""
    return await _app_icon_response(size, maskable=True, db=db)


@router.get('/bot-logo')
async def get_bot_logo():
    """
    Get the BOT's menu logo (settings.LOGO_FILE, e.g. vpn_logo.png).

    Distinct from /logo (the cabinet WebApp branding logo uploaded via the admin
    UI): this serves the same local file the bot attaches to photo-mode menus, so
    the rich main menu can embed it by public URL (rich media accepts only
    HTTP(S) URLs). Public like /logo. 404 if the file is missing.
    """
    logo_path = Path(settings.LOGO_FILE)

    if not settings.LOGO_FILE or not await asyncio.to_thread(logo_path.is_file):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Bot logo is not configured')

    suffix = logo_path.suffix.lower()
    media_types = {
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.webp': 'image/webp',
    }
    media_type = media_types.get(suffix, 'image/png')

    return FileResponse(
        logo_path,
        media_type=media_type,
        headers={
            'Cache-Control': 'public, max-age=3600',
            'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        },
    )


class BotStartVideoResponse(BaseModel):
    """Состояние видео стартового меню бота."""

    has_video: bool
    file_id: str | None = None


@router.get('/bot-start-video', response_model=BotStartVideoResponse)
async def get_bot_start_video(
    admin: User = Depends(require_permission('settings:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Текущее видео стартового меню бота (Telegram file_id)."""
    from app.services.start_media_service import get_start_video_file_id

    file_id = await get_start_video_file_id(db)
    return BotStartVideoResponse(has_video=bool(file_id), file_id=file_id)


@router.post('/bot-start-video', response_model=BotStartVideoResponse)
async def upload_bot_start_video(
    file: UploadFile = File(...),
    admin: User = Depends(require_permission('settings:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Загружает видео, которое бот прикрепляет к стартовому меню.

    Файл один раз отправляется в Telegram, чтобы получить ``file_id``: дальше
    меню уходит по нему мгновенно и без повторной загрузки (тот же приём, что
    в ``/cabinet/media/upload``). Сам файл у нас не хранится.
    """
    content_type = (file.content_type or '').lower()
    if not content_type.startswith('video/'):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Invalid file type. Expected a video')

    max_bytes = settings.MEDIA_MAX_VIDEO_SIZE_MB * 1024 * 1024
    # Читаем на байт больше лимита — чтобы отличить «ровно лимит» от «больше».
    content = await file.read(max_bytes + 1)
    if not content:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Empty file')
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f'File too large. Maximum size: {settings.MEDIA_MAX_VIDEO_SIZE_MB} MB',
        )

    from aiogram.types import BufferedInputFile

    from app.bot_factory import create_bot
    from app.cabinet.routes.media import _resolve_target_chat_id
    from app.services.start_media_service import set_start_video_file_id

    target_chat_id = _resolve_target_chat_id()
    bot = create_bot()
    try:
        message = await bot.send_video(
            chat_id=target_chat_id,
            video=BufferedInputFile(content, filename=file.filename or 'start_video.mp4'),
            disable_notification=True,
        )
        file_id = message.video.file_id if message.video else None
        # Промежуточное сообщение удаляем — file_id живёт и после удаления.
        try:
            await bot.delete_message(chat_id=target_chat_id, message_id=message.message_id)
        except Exception as delete_error:
            # Не критично: file_id уже получен, видео загружено. Останется лишнее
            # сообщение в служебном чате — это не повод валить загрузку.
            logger.debug(
                'Не удалось удалить промежуточное сообщение с видео',
                message_id=message.message_id,
                error=str(delete_error),
            )
    except HTTPException:
        raise
    except Exception as error:
        logger.error('Не удалось загрузить видео стартового меню в Telegram', error=str(error))
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail='Telegram rejected the video',
        ) from error
    finally:
        await bot.session.close()

    if not file_id:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail='Telegram returned no file_id')

    await set_start_video_file_id(db, file_id)
    logger.info('Видео стартового меню обновлено', admin_id=admin.id)
    return BotStartVideoResponse(has_video=True, file_id=file_id)


@router.delete('/bot-start-video', response_model=BotStartVideoResponse)
async def delete_bot_start_video(
    admin: User = Depends(require_permission('settings:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Убирает видео — меню возвращается к фото-логотипу/тексту."""
    from app.services.start_media_service import set_start_video_file_id

    await set_start_video_file_id(db, None)
    logger.info('Видео стартового меню удалено', admin_id=admin.id)
    return BotStartVideoResponse(has_video=False, file_id=None)


@router.put('/name', response_model=BrandingResponse)
async def update_branding_name(
    payload: BrandingNameUpdate,
    admin: User = Depends(require_permission('settings:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Update the project name. Admin only. Empty name allowed (logo only mode)."""
    name = payload.name.strip() if payload.name else ''

    if len(name) > 50:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Name too long (max 50 characters)')

    await set_setting_value(db, BRANDING_NAME_KEY, name)
    if payload.font_family is not None:
        await set_setting_value(db, BRANDING_FONT_KEY, payload.font_family)
    if payload.logo_enabled is not None:
        await set_setting_value(db, BRANDING_LOGO_ENABLED_KEY, str(payload.logo_enabled).lower())

    logger.info('Admin updated cabinet branding', telegram_id=admin.telegram_id)
    return await _branding_response(db, name)


@router.post('/logo', response_model=BrandingResponse)
async def upload_logo(
    file: UploadFile = File(...),
    admin: User = Depends(require_permission('settings:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Upload a custom logo. Admin only."""
    # Validate content type
    if file.content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail='Invalid file type. Allowed: PNG, JPEG, WebP, SVG'
        )

    # Read file content
    content = await file.read()

    # Validate file size
    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f'File too large. Maximum size: {MAX_FILE_SIZE // 1024 // 1024}MB',
        )

    # Ensure directory exists
    await asyncio.to_thread(ensure_branding_dir)

    # Determine file extension from content type
    ext_map = {
        'image/png': '.png',
        'image/jpeg': '.jpg',
        'image/jpg': '.jpg',
        'image/webp': '.webp',
        'image/svg+xml': '.svg',
    }
    extension = ext_map.get(file.content_type, '.png')

    # Remove old logo files with any extension
    for old_file in await asyncio.to_thread(lambda: list(BRANDING_DIR.glob('logo.*'))):
        await asyncio.to_thread(old_file.unlink)

    # Save new logo
    logo_path = BRANDING_DIR / f'logo{extension}'
    await asyncio.to_thread(logo_path.write_bytes, content)

    # Rapid uploads can share a filesystem timestamp and size.
    version = hashlib.sha256(extension.encode() + content).hexdigest()[:16]
    await set_setting_value(db, BRANDING_LOGO_KEY, f'custom:{version}')

    logger.info('Admin uploaded new logo', telegram_id=admin.telegram_id, logo_path=logo_path)

    return await _branding_response(db)


@router.delete('/logo', response_model=BrandingResponse)
async def delete_logo(
    admin: User = Depends(require_permission('settings:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Delete custom logo and revert to letter. Admin only."""
    # Remove logo files
    for old_file in await asyncio.to_thread(lambda: list(BRANDING_DIR.glob('logo.*'))):
        await asyncio.to_thread(old_file.unlink)

    # Update setting
    await set_setting_value(db, BRANDING_LOGO_KEY, 'default')

    logger.info('Admin deleted custom logo', telegram_id=admin.telegram_id)

    return await _branding_response(db)


# ============ Cabinet Video Background Routes ============


VIDEO_BACKGROUND_TYPES = {
    'video/mp4': ('.mp4', 'video/mp4'),
    'video/webm': ('.webm', 'video/webm'),
    'video/ogg': ('.ogv', 'video/ogg'),
}
VIDEO_BACKGROUND_MEDIA_TYPES = {extension: media_type for extension, media_type in VIDEO_BACKGROUND_TYPES.values()}
MAX_VIDEO_BACKGROUND_SIZE = 100 * 1024 * 1024
VIDEO_BACKGROUND_OPTIMIZED_NAME = 'video-background-optimized.mp4'
_VIDEO_BACKGROUND_OPTIMIZE_LOCK = asyncio.Lock()


def _source_video_background_path() -> Path | None:
    for extension in ('.mp4', '.webm', '.ogv'):
        path = BRANDING_DIR / f'video-background{extension}'
        if path.is_file():
            return path
    return None


def _video_background_path() -> Path | None:
    source = _source_video_background_path()
    optimized = BRANDING_DIR / VIDEO_BACKGROUND_OPTIMIZED_NAME
    if optimized.is_file():
        if source is None:
            return optimized
        try:
            if optimized.stat().st_mtime_ns >= source.stat().st_mtime_ns:
                return optimized
        except OSError:
            pass
    return source


async def _ensure_optimized_video_background() -> Path | None:
    optimized_path = BRANDING_DIR / VIDEO_BACKGROUND_OPTIMIZED_NAME
    current = await asyncio.to_thread(_video_background_path)
    source = await asyncio.to_thread(_source_video_background_path)
    if source is None:
        return current
    if current == optimized_path:
        return current

    ffmpeg = shutil.which('ffmpeg')
    if not ffmpeg:
        return source

    async with _VIDEO_BACKGROUND_OPTIMIZE_LOCK:
        current = await asyncio.to_thread(_video_background_path)
        source = await asyncio.to_thread(_source_video_background_path)
        if source is None:
            return current
        if current == optimized_path:
            return current

        temporary_path = BRANDING_DIR / f'.video-background-{uuid.uuid4().hex}.mp4'
        process: asyncio.subprocess.Process | None = None
        try:
            source_stat = await asyncio.to_thread(source.stat)
            process = await asyncio.create_subprocess_exec(
                ffmpeg,
                '-hide_banner',
                '-loglevel',
                'error',
                '-y',
                '-i',
                str(source),
                '-vf',
                'scale=w=min(iw\\,1280):h=min(ih\\,1280):force_original_aspect_ratio=decrease:force_divisible_by=2,fps=30',
                '-map',
                '0:v:0',
                '-map',
                '0:a:0?',
                '-c:v',
                'libx264',
                '-preset',
                'veryfast',
                '-crf',
                '26',
                '-maxrate',
                '2500k',
                '-bufsize',
                '5000k',
                '-threads',
                '2',
                '-pix_fmt',
                'yuv420p',
                '-c:a',
                'aac',
                '-b:a',
                '96k',
                '-movflags',
                '+faststart',
                str(temporary_path),
                stdout=asyncio.subprocess.DEVNULL,
                stderr=asyncio.subprocess.PIPE,
            )
            try:
                _, stderr = await asyncio.wait_for(process.communicate(), timeout=90)
            except TimeoutError:
                process.kill()
                await process.communicate()
                logger.warning('Cabinet background video optimization timed out')
                return source

            if process.returncode != 0:
                logger.warning(
                    'Cabinet background video optimization failed',
                    error=(stderr or b'').decode('utf-8', errors='replace')[-1000:],
                )
                return source

            temporary_size = await asyncio.to_thread(
                lambda: temporary_path.stat().st_size if temporary_path.is_file() else 0,
            )
            source_size = source_stat.st_size
            current_source_mtime = await asyncio.to_thread(
                lambda: source.stat().st_mtime_ns if source.is_file() else None,
            )
            if temporary_size <= 0 or temporary_size >= source_size or current_source_mtime != source_stat.st_mtime_ns:
                return await asyncio.to_thread(_video_background_path)

            await asyncio.to_thread(os.replace, temporary_path, optimized_path)
            logger.info(
                'Optimized cabinet background video',
                original_size=source_size,
                optimized_size=temporary_size,
            )
            return optimized_path
        except OSError as error:
            logger.warning('Cabinet background video optimization unavailable', error=str(error))
            return source
        finally:
            if temporary_path.exists():
                await asyncio.to_thread(temporary_path.unlink, missing_ok=True)


async def _video_background_settings(db: AsyncSession) -> dict[str, bool | str | int]:
    raw = await get_setting_value(db, VIDEO_BACKGROUND_SETTINGS_KEY)
    try:
        values = json.loads(raw) if raw else {}
        if not isinstance(values, dict):
            values = {}
    except (json.JSONDecodeError, TypeError):
        values = {}

    overlay_color = values.get('overlay_color')
    if not isinstance(overlay_color, str) or not re.fullmatch(r'#[0-9a-fA-F]{6}', overlay_color):
        overlay_color = '#000000'
    overlay_opacity = values.get('overlay_opacity', 0)
    if type(overlay_opacity) is not int or not 0 <= overlay_opacity <= 100:
        overlay_opacity = 0

    # The feature is opt-in. Old JSON records without these keys behave
    # exactly as before, and disabling it does not touch the user's theme.
    defaults = {
        'contrast_text': '#FFF4F6',
        'contrast_muted': '#E2C7CD',
        'contrast_action_bg': '#32151F',
        'contrast_action_text': '#FFF4F6',
        'contrast_card_bg': '#231117',
        'contrast_badge_bg': '#FFE4A3',
        'contrast_badge_text': '#352400',
    }
    contrast_colors = {}
    for key, fallback in defaults.items():
        selected = values.get(key)
        contrast_colors[key] = (
            selected if isinstance(selected, str) and re.fullmatch(r'#[0-9a-fA-F]{6}', selected)
            else fallback
        )
    return {
        'enabled': bool(values.get('enabled', False)),
        'sound': bool(values.get('sound', False)),
        'overlay_color': overlay_color,
        'overlay_opacity': overlay_opacity,
        'contrast_enabled': values.get('contrast_enabled') is True,
        **contrast_colors,
    }


async def _video_background_response(db: AsyncSession) -> VideoBackgroundResponse:
    path = await _ensure_optimized_video_background()
    settings_value = await _video_background_settings(db)
    video_url = None
    if path is not None:
        modified = await asyncio.to_thread(lambda: path.stat().st_mtime_ns)
        video_url = f'/cabinet/branding/video-background/file?v={modified}'
    return VideoBackgroundResponse(
        **settings_value,
        has_video=path is not None,
        video_url=video_url,
    )


@router.get('/video-background', response_model=VideoBackgroundResponse)
async def get_video_background(db: AsyncSession = Depends(get_cabinet_db)):
    """Public video background settings shared by all cabinet users."""
    return await _video_background_response(db)


@router.get('/video-background/file')
async def get_video_background_file():
    """Serve the optimized cabinet video; independent from the Telegram start video."""
    path = await _ensure_optimized_video_background()
    if path is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='No background video set')
    media_type = VIDEO_BACKGROUND_MEDIA_TYPES[path.suffix]
    return FileResponse(
        path,
        media_type=media_type,
        headers={
            'Cache-Control': 'public, max-age=31536000, immutable',
            'X-Content-Type-Options': 'nosniff',
        },
    )


@router.patch('/video-background', response_model=VideoBackgroundResponse)
async def update_video_background(
    payload: VideoBackgroundUpdate,
    admin: User = Depends(require_permission('settings:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
):
    current = await _video_background_settings(db)
    updates = payload.model_dump(exclude_none=True)
    if updates.get('enabled') and await asyncio.to_thread(_video_background_path) is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Upload a background video first')
    current.update(updates)
    await set_setting_value(db, VIDEO_BACKGROUND_SETTINGS_KEY, json.dumps(current))
    logger.info('Admin updated cabinet video background', telegram_id=admin.telegram_id)
    return await _video_background_response(db)


@router.post('/video-background', response_model=VideoBackgroundResponse)
async def upload_video_background(
    file: UploadFile = File(...),
    admin: User = Depends(require_permission('settings:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
):
    file_type = (file.content_type or '').lower()
    type_config = VIDEO_BACKGROUND_TYPES.get(file_type)
    if type_config is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Unsupported video type')

    content = await file.read(MAX_VIDEO_BACKGROUND_SIZE + 1)
    if len(content) > MAX_VIDEO_BACKGROUND_SIZE:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Video exceeds the 100MB limit')

    valid_signature = (
        (file_type == 'video/mp4' and len(content) >= 12 and content[4:8] == b'ftyp')
        or (file_type == 'video/webm' and content.startswith(b'\x1a\x45\xdf\xa3'))
        or (file_type == 'video/ogg' and content.startswith(b'OggS'))
    )
    if not valid_signature:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='The file is not a supported video')

    await asyncio.to_thread(ensure_branding_dir)
    extension, _ = type_config
    video_path = BRANDING_DIR / f'video-background{extension}'
    temporary_path = BRANDING_DIR / f'.video-background{extension}.uploading'
    await asyncio.to_thread(temporary_path.write_bytes, content)
    await asyncio.to_thread(os.replace, temporary_path, video_path)
    for old_file in await asyncio.to_thread(lambda: list(BRANDING_DIR.glob('video-background*'))):
        if old_file != video_path:
            await asyncio.to_thread(old_file.unlink)
    logger.info('Admin uploaded cabinet video background', telegram_id=admin.telegram_id, size=len(content))
    return await _video_background_response(db)


@router.delete('/video-background', response_model=VideoBackgroundResponse)
async def delete_video_background(
    admin: User = Depends(require_permission('settings:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
):
    for old_file in await asyncio.to_thread(lambda: list(BRANDING_DIR.glob('video-background*'))):
        await asyncio.to_thread(old_file.unlink)
    await set_setting_value(
        db,
        VIDEO_BACKGROUND_SETTINGS_KEY,
        json.dumps(
            {
                'enabled': False,
                'sound': False,
                'overlay_color': '#000000',
                'overlay_opacity': 0,
            }
        ),
    )
    logger.info('Admin deleted cabinet video background', telegram_id=admin.telegram_id)
    return await _video_background_response(db)


# ============ Theme Colors Routes ============


def validate_hex_color(color: str) -> bool:
    """Validate hex color format."""
    if not color or not isinstance(color, str):
        return False
    if not color.startswith('#'):
        return False
    hex_part = color[1:]
    if len(hex_part) not in (3, 6):
        return False
    try:
        int(hex_part, 16)
        return True
    except ValueError:
        return False


@router.get('/colors', response_model=ThemeColorsResponse)
async def get_theme_colors(
    db: AsyncSession = Depends(get_cabinet_db),
):
    """
    Get current theme colors.
    This is a public endpoint - no authentication required.
    """
    colors_json = await get_setting_value(db, THEME_COLORS_KEY)

    if colors_json:
        try:
            colors = json.loads(colors_json)
            # Merge with defaults to ensure all fields exist
            merged = {**DEFAULT_THEME_COLORS, **colors}
            return ThemeColorsResponse(**merged)
        except (json.JSONDecodeError, TypeError):
            pass

    return ThemeColorsResponse(**DEFAULT_THEME_COLORS)


@router.patch('/colors', response_model=ThemeColorsResponse)
async def update_theme_colors(
    payload: ThemeColorsUpdate,
    admin: User = Depends(require_permission('settings:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Update theme colors. Admin only. Partial update supported."""
    # Get current colors
    colors_json = await get_setting_value(db, THEME_COLORS_KEY)
    current_colors = DEFAULT_THEME_COLORS.copy()

    if colors_json:
        try:
            current_colors.update(json.loads(colors_json))
        except (json.JSONDecodeError, TypeError):
            pass

    # Update with new values (only non-None fields)
    update_data = payload.model_dump(exclude_none=True)

    # Validate hex colors
    for key, value in update_data.items():
        if not validate_hex_color(value):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f'Invalid hex color for {key}: {value}')

    current_colors.update(update_data)

    # Save to database
    await set_setting_value(db, THEME_COLORS_KEY, json.dumps(current_colors))

    logger.info('Admin updated theme colors', telegram_id=admin.telegram_id, value=list(update_data.keys()))

    return ThemeColorsResponse(**current_colors)


@router.post('/colors/reset', response_model=ThemeColorsResponse)
async def reset_theme_colors(
    admin: User = Depends(require_permission('settings:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Reset theme colors to defaults. Admin only."""
    # Save default colors
    await set_setting_value(db, THEME_COLORS_KEY, json.dumps(DEFAULT_THEME_COLORS))

    logger.info('Admin reset theme colors to defaults', telegram_id=admin.telegram_id)

    return ThemeColorsResponse(**DEFAULT_THEME_COLORS)


# ============ Enabled Themes Routes ============

DEFAULT_ENABLED_THEMES = {'dark': True, 'light': True}


@router.get('/themes', response_model=EnabledThemesResponse)
async def get_enabled_themes(
    db: AsyncSession = Depends(get_cabinet_db),
):
    """
    Get which themes are enabled.
    This is a public endpoint - no authentication required.
    """
    themes_json = await get_setting_value(db, ENABLED_THEMES_KEY)

    if themes_json:
        try:
            themes = json.loads(themes_json)
            return EnabledThemesResponse(**themes)
        except (json.JSONDecodeError, TypeError):
            pass

    return EnabledThemesResponse(**DEFAULT_ENABLED_THEMES)


@router.patch('/themes', response_model=EnabledThemesResponse)
async def update_enabled_themes(
    payload: EnabledThemesUpdate,
    admin: User = Depends(require_permission('settings:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Update which themes are enabled. Admin only. At least one theme must be enabled."""
    # Get current settings
    themes_json = await get_setting_value(db, ENABLED_THEMES_KEY)
    current_themes = DEFAULT_ENABLED_THEMES.copy()

    if themes_json:
        try:
            current_themes.update(json.loads(themes_json))
        except (json.JSONDecodeError, TypeError):
            pass

    # Update with new values
    update_data = payload.model_dump(exclude_none=True)
    current_themes.update(update_data)

    # Ensure at least one theme is enabled
    if not current_themes.get('dark') and not current_themes.get('light'):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='At least one theme must be enabled')

    # Save to database
    await set_setting_value(db, ENABLED_THEMES_KEY, json.dumps(current_themes))

    logger.info('Admin updated enabled themes', telegram_id=admin.telegram_id, current_themes=current_themes)

    return EnabledThemesResponse(**current_themes)


# ============ Animation Routes ============


@router.get('/animation', response_model=AnimationEnabledResponse)
async def get_animation_enabled(
    db: AsyncSession = Depends(get_cabinet_db),
):
    """
    Get animation enabled setting.
    This is a public endpoint - no authentication required.
    """
    animation_value = await get_setting_value(db, ANIMATION_ENABLED_KEY)

    if animation_value is not None:
        enabled = animation_value.lower() == 'true'
        return AnimationEnabledResponse(enabled=enabled)

    # Default: enabled
    return AnimationEnabledResponse(enabled=True)


@router.patch('/animation', response_model=AnimationEnabledResponse)
async def update_animation_enabled(
    payload: AnimationEnabledUpdate,
    admin: User = Depends(require_permission('settings:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Update animation enabled setting. Admin only."""
    await set_setting_value(db, ANIMATION_ENABLED_KEY, str(payload.enabled).lower())

    logger.info('Admin set animation enabled', telegram_id=admin.telegram_id, enabled=payload.enabled)

    return AnimationEnabledResponse(enabled=payload.enabled)


# ============ Animation Config Routes (new JSON-based) ============


@router.get('/animation-config', response_model=AnimationConfigResponse)
async def get_animation_config(
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Get full animation config. Public endpoint."""
    config_value = await get_setting_value(db, ANIMATION_CONFIG_KEY)

    if config_value is not None:
        try:
            config = json.loads(config_value)
            return AnimationConfigResponse(**config)
        except (json.JSONDecodeError, TypeError):
            pass

    # Auto-migrate from old ANIMATION_ENABLED_KEY
    old_value = await get_setting_value(db, ANIMATION_ENABLED_KEY)
    if old_value is not None:
        config = {**DEFAULT_ANIMATION_CONFIG, 'enabled': old_value.lower() == 'true'}
        await set_setting_value(db, ANIMATION_CONFIG_KEY, json.dumps(config))
        return AnimationConfigResponse(**config)

    return AnimationConfigResponse(**DEFAULT_ANIMATION_CONFIG)


@router.patch('/animation-config', response_model=AnimationConfigResponse)
async def update_animation_config(
    payload: AnimationConfigUpdate,
    admin: User = Depends(require_permission('settings:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Update animation config (partial update). Admin only."""
    # Get current config
    config_value = await get_setting_value(db, ANIMATION_CONFIG_KEY)
    if config_value:
        try:
            current = json.loads(config_value)
        except (json.JSONDecodeError, TypeError):
            current = dict(DEFAULT_ANIMATION_CONFIG)
    else:
        current = dict(DEFAULT_ANIMATION_CONFIG)

    # Merge only provided fields
    update_data = payload.model_dump(exclude_none=True)
    current.update(update_data)

    await set_setting_value(db, ANIMATION_CONFIG_KEY, json.dumps(current))

    # Also sync old key for backwards compat
    await set_setting_value(db, ANIMATION_ENABLED_KEY, str(current.get('enabled', True)).lower())

    logger.info(
        'Admin updated animation config',
        telegram_id=admin.telegram_id,
        type=current.get('type'),
        enabled=current.get('enabled'),
    )

    return AnimationConfigResponse(**current)


# ============ Fullscreen Routes ============


@router.get('/fullscreen', response_model=FullscreenEnabledResponse)
async def get_fullscreen_enabled(
    db: AsyncSession = Depends(get_cabinet_db),
):
    """
    Get fullscreen enabled setting.
    This is a public endpoint - no authentication required.
    """
    fullscreen_value = await get_setting_value(db, FULLSCREEN_ENABLED_KEY)

    if fullscreen_value is not None:
        enabled = fullscreen_value.lower() == 'true'
        return FullscreenEnabledResponse(enabled=enabled)

    # Default: disabled
    return FullscreenEnabledResponse(enabled=False)


@router.patch('/fullscreen', response_model=FullscreenEnabledResponse)
async def update_fullscreen_enabled(
    payload: FullscreenEnabledUpdate,
    admin: User = Depends(require_permission('settings:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Update fullscreen enabled setting. Admin only."""
    await set_setting_value(db, FULLSCREEN_ENABLED_KEY, str(payload.enabled).lower())

    logger.info('Admin set fullscreen enabled', telegram_id=admin.telegram_id, enabled=payload.enabled)

    return FullscreenEnabledResponse(enabled=payload.enabled)


# ============ Email Auth Routes ============


@router.get('/email-auth', response_model=EmailAuthEnabledResponse)
async def get_email_auth_enabled(
    db: AsyncSession = Depends(get_cabinet_db),
):
    """
    Get email auth enabled setting.
    This is a public endpoint - no authentication required.
    Тот же резолвер, что гейтит email-роуты: кнопка и API не расходятся.
    """
    return EmailAuthEnabledResponse(
        enabled=await is_email_auth_enabled(db),
        verification_enabled=settings.is_cabinet_email_verification_enabled(),
    )


@router.patch('/email-auth', response_model=EmailAuthEnabledResponse)
async def update_email_auth_enabled(
    payload: EmailAuthEnabledUpdate,
    admin: User = Depends(require_permission('settings:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Update email auth enabled setting. Admin only."""
    await set_setting_value(db, EMAIL_AUTH_ENABLED_KEY, str(payload.enabled).lower())

    logger.info('Admin set email auth enabled', telegram_id=admin.telegram_id, enabled=payload.enabled)

    return EmailAuthEnabledResponse(
        enabled=payload.enabled,
        verification_enabled=settings.is_cabinet_email_verification_enabled(),
    )


# ============ Telegram Widget Config Routes ============


@router.get('/telegram-widget', response_model=TelegramWidgetConfigResponse)
async def get_telegram_widget_config(
    db: AsyncSession = Depends(get_cabinet_db),
):
    """
    Get Telegram Login Widget configuration.
    This is a public endpoint - no authentication required.
    Returns widget display settings and bot username for the login page.
    """
    bot_username = settings.BOT_USERNAME or ''

    size_val = await get_setting_value(db, TELEGRAM_WIDGET_SIZE_KEY)
    radius_val = await get_setting_value(db, TELEGRAM_WIDGET_RADIUS_KEY)
    userpic_val = await get_setting_value(db, TELEGRAM_WIDGET_USERPIC_KEY)
    request_access_val = await get_setting_value(db, TELEGRAM_WIDGET_REQUEST_ACCESS_KEY)

    oidc_enabled_val = await get_setting_value(db, TELEGRAM_OIDC_ENABLED_KEY)
    oidc_client_id_val = await get_setting_value(db, TELEGRAM_OIDC_CLIENT_ID_KEY)
    oidc_client_id = oidc_client_id_val or settings.TELEGRAM_OIDC_CLIENT_ID
    oidc_enabled = (
        oidc_enabled_val.lower() == 'true' if oidc_enabled_val is not None else settings.TELEGRAM_OIDC_ENABLED
    ) and bool(oidc_client_id)

    return TelegramWidgetConfigResponse(
        bot_username=bot_username,
        size=size_val if size_val in ('large', 'medium', 'small') else settings.TELEGRAM_WIDGET_SIZE,
        radius=max(0, min(int(radius_val), 20))
        if radius_val and radius_val.isdigit()
        else settings.TELEGRAM_WIDGET_RADIUS,
        userpic=userpic_val.lower() == 'true' if userpic_val is not None else settings.TELEGRAM_WIDGET_USERPIC,
        request_access=request_access_val.lower() == 'true'
        if request_access_val is not None
        else settings.TELEGRAM_WIDGET_REQUEST_ACCESS,
        oidc_enabled=oidc_enabled,
        oidc_client_id=oidc_client_id if oidc_enabled else '',
    )


# ============ Analytics Counters Routes ============


@router.get('/analytics', response_model=AnalyticsCountersResponse)
async def get_analytics_counters(
    db: AsyncSession = Depends(get_cabinet_db),
):
    """
    Get analytics counter settings.
    This is a public endpoint - no authentication required.
    """
    yandex_id = await get_setting_value(db, YANDEX_METRIKA_ID_KEY) or ''
    google_id = await get_setting_value(db, GOOGLE_ADS_ID_KEY) or ''
    google_label = await get_setting_value(db, GOOGLE_ADS_LABEL_KEY) or ''

    # Yandex Metrika offline conversions snapshot from Settings
    oc_enabled = bool(getattr(settings, 'YANDEX_OFFLINE_CONV_ENABLED', False))
    oc_counter = str(getattr(settings, 'YANDEX_OFFLINE_CONV_COUNTER_ID', '') or '')
    oc_secret = str(getattr(settings, 'YANDEX_OFFLINE_CONV_MEASUREMENT_SECRET', '') or '')
    oc_secret_masked = ('*' * 8 + oc_secret[-4:]) if len(oc_secret) > 4 else ('***' if oc_secret else '')
    oc_goals: list[OfflineConvGoal] = []
    if oc_enabled:
        oc_goals = [
            OfflineConvGoal(name='Registration', event_id='registration', dedup='user_id'),
            OfflineConvGoal(name='Trial', event_id='trial-add', dedup='user_id'),
            OfflineConvGoal(name='Purchase', event_id='purchase', dedup='order_id'),
        ]

    return AnalyticsCountersResponse(
        yandex_metrika_id=yandex_id,
        google_ads_id=google_id,
        google_ads_label=google_label,
        offline_conv_enabled=oc_enabled,
        offline_conv_counter_id=oc_counter,
        offline_conv_measurement_secret_masked=oc_secret_masked,
        offline_conv_goals=oc_goals,
    )


@router.patch('/analytics', response_model=AnalyticsCountersResponse)
async def update_analytics_counters(
    payload: AnalyticsCountersUpdate,
    admin: User = Depends(require_permission('settings:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Update analytics counter settings. Admin only. Partial update supported."""
    if payload.yandex_metrika_id is not None:
        value = payload.yandex_metrika_id.strip()
        if value and not value.isdigit():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail='Yandex Metrika counter ID must be numeric',
            )
        await set_setting_value(db, YANDEX_METRIKA_ID_KEY, value)

    if payload.google_ads_id is not None:
        value = payload.google_ads_id.strip()
        if value and not value.startswith('AW-'):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail='Google Ads conversion ID must start with AW-',
            )
        await set_setting_value(db, GOOGLE_ADS_ID_KEY, value)

    if payload.google_ads_label is not None:
        await set_setting_value(db, GOOGLE_ADS_LABEL_KEY, payload.google_ads_label.strip())

    logger.info('Admin updated analytics counters', telegram_id=admin.telegram_id)

    # Return current state
    yandex_id = await get_setting_value(db, YANDEX_METRIKA_ID_KEY) or ''
    google_id = await get_setting_value(db, GOOGLE_ADS_ID_KEY) or ''
    google_label = await get_setting_value(db, GOOGLE_ADS_LABEL_KEY) or ''

    oc_enabled = bool(getattr(settings, 'YANDEX_OFFLINE_CONV_ENABLED', False))
    oc_counter = str(getattr(settings, 'YANDEX_OFFLINE_CONV_COUNTER_ID', '') or '')
    oc_secret = str(getattr(settings, 'YANDEX_OFFLINE_CONV_MEASUREMENT_SECRET', '') or '')
    oc_secret_masked = ('*' * 8 + oc_secret[-4:]) if len(oc_secret) > 4 else ('***' if oc_secret else '')
    oc_goals: list[OfflineConvGoal] = []
    if oc_enabled:
        oc_goals = [
            OfflineConvGoal(name='Registration', event_id='registration', dedup='user_id'),
            OfflineConvGoal(name='Trial', event_id='trial-add', dedup='user_id'),
            OfflineConvGoal(name='Purchase', event_id='purchase', dedup='order_id'),
        ]

    return AnalyticsCountersResponse(
        yandex_metrika_id=yandex_id,
        google_ads_id=google_id,
        google_ads_label=google_label,
        offline_conv_enabled=oc_enabled,
        offline_conv_counter_id=oc_counter,
        offline_conv_measurement_secret_masked=oc_secret_masked,
        offline_conv_goals=oc_goals,
    )


# ============ Yandex CID Sync ============


class YandexCidRequest(BaseModel):
    cid: str = Field(max_length=128, pattern=r'^[A-Za-z0-9._:-]{4,128}$')


@router.post('/analytics/yandex-cid', status_code=204)
async def store_yandex_cid(
    body: YandexCidRequest,
    user: User = Depends(get_current_cabinet_user),
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Store Yandex Metrika ClientID for the authenticated cabinet user."""
    try:
        from app.services import yandex_offline_conv_service as yandex_conv

        await yandex_conv.store_cid(db, user.id, body.cid, source='cabinet')
        await db.commit()
    except Exception as exc:
        logger.warning('Failed to store yandex_cid', user_id=user.id, exc=str(exc))
        try:
            await db.rollback()
        except Exception:
            pass


# ============ Lite Mode Routes ============


@router.get('/lite-mode', response_model=LiteModeEnabledResponse)
async def get_lite_mode_enabled(
    db: AsyncSession = Depends(get_cabinet_db),
):
    """
    Get lite mode enabled setting.
    This is a public endpoint - no authentication required.
    When enabled, shows simplified dashboard with minimal features.
    """
    lite_mode_value = await get_setting_value(db, LITE_MODE_ENABLED_KEY)

    if lite_mode_value is not None:
        enabled = lite_mode_value.lower() == 'true'
        return LiteModeEnabledResponse(enabled=enabled)

    # Default: disabled
    return LiteModeEnabledResponse(enabled=False)


@router.patch('/lite-mode', response_model=LiteModeEnabledResponse)
async def update_lite_mode_enabled(
    payload: LiteModeEnabledUpdate,
    admin: User = Depends(require_permission('settings:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Update lite mode enabled setting. Admin only."""
    await set_setting_value(db, LITE_MODE_ENABLED_KEY, str(payload.enabled).lower())

    logger.info('Admin set lite mode enabled', telegram_id=admin.telegram_id, enabled=payload.enabled)

    return LiteModeEnabledResponse(enabled=payload.enabled)


# ============ Gift Feature Routes ============


@router.get('/gift-enabled', response_model=GiftEnabledResponse)
async def get_gift_enabled(
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Get gift feature enabled setting. Public endpoint."""
    enabled = await is_gift_enabled(db)
    return GiftEnabledResponse(enabled=enabled)


@router.patch('/gift-enabled', response_model=GiftEnabledResponse)
async def update_gift_enabled(
    payload: GiftEnabledUpdate,
    admin: User = Depends(require_permission('settings:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Update gift feature enabled setting. Admin only."""
    await set_setting_value(db, GIFT_ENABLED_KEY, str(payload.enabled).lower())
    logger.info('Admin set gift enabled', telegram_id=admin.telegram_id, enabled=payload.enabled)
    return GiftEnabledResponse(enabled=payload.enabled)


# ============ Legal Footer Routes (custom patch) ============

FOOTER_ENABLED_KEY = 'CABINET_FOOTER_ENABLED'  # Stores "true" or "false"


class FooterEnabledResponse(BaseModel):
    """Legal footer enabled setting."""

    enabled: bool = True


class FooterEnabledUpdate(BaseModel):
    """Request to update legal footer setting."""

    enabled: bool


@router.get('/footer-enabled', response_model=FooterEnabledResponse)
async def get_footer_enabled(
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Get legal footer enabled setting. Public endpoint - no authentication required."""
    value = await get_setting_value(db, FOOTER_ENABLED_KEY)
    if value is not None:
        return FooterEnabledResponse(enabled=value.lower() == 'true')
    return FooterEnabledResponse(enabled=True)


@router.patch('/footer-enabled', response_model=FooterEnabledResponse)
async def update_footer_enabled(
    payload: FooterEnabledUpdate,
    admin: User = Depends(require_permission('settings:edit')),
    db: AsyncSession = Depends(get_cabinet_db),
):
    """Update legal footer enabled setting. Admin only."""
    await set_setting_value(db, FOOTER_ENABLED_KEY, str(payload.enabled).lower())
    logger.info('Admin set footer enabled', telegram_id=admin.telegram_id, enabled=payload.enabled)
    return FooterEnabledResponse(enabled=payload.enabled)
