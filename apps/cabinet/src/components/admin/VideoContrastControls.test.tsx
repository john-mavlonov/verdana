// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { VideoBackgroundInfo } from '@/api/branding';
import { DEFAULT_VIDEO_CONTRAST, VideoContrastControls } from './VideoContrastControls';

const originalVideo: VideoBackgroundInfo = {
  enabled: true,
  sound: false,
  has_video: true,
  video_url: '/video.mp4',
  overlay_color: '#000000',
  overlay_opacity: 25,
  contrast_enabled: false,
  ...DEFAULT_VIDEO_CONTRAST,
};

describe('reversible video contrast settings', () => {
  it('is off by default and enables only with explicit action', () => {
    const onUpdate = vi.fn();
    render(<VideoContrastControls data={originalVideo} disabled={false} onUpdate={onUpdate} />);
    const toggle = screen.getByRole('switch', { name: 'Включить контрастность поверх видео' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(toggle);
    expect(onUpdate).toHaveBeenCalledWith({ contrast_enabled: true });
  });

  it('restores legacy rendering and defaults without touching video overlay', () => {
    const onUpdate = vi.fn();
    render(<VideoContrastControls data={{ ...originalVideo, contrast_enabled: true, contrast_text: '#DDDDDD' }}
      disabled={false} onUpdate={onUpdate} />);
    fireEvent.click(screen.getByRole('button', { name: /Сбросить контрастность/ }));
    expect(onUpdate).toHaveBeenCalledWith({
      contrast_enabled: false,
      ...DEFAULT_VIDEO_CONTRAST,
    });
    expect(onUpdate.mock.calls[0][0]).not.toHaveProperty('overlay_opacity');
    expect(onUpdate.mock.calls[0][0]).not.toHaveProperty('overlay_color');
    expect(onUpdate.mock.calls[0][0]).not.toHaveProperty('enabled');
  });
});
