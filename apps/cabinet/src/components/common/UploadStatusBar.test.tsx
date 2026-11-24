// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useUploadProgressStore } from '@/store/uploadProgress';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: string | { fileName?: string; defaultValue?: string }) => {
      if (key === 'common.uploadingFile' && typeof options === 'object') {
        return `Загрузка: ${options.fileName}`;
      }
      if (typeof options === 'string') return options;
      if (typeof options === 'object' && options.defaultValue) return options.defaultValue;
      return key;
    },
  }),
}));

import { UploadStatusBar } from './UploadStatusBar';

describe('UploadStatusBar', () => {
  beforeEach(() => {
    useUploadProgressStore.setState({ uploads: [] });
  });

  afterEach(() => {
    cleanup();
  });

  it('shows the active filename and determinate server upload progress', () => {
    const store = useUploadProgressStore.getState();
    store.startUpload('upload-1', 'intro.mp4');
    store.updateProgress('upload-1', 4_000, 10_000);

    render(<UploadStatusBar />);

    expect(screen.getByRole('status').textContent).toContain('Загрузка: intro.mp4');
    expect(screen.getByRole('status').textContent).toContain('40%');
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40');
  });
});
