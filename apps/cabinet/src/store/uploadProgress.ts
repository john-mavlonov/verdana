import { create } from 'zustand';

export type UploadStatus = 'uploading' | 'complete' | 'error' | 'cancelled';

export interface UploadTask {
  id: string;
  fileName: string;
  loaded: number;
  total: number | null;
  status: UploadStatus;
}

interface UploadProgressState {
  uploads: UploadTask[];
  startUpload: (id: string, fileName: string) => void;
  updateProgress: (id: string, loaded: number, total: number | null) => void;
  finishUpload: (id: string, status: Exclude<UploadStatus, 'uploading'>) => void;
  dismissUpload: (id: string) => void;
}

export const useUploadProgressStore = create<UploadProgressState>((set, get) => ({
  uploads: [],
  startUpload: (id, fileName) =>
    set((state) => ({
      uploads: [
        ...state.uploads.filter((upload) => upload.status === 'uploading'),
        { id, fileName, loaded: 0, total: null, status: 'uploading' },
      ],
    })),
  updateProgress: (id, loaded, total) =>
    set((state) => ({
      uploads: state.uploads.map((upload) =>
        upload.id === id ? { ...upload, loaded, total } : upload,
      ),
    })),
  finishUpload: (id, status) => {
    set((state) => ({
      uploads: state.uploads.map((upload) => (upload.id === id ? { ...upload, status } : upload)),
    }));

    const delay = status === 'error' ? 3500 : status === 'cancelled' ? 1800 : 1400;
    setTimeout(() => get().dismissUpload(id), delay);
  },
  dismissUpload: (id) =>
    set((state) => ({ uploads: state.uploads.filter((upload) => upload.id !== id) })),
}));
