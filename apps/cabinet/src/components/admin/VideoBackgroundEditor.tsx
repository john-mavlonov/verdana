import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { brandingApi } from '@/api/branding';
import { Toggle } from './Toggle';
import { VideoContrastControls } from './VideoContrastControls';

export function VideoBackgroundEditor() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [overlayOpacityDraft, setOverlayOpacityDraft] = useState<number | null>(null);
  const [overlayColorDraft, setOverlayColorDraft] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ['video-background'],
    queryFn: brandingApi.getVideoBackground,
  });

  const refresh = (result: Awaited<ReturnType<typeof brandingApi.getVideoBackground>>) => {
    queryClient.setQueryData(['video-background'], result);
  };

  const settingsMutation = useMutation({
    mutationFn: brandingApi.updateVideoBackground,
    onSuccess: refresh,
  });

  useEffect(() => {
    if (!data) return;
    setOverlayOpacityDraft(data.overlay_opacity);
    setOverlayColorDraft(data.overlay_color);
  }, [data]);
  const uploadMutation = useMutation({
    mutationFn: brandingApi.uploadVideoBackground,
    onSuccess: refresh,
  });
  const deleteMutation = useMutation({
    mutationFn: brandingApi.deleteVideoBackground,
    onSuccess: refresh,
  });

  const handleUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) uploadMutation.mutate(file);
    event.target.value = '';
  };

  const previewUrl = data ? brandingApi.getVideoBackgroundUrl(data) : null;
  const overlayColor = overlayColorDraft ?? data?.overlay_color ?? '#000000';
  const overlayOpacity = overlayOpacityDraft ?? data?.overlay_opacity ?? 0;
  const isUploading = uploadMutation.isPending;
  const saveOverlayColor = (color: string) => {
    setOverlayColorDraft(color);
    if (color === data?.overlay_color) return;
    settingsMutation.mutate(
      { overlay_color: color },
      { onError: () => setOverlayColorDraft(data?.overlay_color ?? '#000000') },
    );
  };
  const saveOverlayOpacity = (opacity: number) => {
    if (settingsMutation.isPending || opacity === (data?.overlay_opacity ?? 0)) return;
    settingsMutation.mutate(
      { overlay_opacity: opacity },
      { onError: () => setOverlayOpacityDraft(data?.overlay_opacity ?? 0) },
    );
  };

  return (
    <section className="mt-6 border-t border-dark-700/50 pt-6">
      <h4 className="mb-1 text-base font-semibold text-dark-100">
        {t('admin.settings.videoBackground', 'Видео фон')}
      </h4>
      <p className="mb-4 text-sm text-dark-400">
        {t(
          'admin.settings.videoBackgroundDesc',
          'Видео находится под анимированным фоном; цветовой слой применяется поверх видео.',
        )}
      </p>

      <input
        ref={fileInputRef}
        type="file"
        accept="video/mp4,video/webm,video/ogg,.mp4,.webm,.ogv"
        onChange={handleUpload}
        className="hidden"
      />

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isUploading}
          className="rounded-xl bg-dark-700 px-4 py-2 text-sm text-dark-200 transition-colors hover:bg-dark-600 disabled:opacity-50"
        >
          {isUploading
            ? t('common.loading')
            : data?.has_video
              ? t('admin.settings.videoBackgroundReplace', 'Заменить видео')
              : t('admin.settings.videoBackgroundUpload', 'Загрузить видео')}
        </button>
        {data?.has_video && (
          <button
            type="button"
            onClick={() => deleteMutation.mutate()}
            disabled={deleteMutation.isPending}
            className="rounded-xl bg-dark-700 px-4 py-2 text-sm text-dark-400 transition-colors hover:bg-error-500/20 hover:text-error-400 disabled:opacity-50"
          >
            {t('admin.settings.videoBackgroundRemove', 'Удалить')}
          </button>
        )}
        <span className="text-sm text-dark-400">
          {data?.has_video
            ? t('admin.settings.videoBackgroundActive', 'Видео загружено')
            : t('admin.settings.videoBackgroundNone', 'Видео не загружено')}
        </span>
      </div>

      {data?.has_video && (
        <div className="mt-4 flex flex-col gap-3 rounded-xl bg-dark-700/30 p-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <span className="font-medium text-dark-100">
                {t('admin.settings.videoBackgroundEnabled', 'Включить видеофон')}
              </span>
              <p className="text-sm text-dark-400">
                {t('admin.settings.videoBackgroundEnabledDesc', 'Воспроизводить видео в кабинете')}
              </p>
            </div>
            <Toggle
              checked={data.enabled}
              onChange={() => settingsMutation.mutate({ enabled: !data.enabled })}
              disabled={settingsMutation.isPending || !data.has_video}
            />
          </div>
          <div className="flex items-center justify-between gap-4">
            <div>
              <span className="font-medium text-dark-100">
                {t('admin.settings.videoBackgroundSound', 'Звук')}
              </span>
              <p className="text-sm text-dark-400">
                {t(
                  'admin.settings.videoBackgroundSoundDesc',
                  'По умолчанию выключен; браузер может включить звук после первого взаимодействия.',
                )}
              </p>
            </div>
            <Toggle
              checked={data.sound}
              onChange={() => settingsMutation.mutate({ sound: !data.sound })}
              disabled={settingsMutation.isPending || !data.has_video}
            />
          </div>
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <label
                htmlFor="cabinet-video-background-overlay-color"
                className="font-medium text-dark-100"
              >
                {t('admin.settings.videoBackgroundOverlayColor', 'Цвет затемнения')}
              </label>
              <p className="text-sm text-dark-400">
                {t(
                  'admin.settings.videoBackgroundOverlayDesc',
                  'Цветовой слой накладывается только на видеофон.',
                )}
              </p>
            </div>
            <input
              id="cabinet-video-background-overlay-color"
              type="color"
              value={overlayColor}
              onChange={(event) => saveOverlayColor(event.target.value)}
              disabled={settingsMutation.isPending}
              className="h-10 w-14 shrink-0 cursor-pointer rounded-lg border border-dark-600 bg-dark-700 p-1 disabled:cursor-not-allowed disabled:opacity-50"
            />
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-4">
              <label
                htmlFor="cabinet-video-background-overlay-opacity"
                className="font-medium text-dark-100"
              >
                {t('admin.settings.videoBackgroundOverlayOpacity', 'Непрозрачность затемнения')}
              </label>
              <output
                htmlFor="cabinet-video-background-overlay-opacity"
                className="text-sm tabular-nums text-dark-300"
                aria-live="polite"
              >
                {overlayOpacity}%
              </output>
            </div>
            <input
              id="cabinet-video-background-overlay-opacity"
              type="range"
              min={0}
              max={100}
              step={1}
              value={overlayOpacity}
              onChange={(event) => setOverlayOpacityDraft(Number(event.target.value))}
              onPointerUp={(event) => saveOverlayOpacity(Number(event.currentTarget.value))}
              onKeyUp={(event) => saveOverlayOpacity(Number(event.currentTarget.value))}
              onBlur={(event) => saveOverlayOpacity(Number(event.currentTarget.value))}
              disabled={settingsMutation.isPending}
              aria-valuetext={`${overlayOpacity}%`}
              className="w-full cursor-pointer accent-accent-500 disabled:cursor-not-allowed disabled:opacity-50"
            />
          </div>
          <VideoContrastControls
            data={data}
            disabled={settingsMutation.isPending}
            onUpdate={(changes) => settingsMutation.mutate(changes)}
          />
        </div>
      )}

      {previewUrl && (
        <video
          key={previewUrl}
          src={previewUrl}
          controls
          muted
          playsInline
          preload="metadata"
          className="mt-4 max-h-64 w-full rounded-xl bg-dark-950 object-contain"
          aria-label={t('admin.settings.videoBackgroundPreview', 'Предпросмотр видеофона')}
        />
      )}

      {(uploadMutation.isError || deleteMutation.isError || settingsMutation.isError) && (
        <p role="alert" className="mt-3 text-sm text-error-400">
          {t('admin.settings.videoBackgroundError', 'Не удалось сохранить настройки видеофона.')}
        </p>
      )}
    </section>
  );
}
