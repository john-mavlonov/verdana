from pathlib import Path

from app.cabinet.routes import branding


async def test_video_url_uses_file_mtime_as_cache_version(monkeypatch, tmp_path: Path) -> None:
    video_path = tmp_path / 'video-background-optimized.mp4'
    video_path.write_bytes(b'video')
    settings_value = {
        'enabled': True,
        'sound': False,
        'overlay_color': '#000000',
        'overlay_opacity': 0,
    }

    async def optimized_video():
        return video_path

    async def video_settings(_db):
        return settings_value

    monkeypatch.setattr(branding, '_ensure_optimized_video_background', optimized_video)
    monkeypatch.setattr(branding, '_video_background_settings', video_settings)

    response = await branding._video_background_response(None)

    assert response.video_url == (
        f'/cabinet/branding/video-background/file?v={video_path.stat().st_mtime_ns}'
    )


async def test_video_file_is_publicly_cached_as_immutable(monkeypatch, tmp_path: Path) -> None:
    video_path = tmp_path / 'video-background-optimized.mp4'
    video_path.write_bytes(b'video')

    async def optimized_video():
        return video_path

    monkeypatch.setattr(branding, '_ensure_optimized_video_background', optimized_video)

    response = await branding.get_video_background_file()

    assert response.headers['cache-control'] == 'public, max-age=31536000, immutable'
    assert response.headers['x-content-type-options'] == 'nosniff'
    assert response.media_type == 'video/mp4'
