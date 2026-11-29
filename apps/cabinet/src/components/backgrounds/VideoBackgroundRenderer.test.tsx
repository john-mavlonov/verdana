// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getVideoBackground: vi.fn(),
  getVideoBackgroundUrl: vi.fn(),
}));

vi.mock('@/api/branding', () => ({
  brandingApi: {
    getVideoBackground: mocks.getVideoBackground,
    getVideoBackgroundUrl: mocks.getVideoBackgroundUrl,
  },
}));

import { VideoBackgroundRenderer } from './VideoBackgroundRenderer';

function renderRenderer() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <VideoBackgroundRenderer />
    </QueryClientProvider>,
  );
}

describe('VideoBackgroundRenderer', () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    mocks.getVideoBackground.mockResolvedValue({
      enabled: true,
      sound: false,
      overlay_color: '#123456',
      overlay_opacity: 42,
      has_video: true,
      video_url: '/video-background.mp4',
    });
    mocks.getVideoBackgroundUrl.mockReturnValue('/video-background.mp4');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('does not alter theme CSS for legacy records without the contrast flag', async () => {
    renderRenderer();
    await waitFor(() => expect(document.querySelector('video')).not.toBeNull());
    expect(document.documentElement.hasAttribute('data-video-contrast')).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--video-contrast-text')).toBe('');
  });

  it('restores original CSS when the video layer is unmounted', async () => {
    mocks.getVideoBackground.mockResolvedValue({
      enabled: true,
      sound: false,
      has_video: true,
      video_url: '/video-background.mp4',
      overlay_color: '#000000',
      overlay_opacity: 25,
      contrast_enabled: true,
      contrast_text: '#FFF4F6',
      contrast_muted: '#E2C7CD',
      contrast_action_bg: '#32151F',
      contrast_action_text: '#FFF4F6',
      contrast_card_bg: '#231117',
    });
    const mounted = renderRenderer();
    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-video-contrast')).toBe('on');
    });
    // Enhanced visibility never writes independent colors to the document.
    expect(document.documentElement.style.getPropertyValue('--video-contrast-text')).toBe('');
    mounted.unmount();
    expect(document.documentElement.hasAttribute('data-video-contrast')).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--video-contrast-text')).toBe('');
  });

  it('renders the selected translucent color above the video', async () => {
    renderRenderer();

    await waitFor(() => expect(document.querySelector('video')).not.toBeNull());
    const video = document.querySelector('video');
    const overlay = document.querySelector(
      '.pointer-events-none.fixed.inset-0 > div.absolute.inset-0',
    );

    expect(video?.loop).toBe(true);
    expect(video?.muted).toBe(true);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    expect(overlay).not.toBeNull();
    expect((overlay as HTMLElement).style.backgroundColor).toBe('rgb(18, 52, 86)');
    expect((overlay as HTMLElement).style.opacity).toBe('0.42');
  });
});
