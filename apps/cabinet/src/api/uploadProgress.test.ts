// @vitest-environment jsdom
import type { AxiosProgressEvent } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './client';
import { brandingApi } from './branding';
import { useUploadProgressStore } from '../store/uploadProgress';

const originalAdapter = apiClient.defaults.adapter;

afterEach(() => {
  apiClient.defaults.adapter = originalAdapter;
  useUploadProgressStore.setState({ uploads: [] });
  vi.useRealTimers();
});

describe('api upload progress', () => {
  it('tracks every FormData upload through Axios progress events', async () => {
    vi.useFakeTimers();
    apiClient.defaults.adapter = async (config) => {
      config.onUploadProgress?.({
        loaded: 40_000,
        total: 100_000,
        progress: 0.4,
        bytes: 40_000,
        upload: true,
        download: false,
      } as AxiosProgressEvent);

      return {
        data: { uploaded: true },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    };

    const formData = new FormData();
    formData.append('file', new File(['video'], 'background.mp4', { type: 'video/mp4' }));
    await apiClient.post('/test/upload', formData);

    expect(useUploadProgressStore.getState().uploads).toMatchObject([
      {
        fileName: 'background.mp4',
        loaded: 40_000,
        total: 100_000,
        status: 'complete',
      },
    ]);
  });

  it('tracks the cabinet video-background upload endpoint', async () => {
    vi.useFakeTimers();
    apiClient.defaults.adapter = async (config) => {
      config.onUploadProgress?.({
        loaded: 25_000,
        total: 100_000,
        progress: 0.25,
        bytes: 25_000,
        upload: true,
        download: false,
      } as AxiosProgressEvent);

      return {
        data: { enabled: true, video_url: '/uploads/videos/background.mp4' },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    };

    await brandingApi.uploadVideoBackground(
      new File(['video'], 'background.mp4', { type: 'video/mp4' }),
    );

    expect(useUploadProgressStore.getState().uploads).toMatchObject([
      {
        fileName: 'background.mp4',
        loaded: 25_000,
        total: 100_000,
        status: 'complete',
      },
    ]);
  });
});
