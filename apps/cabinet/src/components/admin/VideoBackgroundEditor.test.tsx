// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getVideoBackground: vi.fn(),
  updateVideoBackground: vi.fn(),
  uploadVideoBackground: vi.fn(),
  deleteVideoBackground: vi.fn(),
  getVideoBackgroundUrl: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: unknown) => (typeof fallback === 'string' ? fallback : key),
  }),
}));

vi.mock('@/api/branding', () => ({
  brandingApi: {
    getVideoBackground: mocks.getVideoBackground,
    updateVideoBackground: mocks.updateVideoBackground,
    uploadVideoBackground: mocks.uploadVideoBackground,
    deleteVideoBackground: mocks.deleteVideoBackground,
    getVideoBackgroundUrl: mocks.getVideoBackgroundUrl,
  },
}));

import { VideoBackgroundEditor } from './VideoBackgroundEditor';

const videoSettings = {
  enabled: true,
  sound: false,
  overlay_color: '#000000',
  overlay_opacity: 0,
  has_video: true,
  video_url: '/video-background.mp4',
};

function renderEditor() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <VideoBackgroundEditor />
    </QueryClientProvider>,
  );
}

describe('VideoBackgroundEditor overlay controls', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getVideoBackground.mockResolvedValue(videoSettings);
    mocks.updateVideoBackground.mockImplementation(async (updates) => ({
      ...videoSettings,
      ...updates,
    }));
    mocks.uploadVideoBackground.mockResolvedValue(videoSettings);
    mocks.deleteVideoBackground.mockResolvedValue({ ...videoSettings, has_video: false });
    mocks.getVideoBackgroundUrl.mockReturnValue('https://example.test/video.mp4');
  });

  it('persists the chosen overlay color and opacity', async () => {
    renderEditor();

    const colorPicker = await screen.findByLabelText('Цвет затемнения');
    fireEvent.change(colorPicker, { target: { value: '#336699' } });
    await waitFor(() => {
      expect(mocks.updateVideoBackground.mock.calls[0]?.[0]).toEqual({
        overlay_color: '#336699',
      });
    });

    const opacitySlider = screen.getByLabelText('Непрозрачность затемнения');
    fireEvent.change(opacitySlider, { target: { value: '42' } });
    expect(mocks.updateVideoBackground).toHaveBeenCalledTimes(1);

    fireEvent.pointerUp(opacitySlider);
    await waitFor(() => {
      const calls = mocks.updateVideoBackground.mock.calls;
      expect(calls[calls.length - 1]?.[0]).toEqual({ overlay_opacity: 42 });
    });
  });
});
