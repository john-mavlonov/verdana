import { getLocalizedApiErrorMessage } from '../utils/api-error-display';
import { useState, useEffect, useMemo, useRef } from 'react';
import { useQueries, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../store/auth';
import { displayName } from '../utils/displayName';
import { useBlockingStore } from '../store/blocking';
import { subscriptionApi } from '../api/subscription';
import { referralApi } from '../api/referral';
import { balanceApi } from '../api/balance';
import Onboarding, { useOnboarding } from '../components/Onboarding';
import PromoOffersSection from '../components/PromoOffersSection';
import NewsSection from '../components/news/NewsSection';
import SubscriptionCardActive from '../components/dashboard/SubscriptionCardActive';
import SubscriptionCardExpired from '../components/dashboard/SubscriptionCardExpired';
import { subscriptionDetailsPath } from '../utils/legacySubscription';
import TrialOfferCard from '../components/dashboard/TrialOfferCard';
import ReminderCards from '../components/dashboard/ReminderCards';
import StatsGrid from '../components/dashboard/StatsGrid';
import { HomeQuickLinks } from '../components/dashboard/HomeQuickLinks';
import { giftApi } from '../api/gift';
import PendingGiftCard from '../components/dashboard/PendingGiftCard';
import SubscriptionListCard from '../components/subscription/SubscriptionListCard';
import { DeviceLimitSheet } from '../components/subscription/DeviceLimitSheet';
import { API } from '../config/constants';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { safeLocal } from '../utils/safeStorage';
import { trafficRetryCooldownTimestamp } from '../utils/trafficRefreshCooldown';
import { usePurchasablePlans } from '@/hooks/usePurchasablePlans';
import { actionTileClass, actionTileIconClass, actionTileTitleClass, actionTileChevronClass, compactActionTileClass } from '@/components/ui/actionTileStyles';
import { PlusIcon, ChevronRightIcon } from '@/components/icons';

export default function Dashboard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const refreshUser = useAuthStore((state) => state.refreshUser);
  const queryClient = useQueryClient();
  const { isCompleted: isOnboardingCompleted, complete: completeOnboarding } = useOnboarding();
  const [showOnboarding, setShowOnboarding] = useState(false);
  const blockingType = useBlockingStore((state) => state.blockingType);
  const [trialError, setTrialError] = useState<string | null>(null);
  const { canBuy: canBuyPlans } = usePurchasablePlans();

  // Refresh user data on mount
  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  // Fetch balance from API
  const { data: balanceData } = useQuery({
    queryKey: ['balance'],
    queryFn: balanceApi.getBalance,
    staleTime: API.BALANCE_STALE_TIME_MS,
    refetchOnMount: 'always',
  });

  // Multi-tariff: check if user has multiple subscriptions
  const {
    data: multiSubData,
    isLoading: multiSubLoading,
    isError: multiSubError,
    refetch: refetchMultiSub,
  } = useQuery({
    queryKey: ['subscriptions-list'],
    queryFn: () => subscriptionApi.getSubscriptions(),
    staleTime: 60_000,
    retry: false,
  });
  const isMultiTariff = multiSubData?.multi_tariff_enabled ?? false;

  const {
    data: subscriptionResponse,
    isLoading: subLoading,
    isError: subError,
    refetch: refetchSubscription,
  } = useQuery({
    queryKey: ['subscription'],
    queryFn: () => subscriptionApi.getSubscription(),
    retry: false,
    staleTime: API.BALANCE_STALE_TIME_MS,
    refetchOnMount: 'always',
    enabled: !multiSubLoading && !isMultiTariff,
  });

  const subscription = subscriptionResponse?.subscription ?? null;

  const { data: trialInfo, isLoading: trialLoading } = useQuery({
    queryKey: ['trial-info'],
    queryFn: () => subscriptionApi.getTrialInfo(),
    enabled: !multiSubLoading && !subscription && !subLoading,
  });

  const { data: devicesData } = useQuery({
    queryKey: ['devices'],
    queryFn: () => subscriptionApi.getDevices(),
    enabled: !!subscription && !isMultiTariff,
    staleTime: API.BALANCE_STALE_TIME_MS,
  });

  // Плитка «Подключить устройство» на главной живёт в МУЛЬТИТАРИФНОЙ ветке, а
  // запрос выше там выключен: он привязан к одиночной подписке (`subscription`
  // в мультитарифе всегда null). Без отдельного запроса счётчик плитки всегда
  // показывал бы «0 из N», а лимит устройств не срабатывал бы никогда — то
  // есть ровно то, ради чего плитку и добавили, не работало бы.
  // Ключ ['devices', id] — тот же, что на странице подписки, так что кэш общий.
  // Карточки подписок на главной показывают, сколько устройств подключено, и
  // дают подключить ещё. Число устройств живёт в панели, поэтому запрос идёт
  // на каждую показанную подписку; ключ ['devices', id] тот же, что на
  // странице подписки, так что кэш общий и переход туда не стоит сети.
  const visibleSubscriptions = useMemo(
    () => multiSubData?.subscriptions?.slice(0, 3) ?? [],
    [multiSubData],
  );

  const deviceQueries = useQueries({
    queries: visibleSubscriptions.map((sub) => ({
      queryKey: ['devices', sub.id],
      queryFn: () => subscriptionApi.getDevices(sub.id),
      staleTime: API.BALANCE_STALE_TIME_MS,
    })),
  });

  // Подписка, у которой разбираем исчерпанный лимит устройств.
  const [deviceLimitSubId, setDeviceLimitSubId] = useState<number | null>(null);
  const deviceLimitSub = visibleSubscriptions.find((s) => s.id === deviceLimitSubId) ?? null;
  const deviceLimitDevices =
    deviceQueries[visibleSubscriptions.findIndex((s) => s.id === deviceLimitSubId)]?.data;

  const { data: referralInfo, isLoading: refLoading } = useQuery({
    queryKey: ['referral-info'],
    queryFn: referralApi.getReferralInfo,
  });

  const { data: pendingGifts } = useQuery({
    queryKey: ['pending-gifts'],
    queryFn: giftApi.getPendingGifts,
    staleTime: 30_000,
    retry: false,
  });

  const activateTrialMutation = useMutation({
    mutationFn: () => subscriptionApi.activateTrial(),
    onSuccess: () => {
      setTrialError(null);
      queryClient.invalidateQueries({ queryKey: ['subscription'] });
      queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
      queryClient.invalidateQueries({ queryKey: ['trial-info'] });
      queryClient.invalidateQueries({ queryKey: ['balance'] });
      queryClient.invalidateQueries({ queryKey: ['purchase-options'] });
      refreshUser();
    },
    onError: (error: unknown) => {
      setTrialError(getLocalizedApiErrorMessage(error, t('common.error'), t));
    },
  });

  // Traffic refresh data is loaded automatically for each active subscription.
  const [trafficData, setTrafficData] = useState<{
    traffic_used_gb: number;
    traffic_used_percent: number;
    is_unlimited: boolean;
    traffic_accounting_mode?: 'legacy' | 'managed';
    traffic_remaining_gb?: number | null;
    base_traffic_remaining_gb?: number | null;
    next_traffic_refresh_at?: string | null;
  } | null>(null);
  const [trafficDataSubscriptionId, setTrafficDataSubscriptionId] = useState<number | null>(null);
  const trafficDataForSubscription =
    trafficDataSubscriptionId === subscription?.id ? trafficData : null;

  const refreshTrafficMutation = useMutation({
    mutationFn: (subscriptionId: number) => subscriptionApi.refreshTraffic(subscriptionId),
    onSuccess: (data, subscriptionId) => {
      setTrafficData({
        traffic_used_gb: data.traffic_used_gb,
        traffic_used_percent: data.traffic_used_percent,
        is_unlimited: data.is_unlimited,
        traffic_accounting_mode: data.traffic_accounting_mode,
        traffic_remaining_gb: data.traffic_remaining_gb,
        base_traffic_remaining_gb: data.base_traffic_remaining_gb,
        next_traffic_refresh_at: data.next_traffic_refresh_at,
      });
      setTrafficDataSubscriptionId(subscriptionId);
      safeLocal.setItem(`traffic_refresh_ts_${subscriptionId}`, Date.now().toString());
      queryClient.invalidateQueries({ queryKey: ['subscription'] });
    },
    onError: (error, subscriptionId) => {
      const cooldownTimestamp = trafficRetryCooldownTimestamp(
        error,
        Date.now(),
        API.TRAFFIC_CACHE_MS,
      );
      if (cooldownTimestamp !== null) {
        safeLocal.setItem(`traffic_refresh_ts_${subscriptionId}`, String(cooldownTimestamp));
      }
    },
  });

  // Auto-refresh each subscription once per mount, while keeping the existing
  // per-subscription 30-second cache.
  const lastAutoRefreshedSubscriptionId = useRef<number | null>(null);
  const refreshTraffic = refreshTrafficMutation.mutate;

  useEffect(() => {
    const subscriptionId = subscription?.id;
    if (subscriptionId == null) return;
    if (lastAutoRefreshedSubscriptionId.current === subscriptionId) return;
    lastAutoRefreshedSubscriptionId.current = subscriptionId;

    const lastRefresh = safeLocal.getItem(`traffic_refresh_ts_${subscriptionId}`);
    if (lastRefresh && Date.now() - Number(lastRefresh) < API.TRAFFIC_CACHE_MS) return;

    refreshTraffic(subscriptionId);
  }, [subscription?.id, refreshTraffic]);

  // В multi-tariff /cabinet/subscription отключён, поэтому subscriptionResponse=undefined.
  // Используем список из /cabinet/subscriptions/list — пустой массив означает «нет подписок»,
  // и тогда показываем TrialOfferCard. Без этой ветки multi-tariff юзер никогда не видел триал.
  const hasNoSubscription = isMultiTariff
    ? multiSubData !== undefined && (multiSubData.subscriptions?.length ?? 0) === 0
    : subscriptionResponse?.has_subscription === false && !subLoading;

  // Есть ли НАСТОЯЩАЯ (платная, не триал) живая подписка — от этого зависит CTA:
  // «+ Купить ещё» только при наличии платной; иначе явная «Посмотреть тарифы».
  const hasActivePaid = (multiSubData?.subscriptions ?? []).some(
    (s) => !s.is_trial && (s.status === 'active' || s.status === 'limited'),
  );

  // Show onboarding for new users after data loads
  useEffect(() => {
    if (!isOnboardingCompleted && !multiSubLoading && !subLoading && !refLoading && !blockingType) {
      const timer = setTimeout(() => setShowOnboarding(true), 500);
      return () => clearTimeout(timer);
    }
  }, [isOnboardingCompleted, multiSubLoading, subLoading, refLoading, blockingType]);

  const onboardingSteps = useMemo(() => {
    type Placement = 'top' | 'bottom' | 'left' | 'right';
    const steps: Array<{
      target: string;
      title: string;
      description: string;
      placement: Placement;
    }> = [
      {
        target: 'welcome',
        title: t('onboarding.steps.welcome.title'),
        description: t('onboarding.steps.welcome.description'),
        placement: 'bottom',
      },
      {
        target: 'balance',
        title: t('onboarding.steps.balance.title'),
        description: t('onboarding.steps.balance.description'),
        placement: 'bottom',
      },
    ];

    if (subscription?.subscription_url) {
      steps.splice(1, 0, {
        target: 'connect-devices',
        title: t('onboarding.steps.connectDevices.title'),
        description: t('onboarding.steps.connectDevices.description'),
        placement: 'bottom',
      });
    }

    return steps;
  }, [t, subscription]);

  const handleOnboardingComplete = () => {
    completeOnboarding();
    setShowOnboarding(false);
  };

  const userName = displayName(user);

  if (multiSubError || (!isMultiTariff && subError)) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border p-8 text-center" role="alert">
        <h1 className="mb-2 text-xl font-semibold text-dark-50">
          {t('dashboard.loadError', 'Не удалось загрузить данные подписки')}
        </h1>
        <p className="mb-5 text-sm text-dark-400">
          {t('lite.error.hint', 'Проверьте связь и повторите')}
        </p>
        <button
          type="button"
          onClick={() => {
            if (multiSubError) void refetchMultiSub();
            if (!isMultiTariff && subError) void refetchSubscription();
          }}
          className="rounded-xl bg-accent-500 px-6 py-2.5 text-sm font-medium text-on-accent"
        >
          {t('common.retry', 'Повторить')}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div data-onboarding="welcome">
        <h1 className="video-readable-heading text-2xl font-bold text-dark-50 sm:text-3xl">
          {userName ? t('dashboard.welcome', { name: userName }) : t('dashboard.welcomeNoName')}
        </h1>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <p className="video-readable-muted text-dark-400">{t('dashboard.yourSubscription')}</p>
        </div>
      </div>

      {/* Pending Gift Activations */}
      {pendingGifts && pendingGifts.length > 0 && <PendingGiftCard gifts={pendingGifts} />}

      {/* Multi-tariff: show subscription cards (max 3) — только когда подписки
          реально есть. Пустой случай (нет подписок) ведёт блок ниже (триал/покупка),
          иначе кнопка покупки дублировалась. */}
      {isMultiTariff && multiSubData?.subscriptions && multiSubData.subscriptions.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="video-readable-muted text-sm font-medium text-dark-400">
              {t('dashboard.subscriptions', 'Подписки')}
            </span>
            <Link to="/subscriptions" className="video-readable-link text-xs text-accent-400 hover:underline">
              {t('dashboard.manageAll', 'Управление')} →
            </Link>
          </div>
          {visibleSubscriptions.map((sub, index) => (
            <SubscriptionListCard
              key={sub.id}
              subscription={sub}
              onClick={() => navigate(subscriptionDetailsPath(sub.id))}
              connect={{
                connectedDevices: deviceQueries[index]?.data?.total,
                onConnect: () => navigate(`/connection?sub=${sub.id}`),
                onManage: () => setDeviceLimitSubId(sub.id),
              }}
            />
          ))}
          {multiSubData.subscriptions.length > 3 && (
            <Link
              to="/subscriptions"
              className={compactActionTileClass}
            >
              {t('dashboard.showAll', 'Показать все')} ({multiSubData.subscriptions.length})
            </Link>
          )}
          {canBuyPlans && (
            hasActivePaid ? (
              <Link
                to="/subscription/purchase"
                className="video-readable-secondary-action flex w-full items-center justify-center gap-2 rounded-2xl border border-accent-400/20 bg-dark-900/55 p-3.5 text-sm font-medium text-dark-100 transition-all hover:bg-accent-500/25"
              >
                <span className="text-base">+</span>{' '}
                {t('subscriptions.buyAnother', 'Купить ещё тариф')}
              </Link>
            ) : (
              <Link to="/subscription/purchase" className={actionTileClass}>
                <span className={actionTileIconClass}><PlusIcon className="size-5" /></span>
                <span className="min-w-0 flex-1">
                  <span className={actionTileTitleClass}>
                    {t('subscriptions.browsePlans', 'Посмотреть тарифы и купить подписку')}
                  </span>
                </span>
                <ChevronRightIcon className={actionTileChevronClass} />
              </Link>
            )
          )}
        </div>
      )}

      {/* Subscription Status Card — hidden in multi-tariff (managed via /subscriptions) */}
      {!isMultiTariff &&
        (multiSubLoading || subLoading ? (
          <SkeletonGroup className="bento-card">
            <div className="mb-4 flex items-center justify-between">
              <Skeleton className="h-5 w-20" />
              <Skeleton className="h-6 w-16 rounded-full" />
            </div>
            <Skeleton className="mb-3 h-10 w-32" />
            <Skeleton className="mb-3 h-4 w-40" />
            <Skeleton className="h-3 w-full rounded-full" />
            <div className="mt-5">
              <Skeleton className="h-12 w-full rounded-xl" />
            </div>
          </SkeletonGroup>
        ) : subscription?.is_expired ||
          subscription?.status === 'disabled' ||
          subscription?.is_limited ? (
          <SubscriptionCardExpired
            subscription={subscription}
            balanceKopeks={balanceData?.balance_kopeks ?? 0}
            balanceRubles={balanceData?.balance_rubles ?? 0}
          />
        ) : subscription ? (
          <SubscriptionCardActive
            subscription={subscription}
            trafficData={trafficDataForSubscription}
            connectedDevices={devicesData?.total ?? 0}
          />
        ) : null)}

      {/* Нет подписок: показываем триал (если доступен) и ВСЕГДА одну явную
          кнопку покупки. Триал не обязателен, чтобы попасть в витрину — раньше
          при доступном триале это был единственный экран без кнопки покупки
          (Telegram-баг #605056/#605063). Единственная кнопка тут (вместо дубля
          с мульти-тариф блоком). */}
      {hasNoSubscription && !trialLoading && (
        <div className="space-y-3">
          {trialInfo?.is_available && (
            <TrialOfferCard
              trialInfo={trialInfo}
              balanceKopeks={balanceData?.balance_kopeks || 0}
              balanceRubles={balanceData?.balance_rubles || 0}
              activateTrialMutation={activateTrialMutation}
              trialError={trialError}
            />
          )}
          {canBuyPlans && (
            <Link to="/subscription/purchase" className={actionTileClass}>
              <span className={actionTileIconClass}><PlusIcon className="size-5" /></span>
              <span className="min-w-0 flex-1">
                <span className={actionTileTitleClass}>
                  {t('subscriptions.browsePlans', 'Посмотреть тарифы и купить подписку')}
                </span>
              </span>
              <ChevronRightIcon className={actionTileChevronClass} />
            </Link>
          )}
        </div>
      )}

      {/* Основные переходы: баланс, рефералы и поддержка доступны сразу с главной. */}
      <StatsGrid
        balanceRubles={balanceData?.balance_rubles || 0}
        referralCount={referralInfo?.total_referrals || 0}
        earningsRubles={referralInfo?.available_balance_rubles || 0}
        refLoading={refLoading}
      />
      <HomeQuickLinks />

      {/* Promo Offers */}
      <PromoOffersSection />

      {/* Напоминания (админка → Напоминания) */}
      <ReminderCards />

      {/* News Section */}
      <NewsSection />

      {/* Onboarding Tutorial */}
      {showOnboarding && (
        <Onboarding
          steps={onboardingSteps}
          onComplete={handleOnboardingComplete}
          onSkip={handleOnboardingComplete}
        />
      )}

      {deviceLimitSub && (
        <DeviceLimitSheet
          isOpen
          onClose={() => setDeviceLimitSubId(null)}
          subscriptionId={deviceLimitSub.id}
          subscriptionName={deviceLimitSub.tariff_name || t('subscription.defaultName', 'Подписка')}
          deviceLimit={deviceLimitSub.device_limit}
          isTrial={deviceLimitSub.is_trial}
          devices={deviceLimitDevices?.devices ?? []}
          onOpenSubscription={() => {
            setDeviceLimitSubId(null);
            navigate(subscriptionDetailsPath(deviceLimitSub.id));
          }}
        />
      )}
    </div>
  );
}
