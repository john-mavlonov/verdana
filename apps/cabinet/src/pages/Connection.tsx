import { useSubscriptionMirror } from '@/hooks/useSubscriptionMirror';
import { MirrorSelector } from '@/components/connection/MirrorSelector';
import { mirrorAppConfig } from '@/utils/subscriptionMirrors';
import { useEffect, useCallback, useMemo, useRef } from 'react';
import { copyToClipboard } from '@/utils/clipboard';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { openLink as sdkOpenLink } from '@telegram-apps/sdk-react';
import { subscriptionApi } from '../api/subscription';
import { useTelegramSDK } from '../hooks/useTelegramSDK';
import { useHaptic } from '@/platform';
import { PhoneIcon, SettingsIcon } from '@/components/icons';
import { resolveTemplate, hasTemplates } from '../utils/templateEngine';
import { openAppScheme } from '../utils/openAppScheme';
import { isHappCryptolinkMode, resolveConnectionUrlForUi } from '../utils/connectionLink';
import { useAuthStore } from '../store/auth';
import type { AppConfig, RemnawavePlatformData } from '../types';
import InstallationGuide from '../components/connection/InstallationGuide';
import { HomeDevicesSection } from '@/components/dashboard/HomeDevicesSection';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';

export default function Connection() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const subId = searchParams.get('sub') ? Number(searchParams.get('sub')) : undefined;
  const user = useAuthStore((state) => state.user);
  const isAdmin = useAuthStore((state) => state.isAdmin);
  const { isTelegramWebApp } = useTelegramSDK();
  const { impact: hapticImpact } = useHaptic();

  const hapticRef = useRef(hapticImpact);
  hapticRef.current = hapticImpact;

  const {
    data: canonicalAppConfig,
    isLoading,
    isError: appConfigError,
    refetch: refetchAppConfig,
  } = useQuery<AppConfig>({
    queryKey: ['appConfig', subId, user?.id],
    queryFn: () => subscriptionApi.getAppConfig(subId),
    retry: false,
  });
  const {
    data: connectionLink,
    isLoading: isConnectionLinkLoading,
    isError: connectionLinkError,
    refetch: refetchConnectionLink,
  } = useQuery({
    queryKey: ['connectionLink', subId, user?.id],
    queryFn: () => subscriptionApi.getConnectionLink(subId),
    retry: false,
    staleTime: 0,
  });

  const mirrorSelection = useSubscriptionMirror(
    connectionLink,
    canonicalAppConfig?.subscriptionUrl ?? null,
    canonicalAppConfig?.hideLink,
  );
  const hidesConnectionLink = Boolean(connectionLink?.hide_link || canonicalAppConfig?.hideLink);
  const fallbackAllowedLink = Boolean(!hidesConnectionLink && connectionLink?.display_link);
  const hiddenLinkAlternative = Boolean(
    connectionLink?.happ_scheme_link ||
      connectionLink?.happ_crypto_link ||
      connectionLink?.happ_cryptolink,
  );
  const appConfig = useMemo(() => {
    if (!canonicalAppConfig || !mirrorSelection.selectedId) return canonicalAppConfig;
    return mirrorAppConfig(
      canonicalAppConfig,
      canonicalAppConfig.subscriptionUrl,
      mirrorSelection.url,
    );
  }, [canonicalAppConfig, mirrorSelection.selectedId, mirrorSelection.url]);

  const canonicalQrConnectionUrl = useMemo(
    () =>
      resolveConnectionUrlForUi({
        mode: connectionLink?.connect_mode,
        happSchemeLink: connectionLink?.happ_scheme_link,
        displayLink: connectionLink?.display_link,
        subscriptionUrl: connectionLink?.subscription_url,
        happCryptLink: connectionLink?.happ_cryptolink,
        happCryptoLink: connectionLink?.happ_crypto_link,
        happLink: connectionLink?.happ_link,
        fallbackUrl: appConfig?.subscriptionUrl,
      }),
    [
      appConfig?.subscriptionUrl,
      connectionLink?.connect_mode,
      connectionLink?.display_link,
      connectionLink?.happ_cryptolink,
      connectionLink?.happ_crypto_link,
      connectionLink?.happ_link,
      connectionLink?.happ_scheme_link,
      connectionLink?.subscription_url,
    ],
  );

  const qrConnectionUrl = mirrorSelection.selectedId
    ? mirrorSelection.url
    : canonicalQrConnectionUrl;
  const fallbackQrAllowed = Boolean(
    qrConnectionUrl && (!hidesConnectionLink || hiddenLinkAlternative),
  );

  const handleGoBack = useCallback(() => {
    navigate(-1);
  }, [navigate]);

  const handleOpenQR = useCallback(() => {
    if (!qrConnectionUrl) return;
    navigate('/connection/qr', {
      replace: !isTelegramWebApp,
      state: {
        url: qrConnectionUrl,
        refreshConnection: true,
        hideLink: connectionLink?.hide_link ?? appConfig?.hideLink ?? false,
        subscriptionId: connectionLink?.subscription_id ?? subId,
      },
    });
  }, [
    navigate,
    qrConnectionUrl,
    connectionLink?.hide_link,
    appConfig?.hideLink,
    isTelegramWebApp,
    subId,
    connectionLink?.subscription_id,
  ]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleGoBack();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleGoBack]);

  const resolveUrl = useCallback(
    (url: string): string => {
      if (!hasTemplates(url) || !appConfig?.subscriptionUrl) return url;
      return resolveTemplate(url, {
        subscriptionUrl: appConfig.subscriptionUrl,
        username: user?.username ?? undefined,
      });
    },
    [appConfig?.subscriptionUrl, user?.username],
  );

  const openDeepLink = useCallback(
    (deepLink: string) => {
      let resolved = deepLink;
      if (hasTemplates(resolved)) {
        resolved = resolveUrl(resolved);
      }
      // In HAPP cryptolink mode keep hiding the plain subscription link: force the
      // happ://crypt... URL only when the button fell back to it or its template
      // could not be resolved. An explicit link from the panel's Subpage config
      // (e.g. happ://add/...) wins — admins expect Subpage edits to apply here.
      if (
        isHappCryptolinkMode(connectionLink?.connect_mode) &&
        qrConnectionUrl &&
        (!resolved || resolved === appConfig?.subscriptionUrl || hasTemplates(resolved))
      ) {
        resolved = qrConnectionUrl;
      }
      const isHttpUrl = /^https?:\/\//i.test(resolved);
      const finalUrlForTelegram = isHttpUrl
        ? resolved
        : `${window.location.origin}/miniapp/redirect.html?url=${encodeURIComponent(resolved)}&lang=${i18n.language || 'en'}`;

      if (isTelegramWebApp) {
        try {
          sdkOpenLink(finalUrlForTelegram, { tryInstantView: false });
          return;
        } catch {
          // SDK not available, fallback
        }
      }

      // In regular browsers open the deeplink directly. openAppScheme uses a contained
      // iframe for custom schemes so an unresolved scheme doesn't paint a full-page
      // net::ERR_UNKNOWN_URL_SCHEME (Android) / silently fail (iOS); http(s) links
      // still navigate normally. (Telegram bug #654272.)
      openAppScheme(resolved);
    },
    [
      isTelegramWebApp,
      i18n.language,
      resolveUrl,
      connectionLink?.connect_mode,
      qrConnectionUrl,
      appConfig?.subscriptionUrl,
    ],
  );

  // Check if any platform has configured apps
  const hasApps = useMemo(() => {
    if (!appConfig?.platforms) return false;
    return Object.values(appConfig.platforms).some(
      (p: RemnawavePlatformData) => p.apps && p.apps.length > 0,
    );
  }, [appConfig?.platforms]);

  if (isLoading || isConnectionLinkLoading) {
    return (
      <SkeletonGroup className="space-y-6 pb-6">
        {/* Повторяет шапку InstallationGuide: кнопка «назад», заголовок, выбор платформы. */}
        <div className="flex items-center gap-3">
          <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
          <Skeleton className="h-6 flex-1" />
          <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
        </div>
        <Skeleton variant="card" count={3} className="h-24" />
      </SkeletonGroup>
    );
  }

  if ((!appConfig || !hasApps) && (fallbackAllowedLink || fallbackQrAllowed)) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
        <div className="mb-1 flex size-16 items-center justify-center rounded-2xl bg-dark-800">
          <PhoneIcon className="size-8 text-dark-400" />
        </div>
        <h3 className="text-xl font-bold text-dark-100">
          {t('subscription.connection.fallbackTitle', 'Инструкции приложений недоступны')}
        </h3>
        <p className="max-w-sm text-dark-400">
          {t(
            'subscription.connection.fallbackHint',
            'Используйте ссылку или QR-код для подключения выбранной подписки.',
          )}
        </p>
        {fallbackAllowedLink && connectionLink?.display_link && (
          <button
            type="button"
            onClick={() => {
              const displayLink = connectionLink?.display_link;
              if (displayLink) void copyToClipboard(displayLink);
            }}
            className="max-w-full break-all rounded-xl border border-dark-700 px-4 py-3 text-sm text-dark-100"
          >
            {t('subscription.connection.copyLink', 'Скопировать ссылку')}
          </button>
        )}
        {fallbackQrAllowed && (
          <button type="button" onClick={handleOpenQR} className="btn-primary px-6 py-2.5">
            {t('subscription.connection.showQr', 'Показать QR-код')}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (appConfigError) void refetchAppConfig();
            if (connectionLinkError) void refetchConnectionLink();
          }}
          className="text-sm text-dark-400 underline"
        >
          {t('common.retry', 'Повторить')}
        </button>
      </div>
    );
  }

  if (appConfigError || connectionLinkError || !appConfig || !hasApps) {
    return (
      <div
        className="flex flex-1 flex-col items-center justify-center p-8 text-center"
        role="alert"
      >
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-dark-800">
          <PhoneIcon className="h-8 w-8 text-dark-400" />
        </div>
        <h3 className="mb-2 text-xl font-bold text-dark-100">
          {t('subscription.connection.unavailable', 'Не удалось получить данные подключения')}
        </h3>
        <p className="mb-6 max-w-sm text-dark-400">
          {t(
            'subscription.connection.unavailableHint',
            'Повторите запрос или вернитесь к списку подписок.',
          )}
        </p>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (appConfigError) void refetchAppConfig();
              if (connectionLinkError) void refetchConnectionLink();
            }}
            className="btn-primary px-6 py-2.5"
          >
            {t('common.retry', 'Повторить')}
          </button>
          {isAdmin && (
            <Link
              to="/admin/apps"
              className="btn-secondary inline-flex items-center gap-2 px-4 py-2.5"
            >
              <SettingsIcon className="h-4 w-4" />
              {t('subscription.connection.goToApps')}
            </Link>
          )}
        </div>
      </div>
    );
  }

  // No subscription
  if (!appConfig.hasSubscription) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
        <h3 className="mb-2 text-xl font-bold text-dark-100">
          {t('subscription.devicesSection', 'Устройства')}
        </h3>
        <p className="mb-4 text-dark-400">{t('subscription.connection.noSubscription')}</p>
        <button onClick={handleGoBack} className="btn-primary px-6 py-2">
          {t('common.close')}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <InstallationGuide
        headerContent={<HomeDevicesSection />}
        mirrorSelector={<MirrorSelector selection={mirrorSelection} />}
        appConfig={appConfig}
        onOpenDeepLink={openDeepLink}
        isTelegramWebApp={isTelegramWebApp}
        onGoBack={handleGoBack}
        onOpenQR={handleOpenQR}
        username={user?.username ?? undefined}
      />
    </div>
  );
}
