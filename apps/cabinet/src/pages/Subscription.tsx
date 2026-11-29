import { useAuthStore } from '@/store/auth';
import { useState, useEffect, useRef, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { balanceApi } from '../api/balance';
import { subscriptionApi } from '../api/subscription';
import { WebBackButton } from '../components/WebBackButton';
import SubscriptionCardActive from '../components/dashboard/SubscriptionCardActive';
import SubscriptionCardExpired from '../components/dashboard/SubscriptionCardExpired';
import { useTheme } from '../hooks/useTheme';
import { getGlassColors } from '../utils/glassTheme';
import { useCloseOnSuccessNotification } from '../store/successNotification';
import PurchaseCTAButton from '../components/subscription/PurchaseCTAButton';
import { showsAddonOptions } from '../utils/legacySubscription';
import { TrashIcon } from '../components/icons';
import { usePurchasablePlans } from '@/hooks/usePurchasablePlans';
import { DailyPausePanel } from '../components/subscription/manage/DailyPausePanel';
import {
  canReissueLink,
  ReissueLinkButton,
} from '../components/subscription/manage/ReissueLinkButton';
import { DeviceTopupSheet } from '../components/subscription/sheets/DeviceTopupSheet';
import { DeviceReductionSheet } from '../components/subscription/sheets/DeviceReductionSheet';
import { TrafficTopupSheet } from '../components/subscription/sheets/TrafficTopupSheet';
import { ServerManagementSheet } from '../components/subscription/sheets/ServerManagementSheet';
import { DeleteSubscriptionSheet } from '../components/subscription/sheets/DeleteSubscriptionSheet';
import { PageSkeleton, Skeleton } from '@/components/ui/skeleton';
import { safeLocal } from '../utils/safeStorage';
import { trafficRetryCooldownTimestamp } from '../utils/trafficRefreshCooldown';

export default function Subscription() {
  const userId = useAuthStore((state) => state.user?.id);
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { subscriptionId: subIdParam } = useParams<{ subscriptionId?: string }>();
  const parsedSubscriptionId =
    subIdParam && /^\d+$/.test(subIdParam) ? Number(subIdParam) : undefined;
  const subscriptionId =
    parsedSubscriptionId && parsedSubscriptionId > 0 ? parsedSubscriptionId : undefined;
  const [searchParams, setSearchParams] = useSearchParams();
  const { isDark } = useTheme();
  const g = getGlassColors(isDark);
  const [showDeleteSheet, setShowDeleteSheet] = useState(false);

  // Device/traffic topup state
  const [showDeviceTopup, setShowDeviceTopup] = useState(false);
  const [devicesToAdd, setDevicesToAdd] = useState(1);
  const [showDeviceReduction, setShowDeviceReduction] = useState(false);
  const [targetDeviceLimit, setTargetDeviceLimit] = useState<number>(1);
  const [showTrafficTopup, setShowTrafficTopup] = useState(
    () => searchParams.get('action') === 'traffic',
  );
  const [selectedTrafficPackage, setSelectedTrafficPackage] = useState<number | null>(null);
  const [showServerManagement, setShowServerManagement] = useState(false);
  const [selectedServersToUpdate, setSelectedServersToUpdate] = useState<string[]>([]);

  // Revoke (reissue) cooldown state
  const [trafficData, setTrafficData] = useState<{
    traffic_used_gb: number;
    traffic_used_percent: number;
    is_unlimited: boolean;
    traffic_accounting_mode?: 'legacy' | 'managed';
    traffic_remaining_gb?: number | null;
    base_traffic_remaining_gb?: number | null;
    next_traffic_refresh_at?: string | null;
  } | null>(null);

  // Detect multi-tariff mode from cached subscriptions-list
  const { data: multiSubData } = useQuery({
    queryKey: ['subscriptions-list'],
    queryFn: () => subscriptionApi.getSubscriptions(),
    staleTime: 60_000,
  });
  const isMultiTariff = multiSubData?.multi_tariff_enabled ?? false;

  const {
    data: subscriptionResponse,
    isLoading,
    isError: subscriptionError,
    error: subscriptionFailure,
    refetch: refetchSubscription,
  } = useQuery({
    queryKey: ['subscription', subscriptionId, userId],
    queryFn: () => subscriptionApi.getSubscription(subscriptionId),
    enabled: Boolean(subscriptionId),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const subscription = subscriptionResponse?.subscription ?? null;
  const usesExpiredCard = Boolean(
    subscription &&
      (subscription.is_expired || subscription.status === 'disabled' || subscription.is_limited),
  );
  const { data: balanceData } = useQuery({
    queryKey: ['balance'],
    queryFn: balanceApi.getBalance,
    enabled: usesExpiredCard,
    staleTime: 60_000,
  });

  // Purchase options (needed for balance_kopeks in device/traffic/server management)
  const purchaseOptionsQuery = useQuery({
    queryKey: ['purchase-options', subscriptionId],
    queryFn: () => subscriptionApi.getPurchaseOptions(subscriptionId),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const purchaseOptions = purchaseOptionsQuery.data;
  const { canBuy: canBuyPlans } = usePurchasablePlans();

  const isTariffsMode = purchaseOptions?.sales_mode === 'tariffs';
  // This is the same API availability check that each action uses internally.
  // Do not display add-ons which the operator or the tariff has disabled.
  const addonsEligible = Boolean(subscription && showsAddonOptions(subscription));
  const { data: addDevicesOffer } = useQuery({
    queryKey: ['device-price', 1, subscriptionId],
    queryFn: () => subscriptionApi.getDevicePrice(1, subscriptionId),
    enabled: addonsEligible && subscription?.device_limit !== 0,
    staleTime: 30_000, refetchOnWindowFocus: true, retry: false,
  });
  const { data: reductionOffer } = useQuery({
    queryKey: ['device-reduction-info', subscriptionId],
    queryFn: () => subscriptionApi.getDeviceReductionInfo(subscriptionId),
    enabled: addonsEligible && subscription?.device_limit !== 0,
    staleTime: 30_000, refetchOnWindowFocus: true, retry: false,
  });
  const { data: topupPackages } = useQuery({
    queryKey: ['traffic-packages', subscriptionId],
    queryFn: () => subscriptionApi.getTrafficPackages(subscriptionId),
    enabled: addonsEligible && (subscription?.traffic_limit_gb ?? 0) > 0,
    staleTime: 30_000, refetchOnWindowFocus: true, retry: false,
  });
  const { data: manageCountries } = useQuery({
    queryKey: ['countries', subscriptionId],
    queryFn: () => subscriptionApi.getCountries(subscriptionId),
    enabled: addonsEligible && purchaseOptions?.sales_mode === 'classic',
    staleTime: 30_000, refetchOnWindowFocus: true, retry: false,
  });
  const showAddDevices = addonsEligible && addDevicesOffer?.available === true;
  const showReduceDevices = addonsEligible && reductionOffer?.available === true &&
    reductionOffer.can_reduce > 0;
  const showBuyTraffic = addonsEligible && (topupPackages?.length ?? 0) > 0;
  const showManageServers = addonsEligible && purchaseOptions?.sales_mode === 'classic' &&
    Boolean(manageCountries?.countries.some((country) => country.is_available || country.is_connected));
  const hasAvailableAddons = showAddDevices || showReduceDevices ||
    showBuyTraffic || showManageServers;

  // Devices query for the home-style summary card. Keep the same cache key as
  // the device-management view so navigating between them reuses the result.
  const { data: devicesData } = useQuery({
    queryKey: ['devices', subscriptionId],
    queryFn: () => subscriptionApi.getDevices(subscriptionId),
    enabled: !!subscription,
  });

  // Pause subscription mutation
  // Auto-close all modals/forms when success notification appears
  const handleCloseAllModals = useCallback(() => {
    setShowDeviceTopup(false);
    setShowDeviceReduction(false);
    setShowTrafficTopup(false);
    setShowServerManagement(false);
  }, []);
  useCloseOnSuccessNotification(handleCloseAllModals);

  // (device price + purchase moved into <DeviceTopupSheet>)
  // (device reduction info + mutation moved into <DeviceReductionSheet>)

  // (traffic packages + purchase moved into <TrafficTopupSheet>)
  // (countries query + update mutation moved into <ServerManagementSheet>)

  // Traffic refresh mutation
  const refreshTrafficMutation = useMutation({
    mutationFn: () => subscriptionApi.refreshTraffic(subscriptionId),
    onSuccess: (data) => {
      setTrafficData({
        traffic_used_gb: data.traffic_used_gb,
        traffic_used_percent: data.traffic_used_percent,
        is_unlimited: data.is_unlimited,
        traffic_accounting_mode: data.traffic_accounting_mode,
        traffic_remaining_gb: data.traffic_remaining_gb,
        base_traffic_remaining_gb: data.base_traffic_remaining_gb,
        next_traffic_refresh_at: data.next_traffic_refresh_at,
      });
      safeLocal.setItem(`traffic_refresh_ts_${subscriptionId ?? 'default'}`, Date.now().toString());
      queryClient.invalidateQueries({ queryKey: ['subscription', subscriptionId] });
    },
    onError: (error) => {
      const cooldownTimestamp = trafficRetryCooldownTimestamp(error);
      if (cooldownTimestamp !== null) {
        safeLocal.setItem(
          `traffic_refresh_ts_${subscriptionId ?? 'default'}`,
          String(cooldownTimestamp),
        );
      }
    },
  });

  // Track if we've already triggered auto-refresh this session
  const hasAutoRefreshed = useRef(false);

  // Auto-refresh traffic on mount (with 30s caching)
  useEffect(() => {
    if (!subscription) return;
    if (hasAutoRefreshed.current) return;
    hasAutoRefreshed.current = true;

    const lastRefresh = safeLocal.getItem(`traffic_refresh_ts_${subscriptionId ?? 'default'}`);
    const now = Date.now();
    const cacheMs = 30 * 1000;

    if (lastRefresh && now - parseInt(lastRefresh, 10) < cacheMs) return;

    refreshTrafficMutation.mutate();
  }, [subscription, refreshTrafficMutation, subscriptionId]);

  // A detail route must have a valid, explicit ID; never fall back to another row.
  if (!subscriptionId) return <Navigate to="/subscriptions" replace />;

  if (isLoading) {
    return (
      <PageSkeleton leading={1} titleWidth="w-48">
        <Skeleton variant="card" className="h-64" />
        <Skeleton variant="card" count={2} className="h-20" />
      </PageSkeleton>
    );
  }

  if (subscriptionError) {
    return (
      <div className="mx-auto max-w-lg p-6 text-center" role="alert">
        <h2 className="mb-2 text-xl font-bold text-dark-50">
          {(subscriptionFailure as { response?: { status?: number } })?.response?.status === 404
            ? t('subscription.notFound', 'Подписка не найдена')
            : t('subscription.loadError', 'Не удалось загрузить подписку')}
        </h2>
        <p className="mb-5 text-sm text-dark-400">
          {(subscriptionFailure as { response?: { status?: number } })?.response?.status === 404
            ? t('subscription.notFoundDesc', 'Подписка удалена или недоступна')
            : t('lite.error.hint', 'Проверьте связь и повторите')}
        </p>
        <div className="flex justify-center gap-3">
          <button
            type="button"
            onClick={() => void refetchSubscription()}
            className="rounded-xl bg-accent-500 px-5 py-2.5 text-sm font-medium text-on-accent"
          >
            {t('common.retry', 'Повторить')}
          </button>
          <button
            type="button"
            onClick={() => navigate('/subscriptions')}
            className="rounded-xl border border-dark-600 px-5 py-2.5 text-sm text-dark-100"
          >
            {t('subscription.backToList', 'Мои подписки')}
          </button>
        </div>
      </div>
    );
  }

  if (!subscription && subscriptionId) {
    return (
      <div className="mx-auto max-w-lg p-4 text-center">
        <div className="mb-4 text-4xl">😕</div>
        <h2 className="mb-2 text-xl font-bold text-dark-50">
          {t('subscription.notFound', 'Подписка не найдена')}
        </h2>
        <p className="mb-4 text-sm text-dark-50/60">
          {t('subscription.notFoundDesc', 'Возможно, подписка была удалена или не существует')}
        </p>
        <button
          onClick={() => navigate('/subscriptions')}
          className="rounded-xl bg-accent-500 px-6 py-2.5 text-sm font-medium text-on-accent"
        >
          {t('subscription.backToList', 'Мои подписки')}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page title */}
      <div className="flex items-center gap-3">
        <WebBackButton to={isMultiTariff ? '/subscriptions' : '/'} />
        <h1 className="video-readable-heading text-2xl font-bold text-dark-50 sm:text-3xl">
          {isMultiTariff && subscription?.tariff_name
            ? subscription.tariff_name
            : t('subscription.title')}
        </h1>
      </div>

      {/* Current Subscription */}
      {subscription ? (
        subscription.is_expired || subscription.status === 'disabled' || subscription.is_limited ? (
          <SubscriptionCardExpired
            subscription={subscription}
            balanceKopeks={balanceData?.balance_kopeks ?? 0}
            balanceRubles={balanceData?.balance_rubles ?? 0}
          />
        ) : (
          <SubscriptionCardActive
            subscription={subscription}
            trafficData={trafficData}
            connectedDevices={devicesData?.total ?? 0}
            showTariffLink={false}
          />
        )
      ) : (
        <div
          className="relative overflow-hidden rounded-3xl py-12 text-center"
          style={{
            background: g.cardBg,
            border: `1px solid ${g.cardBorder}`,
            boxShadow: g.shadow,
          }}
        >
          <div
            className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl"
            style={{ background: g.hoverBg, color: g.textFaint }}
          >
            <TrashIcon className="h-8 w-8" />
          </div>
          <div className="text-sm text-dark-400">{t('subscription.noSubscription')}</div>
        </div>
      )}

      {/* Daily Subscription Pause */}
      {subscription?.is_daily && !subscription.is_trial && (
        <div
          className="relative overflow-hidden rounded-3xl"
          style={{
            background: g.cardBg,
            border: `1px solid ${g.cardBorder}`,
            boxShadow: g.shadow,
            padding: '24px 28px',
          }}
        >
          <DailyPausePanel subscription={subscription} subscriptionId={subscriptionId} />
        </div>
      )}

      {/* Purchase / Renewal CTA */}
      {purchaseOptionsQuery.isSuccess && (
        <PurchaseCTAButton
          subscription={subscription}
          isMultiTariff={isMultiTariff}
          isTariffsMode={isTariffsMode}
          canBuyPlans={canBuyPlans}
          canSwitchTariff={purchaseOptions?.sales_mode === 'tariffs'
            ? purchaseOptions.subscription_on_free_tariff !== true &&
              (purchaseOptions.tariff_switch_upgrade_enabled !== false ||
               purchaseOptions.tariff_switch_downgrade_enabled !== false) &&
              purchaseOptions.tariffs.some((tariff) =>
                tariff.is_available && !tariff.is_purchased && tariff.id !== subscription?.tariff_id)
            : false}
        />
      )}

      {/* Delete expired subscription */}
      {isMultiTariff &&
        subscription &&
        !subscription.is_active &&
        !subscription.is_trial &&
        !subscription.is_limited && (
          <div className="space-y-3">
            <DeleteSubscriptionSheet
              subscriptionId={subscription.id}
              open={showDeleteSheet}
              onOpen={() => setShowDeleteSheet(true)}
              onClose={() => setShowDeleteSheet(false)}
              textSecondary={g.textSecondary}
              onDeleted={() => {
                queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
                navigate('/subscriptions', { replace: true });
              }}
            />
          </div>
        )}

      {/* Available paid add-ons; each button disappears when its API says unavailable. */}
      {subscription && hasAvailableAddons && (
        <section
          className="relative overflow-hidden rounded-3xl space-y-3"
          style={{
            background: g.cardBg,
            border: `1px solid ${g.cardBorder}`,
            boxShadow: g.shadow,
            padding: '20px',
          }}
        >
          <h2 className="mb-3 text-base font-bold tracking-tight text-dark-50">
            {t('subscription.additionalOptions.title')}
          </h2>
          {showAddDevices && (
            <DeviceTopupSheet
              open={showDeviceTopup}
              onOpen={() => setShowDeviceTopup(true)}
              onClose={() => setShowDeviceTopup(false)}
              subscription={subscription}
              subscriptionId={subscriptionId}
              devicesToAdd={devicesToAdd}
              onDevicesToAddChange={setDevicesToAdd}
              purchaseOptions={purchaseOptions}
              isDark={isDark}
            />
          )}
          {showReduceDevices && (
            <DeviceReductionSheet
              open={showDeviceReduction}
              onOpen={() => setShowDeviceReduction(true)}
              onClose={() => setShowDeviceReduction(false)}
              subscriptionPresent
              subscriptionId={subscriptionId}
              targetDeviceLimit={targetDeviceLimit}
              onTargetDeviceLimitChange={setTargetDeviceLimit}
              isDark={isDark}
            />
          )}
          {showBuyTraffic && (
            <TrafficTopupSheet
              open={showTrafficTopup}
              onOpen={() => setShowTrafficTopup(true)}
              onClose={() => {
                setShowTrafficTopup(false);
                if (searchParams.get('action') === 'traffic') {
                  const nextParams = new URLSearchParams(searchParams);
                  nextParams.delete('action');
                  setSearchParams(nextParams, { replace: true });
                }
              }}
              subscription={subscription}
              subscriptionId={subscriptionId}
              selectedTrafficPackage={selectedTrafficPackage}
              onSelectedTrafficPackageChange={setSelectedTrafficPackage}
              purchaseOptions={purchaseOptions}
              isDark={isDark}
            />
          )}
          {showManageServers && (
            <ServerManagementSheet
              open={showServerManagement}
              onOpen={() => setShowServerManagement(true)}
              onClose={() => setShowServerManagement(false)}
              subscription={subscription}
              subscriptionId={subscriptionId}
              selectedServers={selectedServersToUpdate}
              onSelectedServersChange={setSelectedServersToUpdate}
              purchaseOptions={purchaseOptions}
              isDark={isDark}
            />
          )}
        </section>
      )}

      {/* Reissue Subscription — standalone block, not dependent on device_limit */}
      {subscription && canReissueLink(subscription) && (
        <div
          className="relative overflow-hidden rounded-3xl"
          style={{
            background: g.cardBg,
            border: `1px solid ${g.cardBorder}`,
            boxShadow: g.shadow,
            padding: '16px 20px',
          }}
        >
          <ReissueLinkButton subscription={subscription} subscriptionId={subscriptionId} />
        </div>
      )}
    </div>
  );
}
