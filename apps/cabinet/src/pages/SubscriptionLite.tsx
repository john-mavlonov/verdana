import { useAuthStore } from '@/store/auth';
import { useSubscriptionMirror } from '@/hooks/useSubscriptionMirror';
import { MirrorSelector } from '@/components/connection/MirrorSelector';
import { hasUnknownManagedTraffic } from '@/utils/trafficAccounting';
import ManagedTrafficSummary from '@/components/subscription/ManagedTrafficSummary';
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { subscriptionApi } from '@/api/subscription';
import { LiteMeter } from '@/components/lite/LiteMeter';
import { LiteRow, LiteRowGroup } from '@/components/lite/LiteRow';
import { AutopayToggle } from '@/components/subscription/manage/AutopayToggle';
import { DailyPausePanel } from '@/components/subscription/manage/DailyPausePanel';
import { RecurringPanels } from '@/components/subscription/manage/RecurringPanels';
import {
  canReissueLink,
  ReissueLinkButton,
} from '@/components/subscription/manage/ReissueLinkButton';
import { DeleteSubscriptionSheet } from '@/components/subscription/sheets/DeleteSubscriptionSheet';
import { DeviceReductionSheet } from '@/components/subscription/sheets/DeviceReductionSheet';
import { DeviceTopupSheet } from '@/components/subscription/sheets/DeviceTopupSheet';
import { ServerManagementSheet } from '@/components/subscription/sheets/ServerManagementSheet';
import { TrafficTopupSheet } from '@/components/subscription/sheets/TrafficTopupSheet';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { useTheme } from '@/hooks/useTheme';
import { copyToClipboard } from '@/utils/clipboard';
import { resolveConnectionUrlForUi } from '@/utils/connectionLink';
import { getGlassColors } from '@/utils/glassTheme';
import {
  canOpenTariffSwitch,
  showsAddonOptions,
  subscriptionDetailsPath,
  tariffSelectionPath,
} from '@/utils/legacySubscription';
import { formatLiteDate } from '@/utils/liteDate';

type OpenPanel = 'traffic' | 'devices' | 'reduce' | 'servers' | 'delete' | null;

/**
 * Компактный экран управления подпиской: короткая сводка, одно основное
 * действие и список второстепенных операций. Для докупок и серверов он
 * переиспользует существующие панели с их запросами и мутациями.
 *
 * Автоплатёж, рекурренты, пауза, перевыпуск и управление устройствами
 * остаются здесь отдельными компактными секциями, а не прячутся за карточкой.
 * Открытие докупок управляется строками: панели получают `open` только когда
 * пользователь выбрал соответствующее действие.
 */
export default function SubscriptionLite() {
  const userId = useAuthStore((state) => state.user?.id);
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { subscriptionId: rawId } = useParams();
  const parsedId = rawId && /^\d+$/.test(rawId) ? Number(rawId) : undefined;
  const subscriptionId = parsedId && parsedId > 0 ? parsedId : undefined;
  const [searchParams, setSearchParams] = useSearchParams();
  const { isDark } = useTheme();
  const glass = getGlassColors(isDark);

  const [panel, setPanel] = useState<OpenPanel>(null);

  const [devicesToAdd, setDevicesToAdd] = useState(1);
  const [targetDeviceLimit, setTargetDeviceLimit] = useState(1);
  const [trafficPackage, setTrafficPackage] = useState<number | null>(null);
  const [servers, setServers] = useState<string[]>([]);

  const {
    data: response,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['subscription', subscriptionId, userId],
    queryFn: () => subscriptionApi.getSubscription(subscriptionId),
    enabled: Boolean(subscriptionId),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const subscription = response?.subscription ?? null;

  useEffect(() => {
    if (
      searchParams.get('action') === 'traffic' &&
      subscription &&
      showsAddonOptions(subscription) &&
      subscription.traffic_limit_gb > 0
    ) {
      setPanel('traffic');
    }
  }, [searchParams, subscription]);

  const { data: devices } = useQuery({
    queryKey: ['devices', subscriptionId],
    queryFn: () => subscriptionApi.getDevices(subscriptionId),
    enabled: Boolean(subscription),
  });

  const { data: purchaseOptions } = useQuery({
    queryKey: ['purchase-options', subscriptionId],
    queryFn: () => subscriptionApi.getPurchaseOptions(subscriptionId),
    enabled: Boolean(subscription),
  });

  // Ссылка подписки — та же, что показывает полная страница: иначе в простом
  // виде её не было нигде, и человеку без приложения-импортёра нечего вставить.
  const { data: connectionLink, isLoading: isConnectionLinkLoading } = useQuery({
    queryKey: ['connection-link', subscriptionId, userId],
    queryFn: () => subscriptionApi.getConnectionLink(subscriptionId),
    enabled: Boolean(subscription),
    retry: false,
  });
  const canonicalConnectionUrl = useMemo(
    () =>
      resolveConnectionUrlForUi({
        mode: connectionLink?.connect_mode,
        happSchemeLink: connectionLink?.happ_scheme_link,
        displayLink: connectionLink?.display_link,
        subscriptionUrl: connectionLink?.subscription_url,
        happCryptLink: connectionLink?.happ_cryptolink,
        happCryptoLink: connectionLink?.happ_crypto_link,
        happLink: connectionLink?.happ_link,
        fallbackUrl: isConnectionLinkLoading ? null : (subscription?.subscription_url ?? null),
      }),
    [connectionLink, isConnectionLinkLoading, subscription?.subscription_url],
  );
  const mirrorSelection = useSubscriptionMirror(
    connectionLink,
    canonicalConnectionUrl,
    Boolean(subscription?.hide_subscription_link),
  );
  const connectionUrl = mirrorSelection.url;
  const hidesLink = Boolean(subscription?.hide_subscription_link || connectionLink?.hide_link);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  if (isError) {
    return (
      <div className="mx-auto w-full max-w-lg pt-8">
        <div role="alert">
          <h1 className="video-readable-heading text-[28px] font-bold leading-[1.15] tracking-tight text-dark-50">
            {(error as { response?: { status?: number } })?.response?.status === 404
              ? t('subscription.notFound', 'Подписка не найдена')
              : t('lite.error.load', 'Не удалось загрузить данные')}
          </h1>
          <p className="mt-3 text-[15px] text-dark-400">
            {(error as { response?: { status?: number } })?.response?.status === 404
              ? t('subscription.notFoundDesc', 'Подписка удалена или недоступна')
              : t('lite.error.hint', 'Проверьте связь и повторите')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          className="mt-6 flex w-full items-center justify-center rounded-2xl bg-accent-500 px-5 py-4 text-[15px] font-semibold text-on-accent transition-colors hover:bg-accent-600"
        >
          {t('lite.error.retry', 'Повторить')}
        </button>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-lg">
        <SkeletonGroup className="pb-7 pt-8">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="mt-3 h-5 w-32" />
          <Skeleton className="mt-7 h-1.5 w-full rounded-full" />
        </SkeletonGroup>
        <Skeleton className="h-14 w-full rounded-2xl" />
      </div>
    );
  }

  if (!subscription) {
    return (
      <div className="mx-auto w-full max-w-lg pt-8 text-center" role="status">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-dark-50">
          {t('subscription.notFound', 'Подписка не найдена')}
        </h1>
        <p className="mt-3 text-[15px] text-dark-400">
          {t('subscription.notFoundDesc', 'Возможно, подписка была удалена или не существует')}
        </p>
        <button
          type="button"
          onClick={() => navigate('/subscriptions')}
          className="mt-6 w-full rounded-2xl bg-accent-500 px-5 py-4 text-[15px] font-semibold text-on-accent"
        >
          {t('subscription.backToList', 'Мои подписки')}
        </button>
        <button
          type="button"
          onClick={() => void refetch()}
          className="mt-3 text-sm text-dark-400 underline"
        >
          {t('common.retry', 'Повторить')}
        </button>
      </div>
    );
  }

  const showsAddons = showsAddonOptions(subscription);
  // Пока режим продаж неизвестен, строку «Серверы» не рисуем вовсе: иначе она
  // успевает появиться и тут же исчезнуть, когда приходит ответ о тарифах.
  const managesServers = Boolean(purchaseOptions) && purchaseOptions?.sales_mode !== 'tariffs';
  const sheetProps = {
    open: true,
    onOpen: () => {},
    onClose: () => {
      setPanel(null);
      if (searchParams.get('action') === 'traffic') {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.delete('action');
        setSearchParams(nextParams, { replace: true });
      }
    },
    subscription,
    subscriptionId,
    purchaseOptions,
    isDark,
  };

  return (
    <div className="mx-auto w-full max-w-lg">
      <section className="pb-7 pt-8">
        <h1 className="video-readable-heading text-[28px] font-bold leading-[1.15] tracking-tight text-dark-50">
          {subscription.tariff_name || t('lite.subscription.untitled', 'Подписка')}
        </h1>
        <p className="mt-2 text-[15px] text-dark-400">
          {subscription.is_expired
            ? t('lite.status.expired', { date: formatLiteDate(subscription.end_date) })
            : t('lite.status.active', { date: formatLiteDate(subscription.end_date) })}
        </p>
        <div className="mt-7">
          {hasUnknownManagedTraffic(subscription) ? (
            <div className="h-9" aria-hidden="true" />
          ) : (
            <LiteMeter
              usedGb={subscription.traffic_used_gb}
              limitGb={subscription.traffic_limit_gb}
              usedPercent={subscription.traffic_used_percent}
            />
          )}
          <ManagedTrafficSummary subscription={subscription} />
        </div>
      </section>

      <Link
        to={`/connection?sub=${subscription.id}`}
        className="flex w-full items-center justify-center rounded-2xl bg-accent-500 px-5 py-4 text-[15px] font-semibold text-on-accent transition-colors hover:bg-accent-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-400"
      >
        {t('lite.action.connect')}
      </Link>

      <MirrorSelector selection={mirrorSelection} />
      <div className="mt-6">
        <LiteRowGroup>
          {subscription.is_trial ? (
            // Пробный период не продлевается: «Продлить» вела на экран «Нет
            // вариантов продления». После триала покупают тариф.
            <LiteRow
              to={tariffSelectionPath(subscription.id)}
              label={t('lite.rows.plans', 'Посмотреть тарифы')}
            />
          ) : !subscription.is_daily || !subscription.is_active ? (
            <LiteRow
              to={`/subscriptions/${subscription.id}/renew`}
              label={t('lite.action.renew')}
            />
          ) : null}

          {purchaseOptions?.sales_mode === 'tariffs' && canOpenTariffSwitch(subscription) && (
            <LiteRow
              to={tariffSelectionPath(subscription.id)}
              label={t('subscription.switchTariff.title')}
            />
          )}

          {connectionUrl && !hidesLink && (
            <LiteRow
              onClick={() => {
                void copyToClipboard(connectionUrl).then(() => setCopied(true));
              }}
              label={t('lite.rows.copyLink', 'Скопировать ссылку подписки')}
              value={copied ? t('lite.rows.copied', 'Скопировано') : undefined}
            />
          )}

          {panel === 'traffic' ? (
            <div className="py-4">
              <TrafficTopupSheet
                {...sheetProps}
                selectedTrafficPackage={trafficPackage}
                onSelectedTrafficPackageChange={setTrafficPackage}
              />
            </div>
          ) : (
            showsAddons &&
            subscription.traffic_limit_gb > 0 && (
              <LiteRow
                label={t('lite.rows.buyTraffic', 'Докупить трафик')}
                onClick={() => setPanel('traffic')}
              />
            )
          )}

          {subscription.device_limit !== 0 &&
            (panel === 'devices' ? (
              <div className="py-4">
                <DeviceTopupSheet
                  {...sheetProps}
                  devicesToAdd={devicesToAdd}
                  onDevicesToAddChange={setDevicesToAdd}
                />
              </div>
            ) : (
              showsAddons && (
                <LiteRow
                  label={t('lite.rows.buyDevices', 'Докупить устройства')}
                  value={t('lite.rows.devicesValue', '{{used}} из {{total}}', {
                    used: devices?.total ?? 0,
                    total: subscription.device_limit,
                  })}
                  onClick={() => setPanel('devices')}
                />
              )
            ))}

          {subscription.device_limit !== 0 &&
            (panel === 'reduce' ? (
              <div className="py-4">
                <DeviceReductionSheet
                  open
                  onOpen={() => {}}
                  onClose={() => setPanel(null)}
                  subscriptionPresent={Boolean(subscription)}
                  subscriptionId={subscriptionId}
                  targetDeviceLimit={targetDeviceLimit}
                  onTargetDeviceLimitChange={setTargetDeviceLimit}
                  isDark={isDark}
                />
              </div>
            ) : (
              showsAddons && (
                <LiteRow
                  label={t('lite.rows.reduceDevices', 'Уменьшить число устройств')}
                  onClick={() => setPanel('reduce')}
                />
              )
            ))}

          {panel === 'servers' ? (
            <div className="py-4">
              <ServerManagementSheet
                {...sheetProps}
                selectedServers={servers}
                onSelectedServersChange={setServers}
              />
            </div>
          ) : (
            showsAddons &&
            managesServers && (
              <LiteRow
                label={t('lite.rows.servers', 'Серверы')}
                onClick={() => setPanel('servers')}
              />
            )
          )}

          {/* Блоки ниже сами решают, показываться ли им: автоплатёж не бывает у
              пробных и старых подписок, автосписания — у выключенной фичи,
              перевыпуск — у неактивных, пауза — у непосуточных. Поэтому они
              стоят прямо в списке, а не за строкой, которая вела бы в пустоту. */}
          <AutopayToggle
            subscription={subscription}
            subscriptionId={subscriptionId}
            accentColor="rgb(var(--color-accent-500))"
            offColor="rgba(148, 163, 184, 0.3)"
          />

          <RecurringPanels subscription={subscription} subscriptionId={subscriptionId} />

          {canReissueLink(subscription) && (
            <div className="py-4">
              <ReissueLinkButton subscription={subscription} subscriptionId={subscriptionId} />
            </div>
          )}

          <DailyPausePanel subscription={subscription} subscriptionId={subscriptionId} />

          <LiteRow
            to={subscriptionDetailsPath(subscription.id)}
            label={t('lite.rows.allSettings', 'Все настройки подписки')}
          />
        </LiteRowGroup>
      </div>

      <div className="mt-10">
        {panel === 'delete' ? (
          <DeleteSubscriptionSheet
            subscriptionId={subscription.id}
            open
            onOpen={() => {}}
            onClose={() => setPanel(null)}
            onDeleted={() => navigate('/')}
            textSecondary={glass.textSecondary}
          />
        ) : (
          <button
            type="button"
            onClick={() => setPanel('delete')}
            className="w-full py-4 text-left text-[15px] text-dark-400 transition-colors hover:text-error-400"
          >
            {t('lite.rows.delete', 'Удалить подписку')}
          </button>
        )}
      </div>
    </div>
  );
}
