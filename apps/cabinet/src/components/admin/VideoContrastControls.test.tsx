// @vitest-environment jsdom
import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VideoBackgroundInfo } from '@/api/branding';
import { VideoContrastControls } from './VideoContrastControls';

const originalVideo: VideoBackgroundInfo = {
  enabled: true,
  sound: false,
  has_video: true,
  video_url: '/video.mp4',
  overlay_color: '#000000',
  overlay_opacity: 25,
  contrast_enabled: false,
  contrast_text: '#FFF4F6',
  contrast_muted: '#E2C7CD',
  contrast_action_bg: '#32151F',
  contrast_action_text: '#FFF4F6',
  contrast_card_bg: '#231117',
  contrast_badge_bg: '#FFE4A3',
  contrast_badge_text: '#352400',
};

afterEach(cleanup);

describe('theme-derived video visibility', () => {
  it('is off by default, enabled on demand, and has no separate color pickers', () => {
    const onUpdate = vi.fn();
    const { container } = render(<VideoContrastControls data={originalVideo} disabled={false} onUpdate={onUpdate} />);
    const toggle = screen.getByRole('switch', { name: 'Включить контрастность поверх видео' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(container.querySelectorAll('input[type="color"]')).toHaveLength(0);
    fireEvent.click(toggle);
    expect(onUpdate).toHaveBeenCalledWith({ contrast_enabled: true });
  });

  it('disables extra styling without touching theme, videos, or old saved colors', () => {
    const onUpdate = vi.fn();
    render(<VideoContrastControls data={{ ...originalVideo, contrast_enabled: true }}
      disabled={false} onUpdate={onUpdate} />);
    fireEvent.click(screen.getByRole('button', { name: /Отключить и вернуть/ }));
    expect(onUpdate).toHaveBeenCalledWith({ contrast_enabled: false });
    expect(Object.keys(onUpdate.mock.calls[0][0])).toEqual(['contrast_enabled']);
  });
});
