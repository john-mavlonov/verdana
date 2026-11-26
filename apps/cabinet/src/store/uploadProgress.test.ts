import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useUploadProgressStore } from './uploadProgress';

describe('upload progress store', () => {
  beforeEach(() => {
    useUploadProgressStore.setState({ uploads: [] });
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('tracks file progress and briefly retains the completed state', () => {
    const store = useUploadProgressStore.getState();
    store.startUpload('upload-1', 'intro.mp4');
    store.updateProgress('upload-1', 5_000, 10_000);

    expect(useUploadProgressStore.getState().uploads[0]).toMatchObject({
      id: 'upload-1',
      fileName: 'intro.mp4',
      loaded: 5_000,
      total: 10_000,
      status: 'uploading',
    });

    useUploadProgressStore.getState().finishUpload('upload-1', 'complete');
    expect(useUploadProgressStore.getState().uploads[0].status).toBe('complete');

    vi.advanceTimersByTime(1_400);
    expect(useUploadProgressStore.getState().uploads).toEqual([]);
  });

  it('keeps concurrent uploads visible and reports failures', () => {
    const store = useUploadProgressStore.getState();
    store.startUpload('upload-1', 'intro.mp4');
    store.startUpload('upload-2', 'logo.png');
    useUploadProgressStore.getState().finishUpload('upload-2', 'error');

    expect(useUploadProgressStore.getState().uploads).toMatchObject([
      { id: 'upload-1', status: 'uploading' },
      { id: 'upload-2', status: 'error' },
    ]);

    vi.advanceTimersByTime(3_500);
    expect(useUploadProgressStore.getState().uploads).toEqual([
      expect.objectContaining({ id: 'upload-1', status: 'uploading' }),
    ]);
  });
});
