import { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type BrandingInfo, brandingApi, preloadLogo, setCachedBranding } from '../../api/branding';
import { setCachedFullscreenEnabled } from '../../hooks/useTelegramSDK';
import { LITE_MODE_QUERY_KEY, writeLiteModeHint } from '../../hooks/useLiteMode';
import { UploadIcon, TrashIcon, PencilIcon, CheckIcon, CloseIcon } from './icons';
import { Toggle } from './Toggle';
import { BackgroundEditor } from './BackgroundEditor';
import { VideoBackgroundEditor } from './VideoBackgroundEditor';
import { BrandName } from '@/components/BrandName';
import { BRAND_FONT_OPTIONS, getBrandFontStack } from '@/utils/brandName';

interface BrandingTabProps {
  accentColor?: string;
}

export function BrandingTab({ accentColor = '#3b82f6' }: BrandingTabProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const startVideoInputRef = useRef<HTMLInputElement>(null);

  const [editingName, setEditingName] = useState(false);
  const [newName, setNewName] = useState('');
  const [newFontFamily, setNewFontFamily] = useState('inherit');

  // Queries
  const { data: branding } = useQuery({
    queryKey: ['branding'],
    queryFn: async () => {
      const data = await brandingApi.getBranding();
      await preloadLogo(data);
      return data;
    },
  });

  // Видео стартового меню бота: хранится как Telegram file_id
  const { data: startVideo } = useQuery({
    queryKey: ['bot-start-video'],
    queryFn: brandingApi.getBotStartVideo,
  });

  const { data: fullscreenSettings } = useQuery({
    queryKey: ['fullscreen-enabled'],
    queryFn: brandingApi.getFullscreenEnabled,
  });

  const { data: liteModeSettings } = useQuery({
    queryKey: LITE_MODE_QUERY_KEY,
    queryFn: brandingApi.getLiteModeEnabled,
  });

  const { data: emailAuthSettings } = useQuery({
    queryKey: ['email-auth-enabled'],
    queryFn: brandingApi.getEmailAuthEnabled,
  });

  const { data: giftSettings } = useQuery({
    queryKey: ['gift-enabled'],
    queryFn: brandingApi.getGiftEnabled,
  });

  const { data: footerEnabled } = useQuery({
    queryKey: ['footer-enabled'],
    queryFn: brandingApi.getFooterEnabled,
  });

  // Mutations
  const updateBrandingMutation = useMutation({
    mutationFn: brandingApi.updateName,
    onSuccess: (data) => {
      setCachedBranding(data);
      queryClient.invalidateQueries({ queryKey: ['branding'] });
      setEditingName(false);
    },
  });

  const updateLogoVisibilityMutation = useMutation({
    mutationFn: brandingApi.updateName,
    onSuccess: (data) => {
      setCachedBranding(data);
      queryClient.setQueryData(['branding'], data);
    },
  });

  const applyLogoChange = async (data: BrandingInfo) => {
    await queryClient.cancelQueries({ queryKey: ['branding'] });
    setCachedBranding(data);
    queryClient.setQueryData(['branding'], data);
  };

  const uploadLogoMutation = useMutation({
    mutationFn: brandingApi.uploadLogo,
    onSuccess: applyLogoChange,
  });
  const deleteLogoMutation = useMutation({
    mutationFn: brandingApi.deleteLogo,
    onSuccess: applyLogoChange,
  });

  const updateFullscreenMutation = useMutation({
    mutationFn: (enabled: boolean) => brandingApi.updateFullscreenEnabled(enabled),
    onSuccess: (data) => {
      setCachedFullscreenEnabled(data.enabled);
      queryClient.invalidateQueries({ queryKey: ['fullscreen-enabled'] });
    },
  });

  const updateLiteModeMutation = useMutation({
    mutationFn: (enabled: boolean) => brandingApi.updateLiteModeEnabled(enabled),
    onSuccess: (data) => {
      // Подсказку переписываем сразу: иначе админ, переключив режим, увидит
      // прежний экран до следующего ответа сервера и решит, что не сработало.
      writeLiteModeHint(data.enabled);
      queryClient.invalidateQueries({ queryKey: LITE_MODE_QUERY_KEY });
    },
  });

  const updateEmailAuthMutation = useMutation({
    mutationFn: (enabled: boolean) => brandingApi.updateEmailAuthEnabled(enabled),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['email-auth-enabled'] });
    },
  });

  const updateGiftMutation = useMutation({
    mutationFn: (enabled: boolean) => brandingApi.updateGiftEnabled(enabled),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['gift-enabled'] });
    },
  });

  const updateFooterMutation = useMutation({
    mutationFn: (enabled: boolean) => brandingApi.updateFooterEnabled(enabled),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['footer-enabled'] });
    },
  });

  const uploadStartVideoMutation = useMutation({
    mutationFn: brandingApi.uploadBotStartVideo,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bot-start-video'] });
    },
  });

  const deleteStartVideoMutation = useMutation({
    mutationFn: brandingApi.deleteBotStartVideo,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bot-start-video'] });
    },
  });

  const handleStartVideoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      uploadStartVideoMutation.mutate(file);
    }
    // Сбрасываем input, чтобы повторный выбор того же файла снова сработал
    e.target.value = '';
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      uploadLogoMutation.mutate(file);
    }
  };

  const saveBrandingName = () => {
    if (updateBrandingMutation.isPending) return;
    updateBrandingMutation.mutate({
      name: newName,
      font_family: newFontFamily,
    });
  };

  return (
    <div className="space-y-6">
      {/* Logo & Name */}
      <div className="rounded-2xl border border-dark-700/50 bg-dark-800/50 p-6">
        <h3 className="mb-4 text-lg font-semibold text-dark-100">
          {t('admin.settings.logoAndName')}
        </h3>

        <div className="flex flex-col items-start gap-6 sm:flex-row">
          {/* Logo */}
          <div className="flex-shrink-0">
            <div
              className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl text-3xl font-bold text-white"
              style={{
                background: `linear-gradient(135deg, ${accentColor}, ${accentColor}dd)`,
              }}
            >
              {branding?.has_custom_logo ? (
                <img
                  src={brandingApi.getLogoUrl(branding) ?? undefined}
                  alt={t('admin.settings.logoAlt')}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              ) : (
                branding?.logo_letter || 'V'
              )}
            </div>

            <div className="mt-3 flex gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleLogoUpload}
                className="hidden"
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadLogoMutation.isPending}
                className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-dark-700 px-3 py-2 text-sm text-dark-200 transition-colors hover:bg-dark-600 disabled:opacity-50"
              >
                <UploadIcon />
              </button>
              {branding?.has_custom_logo && (
                <button
                  onClick={() => deleteLogoMutation.mutate()}
                  disabled={deleteLogoMutation.isPending}
                  className="rounded-xl bg-dark-700 px-3 py-2 text-dark-400 transition-colors hover:bg-error-500/20 hover:text-error-400 disabled:opacity-50"
                >
                  <TrashIcon />
                </button>
              )}
            </div>
            <div className="mt-4 flex items-center gap-3">
              <span className="text-sm text-dark-300">
                {t('admin.settings.showLogo', 'Показывать логотип')}
              </span>
              <Toggle
                checked={branding?.logo_enabled ?? true}
                onChange={() =>
                  branding &&
                  updateLogoVisibilityMutation.mutate({
                    name: branding.name,
                    logo_enabled: !(branding.logo_enabled ?? true),
                  })
                }
                disabled={!branding || updateLogoVisibilityMutation.isPending}
              />
            </div>
          </div>

          {/* Name. min-w-0: без него колонка росла по полю ввода, и кнопки ✓/✕
              уезжали за экран. */}
          <div className="min-w-0 flex-1">
            <label className="mb-2 block text-sm font-medium text-dark-300">
              {t('admin.settings.projectName')}
            </label>
            {editingName ? (
              <div className="flex flex-col gap-3">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    onKeyDown={(event) => {
                      if (
                        event.key !== 'Enter' ||
                        event.nativeEvent.isComposing ||
                        event.keyCode === 229
                      ) {
                        return;
                      }
                      event.preventDefault();
                      saveBrandingName();
                    }}
                    aria-label={t('admin.settings.projectName')}
                    className="min-w-0 flex-1 rounded-xl border border-dark-600 bg-dark-700 px-4 py-2 text-dark-100 focus:border-accent-500 focus:outline-none"
                    maxLength={50}
                  />
                  <button
                    onClick={saveBrandingName}
                    disabled={updateBrandingMutation.isPending}
                    className="shrink-0 rounded-xl bg-accent-500 px-4 py-2 text-on-accent transition-colors hover:bg-accent-600 disabled:opacity-50"
                    aria-label={t('common.save', 'Сохранить')}
                  >
                    <CheckIcon />
                  </button>
                  <button
                    onClick={() => setEditingName(false)}
                    className="shrink-0 rounded-xl bg-dark-700 px-4 py-2 text-dark-300 transition-colors hover:bg-dark-600"
                    aria-label={t('common.cancel', 'Отмена')}
                  >
                    <CloseIcon />
                  </button>
                </div>
                {updateBrandingMutation.isError && (
                  <p className="text-sm text-error-400" role="alert">
                    {t('admin.settings.brandingSaveError')}
                  </p>
                )}
                <div className="flex flex-col gap-2">
                  <label className="text-sm font-medium text-dark-300">
                    {t('admin.settings.brandFont', 'Шрифт проекта')}
                    <select
                      value={newFontFamily}
                      onChange={(event) => setNewFontFamily(event.target.value)}
                      className="mt-2 w-full rounded-xl border border-dark-600 bg-dark-700 px-4 py-2.5 text-dark-100 focus:border-accent-500 focus:outline-none"
                    >
                      {!BRAND_FONT_OPTIONS.some((font) => font.value === newFontFamily) &&
                        newFontFamily !== 'inherit' && (
                          <option
                            value={newFontFamily}
                            style={{ fontFamily: getBrandFontStack(newFontFamily) }}
                          >
                            {newFontFamily} ({t('admin.settings.fontCurrent', 'текущий')})
                          </option>
                        )}
                      {BRAND_FONT_OPTIONS.map((font) => (
                        <option
                          key={font.value}
                          value={font.value}
                          style={{ fontFamily: font.stack }}
                        >
                          {font.value === 'inherit'
                            ? t('admin.settings.fontDefault', 'По умолчанию')
                            : font.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="text-xs leading-relaxed text-dark-400">
                    {t(
                      'admin.settings.brandFontDesc',
                      '100 выразительных шрифтов для названия, а не для основного текста.',
                    )}
                  </p>
                </div>
                <p className="text-xs leading-relaxed text-dark-400">
                  {t(
                    'admin.settings.brandColorSyntax',
                    'Цветовые части: {#B8F2E6}Re{#FFA69E}mna{cyan}wave. Поддерживаются HEX и имена CSS-цветов.',
                  )}
                </p>
                <div className="rounded-xl bg-dark-700/40 px-4 py-3">
                  <span className="mb-1 block text-xs text-dark-400">
                    {t('admin.settings.brandPreview', 'Предпросмотр')}
                  </span>
                  <BrandName
                    name={newName || t('admin.settings.projectName')}
                    fontFamily={newFontFamily}
                    className="block text-xl font-semibold text-dark-100"
                  />
                </div>
              </div>
            ) : (
              <div className="flex min-w-0 items-center gap-2">
                <BrandName
                  name={branding?.name || t('admin.settings.notSpecified')}
                  fontFamily={branding?.font_family}
                  className="min-w-0 truncate text-lg text-dark-100"
                />
                <button
                  onClick={() => {
                    setNewName(branding?.name ?? '');
                    setNewFontFamily(branding?.font_family ?? 'inherit');
                    setEditingName(true);
                  }}
                  className="shrink-0 rounded-lg p-1.5 text-dark-400 transition-colors hover:bg-dark-700 hover:text-dark-200"
                >
                  <PencilIcon />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Видео стартового меню бота */}
      <div className="rounded-2xl border border-dark-700/50 bg-dark-800/50 p-6">
        <h3 className="mb-1 text-lg font-semibold text-dark-100">
          {t('admin.settings.botStartVideo')}
        </h3>
        <p className="mb-4 text-sm text-dark-400">{t('admin.settings.botStartVideoDesc')}</p>

        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={startVideoInputRef}
            type="file"
            accept="video/*"
            onChange={handleStartVideoUpload}
            className="hidden"
          />
          <button
            onClick={() => startVideoInputRef.current?.click()}
            disabled={uploadStartVideoMutation.isPending}
            className="rounded-xl bg-dark-700 px-4 py-2 text-sm text-dark-200 transition-colors hover:bg-dark-600 disabled:opacity-50"
          >
            {uploadStartVideoMutation.isPending
              ? t('common.loading')
              : startVideo?.has_video
                ? t('admin.settings.botStartVideoReplace')
                : t('admin.settings.botStartVideoUpload')}
          </button>

          {startVideo?.has_video && (
            <button
              onClick={() => deleteStartVideoMutation.mutate()}
              disabled={deleteStartVideoMutation.isPending}
              className="rounded-xl bg-dark-700 px-4 py-2 text-sm text-dark-400 transition-colors hover:bg-error-500/20 hover:text-error-400 disabled:opacity-50"
            >
              {t('admin.settings.botStartVideoRemove')}
            </button>
          )}

          <span className="text-sm text-dark-400">
            {startVideo?.has_video
              ? t('admin.settings.botStartVideoActive')
              : t('admin.settings.botStartVideoNone')}
          </span>
        </div>

        {uploadStartVideoMutation.isError && (
          <div className="mt-3 text-sm text-error-400">
            {t('admin.settings.botStartVideoError')}
          </div>
        )}
      </div>

      {/* Animated Background Editor */}
      <div className="rounded-2xl border border-dark-700/50 bg-dark-800/50 p-6">
        <BackgroundEditor />
        <VideoBackgroundEditor />
      </div>

      {/* Fullscreen & Email toggles */}
      <div className="rounded-2xl border border-dark-700/50 bg-dark-800/50 p-6">
        <h3 className="mb-4 text-lg font-semibold text-dark-100">
          {t('admin.settings.interfaceOptions')}
        </h3>

        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-xl bg-dark-700/30 p-4">
            <div>
              <span className="font-medium text-dark-100">{t('admin.settings.liteMode')}</span>
              <p className="text-sm text-dark-400">{t('admin.settings.liteModeDesc')}</p>
            </div>
            <Toggle
              checked={liteModeSettings?.enabled ?? false}
              onChange={() => updateLiteModeMutation.mutate(!(liteModeSettings?.enabled ?? false))}
              disabled={updateLiteModeMutation.isPending}
            />
          </div>

          <div className="flex items-center justify-between rounded-xl bg-dark-700/30 p-4">
            <div>
              <span className="font-medium text-dark-100">
                {t('admin.settings.autoFullscreen')}
              </span>
              <p className="text-sm text-dark-400">{t('admin.settings.autoFullscreenDesc')}</p>
            </div>
            <Toggle
              checked={fullscreenSettings?.enabled ?? false}
              onChange={() =>
                updateFullscreenMutation.mutate(!(fullscreenSettings?.enabled ?? false))
              }
              disabled={updateFullscreenMutation.isPending}
            />
          </div>

          <div className="flex items-center justify-between rounded-xl bg-dark-700/30 p-4">
            <div>
              <span className="font-medium text-dark-100">{t('admin.settings.emailAuth')}</span>
              <p className="text-sm text-dark-400">{t('admin.settings.emailAuthDesc')}</p>
            </div>
            <Toggle
              checked={emailAuthSettings?.enabled ?? true}
              onChange={() => updateEmailAuthMutation.mutate(!(emailAuthSettings?.enabled ?? true))}
              disabled={updateEmailAuthMutation.isPending}
            />
          </div>

          <div className="flex items-center justify-between rounded-xl bg-dark-700/30 p-4">
            <div>
              <span className="font-medium text-dark-100">{t('admin.settings.giftEnabled')}</span>
              <p className="text-sm text-dark-400">{t('admin.settings.giftEnabledDesc')}</p>
            </div>
            <Toggle
              checked={giftSettings?.enabled ?? false}
              onChange={() => updateGiftMutation.mutate(!(giftSettings?.enabled ?? false))}
              disabled={updateGiftMutation.isPending}
            />
          </div>

          <div className="flex items-center justify-between rounded-xl bg-dark-700/30 p-4">
            <div>
              <span className="font-medium text-dark-100">
                {t('admin.settings.legalFooter', 'Юридический футер')}
              </span>
              <p className="text-sm text-dark-400">
                {t(
                  'admin.settings.legalFooterDesc',
                  'Ссылки на оферту/политику/рекурренты внизу страницы входа',
                )}
              </p>
            </div>
            <Toggle
              checked={footerEnabled ?? true}
              onChange={() => updateFooterMutation.mutate(!(footerEnabled ?? true))}
              disabled={updateFooterMutation.isPending}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
