import { useTranslation } from 'react-i18next';
import { useUploadProgressStore } from '@/store/uploadProgress';

export function UploadStatusBar() {
  const { t } = useTranslation();
  const uploads = useUploadProgressStore((state) => state.uploads);
  const current =
    [...uploads].reverse().find((upload) => upload.status === 'uploading') ??
    uploads[uploads.length - 1];

  if (!current) return null;

  const percent =
    current.status === 'complete'
      ? 100
      : current.total && current.total > 0
        ? Math.min(100, Math.round((current.loaded / current.total) * 100))
        : null;
  const isIndeterminate = current.status === 'uploading' && percent === null;
  const statusText =
    current.status === 'complete'
      ? t('common.uploadComplete', 'Загрузка завершена')
      : current.status === 'error'
        ? t('common.uploadFailed', 'Не удалось загрузить файл')
        : current.status === 'cancelled'
          ? t('common.uploadCancelled', 'Загрузка отменена')
          : t('common.uploadingFile', {
              fileName: current.fileName || t('common.uploadGenericFile', 'файл'),
              defaultValue: 'Загрузка: {{fileName}}',
            });
  const progressColor =
    current.status === 'error'
      ? 'bg-error-500'
      : current.status === 'complete'
        ? 'bg-success-500'
        : 'bg-accent-500';

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] px-2 pb-[env(safe-area-inset-bottom)] lg:bottom-auto lg:top-14 lg:pb-0"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <div className="mx-auto max-w-screen-xl rounded-b-xl border border-dark-700/80 bg-dark-950/95 px-4 py-2 shadow-xl backdrop-blur">
        <div className="flex items-center justify-between gap-3 text-xs sm:text-sm">
          <span className="min-w-0 truncate text-dark-200">{statusText}</span>
          <span className="shrink-0 tabular-nums text-dark-300">
            {percent === null
              ? t('common.uploadIndeterminate', 'Подготовка загрузки…')
              : `${percent}%`}
          </span>
        </div>
        <div
          className="mt-2 h-1 overflow-hidden rounded-full bg-dark-700"
          role="progressbar"
          aria-label={statusText}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent ?? undefined}
          aria-valuetext={
            percent === null
              ? t('common.uploadIndeterminate', 'Подготовка загрузки…')
              : `${percent}%`
          }
        >
          <div
            className={`h-full rounded-full transition-[width] duration-150 ${progressColor} ${isIndeterminate ? 'w-1/3 animate-pulse' : ''}`}
            style={isIndeterminate ? undefined : { width: `${percent ?? 0}%` }}
          />
        </div>
      </div>
    </div>
  );
}
