import { getLocalizedApiErrorMessage } from '../utils/api-error-display';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ClipboardIcon, PlusIcon } from '@/components/icons';
import { subscriptionApi } from '../api/subscription';
import { balanceApi } from '../api/balance';
import { useTheme } from '../hooks/useTheme';
import { getGlassColors } from '../utils/glassTheme';
import { useAuthStore } from '../store/auth';

import SubscriptionListCard from '../components/subscription/SubscriptionListCard';
import TrialOfferCard from '../components/dashboard/TrialOfferCard';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { SubscriptionIcon, ChevronRightIcon } from '@/components/icons';
import { usePurchasablePlans } from '@/hooks/usePurchasablePlans';
import { actionTileClass, actionTileIconClass, actionTileTitleClass, actionTileChevronClass, compactActionTileClass } from '@/components/ui/actionTileStyles';

function EmptyState({ onBuy }: { onBuy: () => void }) {
  const { t } = useTranslation();
  const { isDark } = useTheme();
  const g = getGlassColors(isDark);

  return (
    <div
      className="rounded-2xl border p-10 text-center"
      style={{ background: g.cardBg, borderColor: g.cardBorder }}
    >
      <div
        className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl"
        style={{ background: g.innerBg }}
      >
        <ClipboardIcon className="h-8 w-8 opacity-40" />
      </div>
      <h3 className="mb-2 text-xl font-semibold" style={{ color: g.text }}>
        {t('subscriptions.empty', 'Нет подписок')}
      </h3>
      <p className="mb-6 text-sm" style={{ color: g.textSecondary }}>
        {t('subscriptions.emptyDesc', 'У вас пока нет активных подписок')}
      </p>
      <button
        onClick={onBuy}
        className="rounded-xl bg-accent-500 px-8 py-3 text-sm font-medium text-on-accent transition-colors hover:bg-accent-600"
      >
        {t('subscriptions.buy', 'Купить подписку')}
      </button>
    </div>
  );
}

export default function Subscriptions() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isDark } = useTheme();
  const g = getGlassColors(isDark);
  const queryClient = useQueryClient();
  const refreshUser = useAuthStore((state) => state.refreshUser);
  const [trialError, setTrialError] = useState<string | null>(null);
  const { canBuy: canBuyPlans } = usePurchasablePlans();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['subscriptions-list'],
    queryFn: () => subscriptionApi.getSubscriptions(),
    staleTime: 30_000,
    refetchOnMount: 'always',
    retry: false,
  });

  const subscriptions = data?.subscriptions ?? [];
  const isMultiTariff = data?.multi_tariff_enabled ?? false;
  const hasNoSubscriptions = !isLoading && !isError && subscriptions.length === 0;
  // Есть ли хотя бы одна НАСТОЯЩАЯ (платная, не триал) живая подписка. От этого
  // зависит CTA: «+ Купить ещё» — только если уже есть платная; иначе показываем
  // явную «Посмотреть тарифы и купить подписку» (триал/истёкшие — это ещё не покупка).
  const hasActivePaid = subscriptions.some(
    (s) => !s.is_trial && (s.status === 'active' || s.status === 'limited'),
  );
  // Старая подписка (без тарифа при включённых тарифах) в списке: «купить ещё»
  // не предлагаем, её карточка ведёт на переход на тариф.

  // Если у юзера нет подписок — проверяем доступность триала, иначе
  // (в multi-tariff) ему вообще негде увидеть оффер.
  const { data: trialInfo, isLoading: trialLoading } = useQuery({
    queryKey: ['trial-info'],
    queryFn: () => subscriptionApi.getTrialInfo(),
    enabled: hasNoSubscriptions && !isError,
    staleTime: 30_000,
  });

  const { data: balanceData } = useQuery({
    queryKey: ['balance'],
    queryFn: balanceApi.getBalance,
    enabled: hasNoSubscriptions && !!trialInfo?.is_available,
    staleTime: 30_000,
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

  if (isError) {
    return (
      <div
        className="mx-auto max-w-lg rounded-2xl border p-8 text-center"
        role="alert"
        style={{ background: g.cardBg, borderColor: g.cardBorder }}
      >
        <h1 className="mb-2 text-xl font-semibold" style={{ color: g.text }}>
          {t('subscriptions.loadError', 'Не удалось загрузить подписки')}
        </h1>
        <p className="mb-5 text-sm" style={{ color: g.textSecondary }}>
          {t('lite.error.hint', 'Проверьте связь и повторите')}
        </p>
        <button
          onClick={() => void refetch()}
          className="rounded-xl bg-accent-500 px-6 py-2.5 text-sm font-medium text-on-accent"
        >
          {t('common.retry', 'Повторить')}
        </button>
      </div>
    );
  }

  // Single-tariff mode with one subscription: skip list, go directly to detail
  if (data && !isMultiTariff && subscriptions.length === 1) {
    return <Navigate to={`/subscriptions/${subscriptions[0].id}`} replace />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-500/50 text-accent-400">
            <SubscriptionIcon className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="video-readable-heading truncate text-xl font-bold" style={{ color: g.text }}>
              {t('subscriptions.title', 'Мои подписки')}
            </h1>
            <p className="mt-1 text-xs text-dark-400">{t('subscriptions.description')}</p>
          </div>
        </div>
        {/* «+ Купить ещё» — только если уже есть платная активная подписка */}
        {!isLoading && hasActivePaid && canBuyPlans && (
          <button
            onClick={() => navigate('/subscription/purchase')}
            className={compactActionTileClass}
          >
            <PlusIcon className="h-4 w-4 text-accent-400" />
            {t('subscriptions.buyAnother', 'Новый тариф')}
          </button>
        )}
      </header>

      {/* Есть подписки, но платной активной нет (только триал/истёкшие) —
          даём ЯВНУЮ primary-кнопку покупки: мы продаём подписки. */}
      {!isLoading && subscriptions.length > 0 && !hasActivePaid && canBuyPlans && (
        <button onClick={() => navigate('/subscription/purchase')} className={actionTileClass}>
          <span className={actionTileIconClass}><PlusIcon className="size-5" /></span>
          <span className={`min-w-0 flex-1 ${actionTileTitleClass}`}>
            {t('subscriptions.browsePlans', 'Посмотреть тарифы и купить подписку')}
          </span>
          <ChevronRightIcon className={actionTileChevronClass} />
        </button>
      )}

      {/* Loading */}
      {isLoading && (
        <SkeletonGroup className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {[1, 2].map((i) => (
            <Skeleton
              key={i}
              variant="card"
              // Фон и рамку задаёт стеклянная тема, поэтому вариантную заливку гасим.
              className="h-36 border-0 bg-transparent"
              style={{ background: g.innerBg }}
            />
          ))}
        </SkeletonGroup>
      )}

      {/* Empty state: показываем триал, если доступен; иначе — обычный empty */}
      {hasNoSubscriptions && !trialLoading && trialInfo?.is_available && (
        <div className="space-y-4">
          <TrialOfferCard
            trialInfo={trialInfo}
            balanceKopeks={balanceData?.balance_kopeks ?? 0}
            balanceRubles={balanceData?.balance_rubles ?? 0}
            activateTrialMutation={activateTrialMutation}
            trialError={trialError}
          />
          {/* Новый пользователь не обязан активировать триал, чтобы попасть
              в витрину — даём явный путь к покупке подписки. Раньше при
              доступном триале это был единственный экран без кнопки «Купить»
              (Telegram-баг #605056/#605063). */}
          {canBuyPlans && (
            <button onClick={() => navigate('/subscription/purchase')} className={actionTileClass}>
              <span className={actionTileIconClass}><PlusIcon className="size-5" /></span>
              <span className={`min-w-0 flex-1 ${actionTileTitleClass}`}>
                {t('subscriptions.browsePlans', 'Посмотреть тарифы и купить подписку')}
              </span>
              <ChevronRightIcon className={actionTileChevronClass} />
            </button>
          )}
        </div>
      )}
      {hasNoSubscriptions && !trialLoading && !trialInfo?.is_available && canBuyPlans && (
        <EmptyState onBuy={() => navigate('/subscription/purchase')} />
      )}

      {/* Subscription grid */}
      {subscriptions.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:[&>*:last-child:nth-child(odd)]:col-span-2">
          {subscriptions.map((sub) => (
            <SubscriptionListCard
              key={sub.id}
              subscription={sub}
              onClick={() => navigate(`/subscriptions/${sub.id}`)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
