"""Video contrast must never change existing installs unless opted in."""
from __future__ import annotations

import json

import pytest
from pydantic import ValidationError

from app.cabinet.routes import branding


@pytest.mark.asyncio
async def test_old_video_config_keeps_contrast_disabled(monkeypatch: pytest.MonkeyPatch) -> None:
    async def fake_value(db, key):
        return json.dumps({'enabled': True, 'overlay_color': '#000000', 'overlay_opacity': 35})
    monkeypatch.setattr(branding, 'get_setting_value', fake_value)
    result = await branding._video_background_settings(None)
    assert result['contrast_enabled'] is False
    assert result['overlay_opacity'] == 35
    assert result['contrast_text'] == '#FFF4F6'


@pytest.mark.asyncio
async def test_contrast_colors_and_off_switch_round_trip(monkeypatch: pytest.MonkeyPatch) -> None:
    async def fake_value(db, key):
        return json.dumps({'enabled': True, 'contrast_enabled': True, 'contrast_text': '#ABCDEF'})
    monkeypatch.setattr(branding, 'get_setting_value', fake_value)
    result = await branding._video_background_settings(None)
    assert result['contrast_enabled'] is True
    assert result['contrast_text'] == '#ABCDEF'
    assert branding.VideoBackgroundUpdate(contrast_enabled=False).contrast_enabled is False


def test_reject_invalid_contrast_color() -> None:
    with pytest.raises(ValidationError):
        branding.VideoBackgroundUpdate(contrast_action_text='red')
