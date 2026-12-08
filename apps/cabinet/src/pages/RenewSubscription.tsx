import { getLocalizedApiErrorMessage } from '../utils/api-error-display';
import { isUncertainPurchaseOutcome } from '@/utils/api-error';
import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { subscriptionApi } from '../api/subscription';
import { useTheme } from '../hooks/useTheme';
import { getGlassColors } from '../utils/glassTheme';
import { getMonthlyPriceKopeks } from '../utils/pricing';
import { pickBestValue } from '../utils/bestValue';
import { useCurrency } from '../hooks/useCurrency';
import { useHaptic } from '../platform';
import InsufficientBalancePrompt from '../components/InsufficientBalancePrompt';
import { WebBackButton } from '../components/WebBackButton';
import { BEST_VALUE_BORDER, BestValueBadge } from '../components/subscription/BestValueBadge';
import { PageSkeleton, Skeleton } from '../components/ui/skeleton';
import { useSuccessNotification } from '../store/successNotification';
import { DailyPausePanel } from '../components/subscription/manage/DailyPausePanel';
import {
  canOpenTariffSwitch,
  needsTariff,
  subscriptionDetailsPath,
  tariffSelectionPath,
} from '../utils/legacySubscription';

export default function RenewSubscription() {
  const { subscriptionId } = useParams<{ subscriptionId: string }>();
  const [searchParams] = useSearchParams();
  const subId = subscriptionId ? Number(subscriptionId) : undefined;
  const rawInitialPeriodDays = searchParams.get('periodDays');
  const initialPeriodDays = rawInitialPeriodDays ? Number.parseInt(rawInitialPeriodDays, 10) : NaN;

  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isDark } = useTheme();
  const g = getGlassColors(isDark);
  const { formatAmount, currencySymbol } = useCurrency();
  const { impact } = useHaptic();

  const [selectedPeriod, setSelectedPeriod] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Load subscription detail for tariff name
  const {
    data: subscriptionResponse,
    isLoading: isSubscriptionLoading,
    isError: subscriptionError,
    error: subscriptionFailure,
    refetch: refetchSubscription,
  } = useQuery({
    queryKey: ['subscription', subId],
    queryFn: () => subscriptionApi.getSubscription(subId),
    enabled: !!subId,
    retry: false,
    staleTime: 30_000,
  });
  const subscription = subscriptionResponse?.subscription ?? null;

  // Load renewal options
  const {
    data: options,
    isLoading,
    isError: optionsError,
    refetch: refetchOptions,
  } = useQuery({
    queryKey: ['renewal-options', subId],
    queryFn: () => subscriptionApi.getRenewalOptions(subId),
    enabled: !!subId && !!subscription && !(subscription.is_daily && !subscription.is_trial),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });

  // Отмеченный оператором вариант выбираем сразу, как только приехал список.
  // Если пользователь вернулся с пополнения баланса — восстанавливаем его период из URL.
  useEffect(() => {
    if (selectedPeriod !== null || !options) return;
    if (Number.isFinite(initialPeriodDays) && initialPeriodDays > 0) {
      const requested = options.find((opt) => opt.period_days === initialPeriodDays);
      if (requested) {
        setSelectedPeriod(requested.period_days);
        return;
      }
    }
    const best = pickBestValue(options);
    if (best) setSelectedPeriod(best.period_days);
  }, [options, selectedPeriod, initialPeriodDays]);

  // Load balance
  const { data: purchaseOptions } = useQuery({
    queryKey: ['purchase-options', subId],
    queryFn: () => subscriptionApi.getPurchaseOptions(subId),
    staleTime: 0,
  });
  const balanceKopeks = purchaseOptions?.balance_kopeks ?? 0;
  const showSuccess = useSuccessNotification((state) => state.show);

  const renewMutation = useMutation({
    retry: false,
    mutationFn: (periodDays: number) =>
      subscriptionApi.renewSubscription(periodDays, subId, subscription?.end_date),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ['subscription', subId] });
      void queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
      void queryClient.invalidateQueries({ queryKey: ['renewal-options', subId] });
      void queryClient.invalidateQueries({ queryKey: ['purchase-options', subId] });
      void queryClient.invalidateQueries({ queryKey: ['balance'] });
      showSuccess({
        type: 'subscription_renewed',
        amountKopeks: result.amount_paid_kopeks,
        expiresAt: result.new_end_date,
        tariffName: subscription?.tariff_name,
      });
      if (subId != null) navigate(subscriptionDetailsPath(subId), { replace: true });
    },
    onError: (err: unknown) => {
      if (isUncertainPurchaseOutcome(err)) {
        setError(t('subscription.purchaseOutcomeUnknown'));
        return;
      }
      const detail =
        err && typeof err === 'object' && 'response' in err
          ? ((err as { response?: { data?: { detail?: unknown } } }).response?.data?.detail ?? null)
          : null;

      if (detail && typeof detail === 'object' && 'code' in (detail as Record<string, unknown>)) {
        const typed = detail as { code: string; missing_amount?: number };
        if (typed.code === 'insufficient_funds' && typed.missing_amount) {
          setError(`insufficient:${typed.missing_amount}`);
          return;
        }
      }
      setError(getLocalizedApiErrorMessage(err, t('common.error'), t));
    },
  });

  const handleRenew = (periodDays: number) => {
    impact('medium');
    setError(null);
    renewMutation.mutate(periodDays);
  };

  if (!subId) {
    return <Navigate to="/subscriptions" replace />;
  }

  // Старая подписка (куплена в классике, тарифа нет): продлевать нечего, бот
  // отдаёт пустой список — уводим на витрину тарифов с этой подпиской.
  if (needsTariff(subscription)) {
    return <Navigate to={tariffSelectionPath(subId)} replace />;
  }

  if (isLoading || isSubscriptionLoading) {
    return (
      <PageSkeleton leading={1} titleWidth="w-56" className="space-y-5">
        <Skeleton variant="card" className="h-16" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Skeleton variant="card" count={4} className="h-20" />
        </div>
      </PageSkeleton>
    );
  }

  if (subscriptionError) {
    return (
      <div
        className="mx-auto max-w-lg rounded-2xl p-6 text-center"
        role="alert"
        style={{ background: g.cardBg, border: `1px solid ${g.cardBorder}` }}
      >
        <p className="mb-4 text-dark-300">
          {(subscriptionFailure as { response?: { status?: number } })?.response?.status === 404
            ? t('subscription.notFound', 'Подписка не найдена')
            : t('subscription.loadError', 'Не удалось загрузить подписку')}
        </p>
        <div className="flex justify-center gap-3">
          <button
            onClick={() => void refetchSubscription()}
            className="rounded-xl bg-accent-500 px-5 py-2.5 text-sm text-on-accent"
          >
            {t('common.retry', 'Повторить')}
          </button>
          <button
            onClick={() => navigate('/subscriptions')}
            className="rounded-xl border border-dark-600 px-5 py-2.5 text-sm text-dark-100"
          >
            {t('subscription.backToList', 'Мои подписки')}
          </button>
        </div>
      </div>
    );
  }

  if (!subscription) {
    return (
      <div role="status" className="rounded-2xl p-6 text-center text-dark-300">
        {t('subscription.notFound', 'Подписка не найдена')}
      </div>
    );
  }

  const insufficientMatch = error?.match(/^insufficient:(\d+)$/);
  const serverMissingAmount = insufficientMatch ? Number(insufficientMatch[1]) : null;
  const selectedOption = options?.find((option) => option.period_days === selectedPeriod) ?? null;
  const proactiveMissingAmount =
    selectedOption && purchaseOptions !== undefined && selectedOption.price_kopeks > balanceKopeks
      ? selectedOption.price_kopeks - balanceKopeks
      : null;
  const missingAmount = proactiveMissingAmount ?? serverMissingAmount;

  return (
    <div className="space-y-5">
      {/* Title */}
      <div className="flex items-center gap-3">
        <WebBackButton to={subscriptionDetailsPath(subId)} />
        <div>
          <h1 className="text-2xl font-bold" style={{ color: g.text }}>
            {t('subscription.extend', 'Продлить подписку')}
          </h1>
          {subscription?.tariff_name && (
            <p className="mt-1 text-sm" style={{ color: g.textSecondary }}>
              {subscription.tariff_name}
            </p>
          )}
        </div>
      </div>

      {/* Balance */}
      <div
        className="flex items-center justify-between rounded-2xl p-4"
        style={{ background: g.cardBg, border: `1px solid ${g.cardBorder}` }}
      >
        <span className="text-sm" style={{ color: g.textSecondary }}>
          {t('common.balance', 'Баланс')}
        </span>
        <span className="text-base font-semibold" style={{ color: g.text }}>
          {formatAmount(balanceKopeks / 100)}
          {'\u00A0'}
          {currencySymbol}
        </span>
      </div>

      {/* Daily subscriptions use daily billing, not period renewal. */}
      {subscription?.is_daily && !subscription.is_trial ? (
        <section
          className="space-y-4 rounded-2xl p-6"
          style={{ background: g.cardBg, border: `1px solid ${g.cardBorder}` }}
        >
          <p className="text-sm text-dark-300">{t('subscription.dailyRenewalExplanation')}</p>
          <p className="text-base font-semibold text-dark-50">
            {t('subscription.dailyRenewalPrice', {
              price: `${formatAmount((subscription.daily_price_kopeks ?? 0) / 100)}\u00A0${currencySymbol}`,
            })}
          </p>
          <DailyPausePanel subscription={subscription} subscriptionId={subId} />
          {canOpenTariffSwitch(subscription) && (
            <Link className="btn-secondary w-full" to={tariffSelectionPath(subId)}>
              {t('subscription.switchTariff.title')}
            </Link>
          )}
        </section>
      ) : optionsError ? (
        <div
          className="rounded-2xl p-6 text-center"
          role="alert"
          style={{ background: g.cardBg, border: `1px solid ${g.cardBorder}` }}
        >
          <p className="mb-4" style={{ color: g.textSecondary }}>
            {t('subscription.loadError', 'Не удалось загрузить варианты продления')}
          </p>
          <button
            onClick={() => void refetchOptions()}
            className="rounded-xl bg-accent-500 px-5 py-2.5 text-sm font-medium text-on-accent"
          >
            {t('common.retry', 'Повторить')}
          </button>
        </div>
      ) : !options || options.length === 0 ? (
        <div
          className="rounded-2xl p-6 text-center"
          style={{ background: g.cardBg, border: `1px solid ${g.cardBorder}` }}
        >
          <p style={{ color: g.textSecondary }}>
            {t('subscription.noRenewalOptions', 'Нет доступных вариантов продления')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {options.map((option) => {
            const isSelected = selectedPeriod === option.period_days;
            const canAfford = balanceKopeks >= option.price_kopeks;
            const perMonth = getMonthlyPriceKopeks(option.price_kopeks, option.period_days);
            // Выбранный вариант важнее подсказки: рамка выделения уступает
            // рамке выбора, чтобы не было двух «активных» карточек сразу.
            const isBestValue = Boolean(option.is_highlighted);

            return (
              <button
                key={option.period_days}
                onClick={() => {
                  impact('light');
                  setSelectedPeriod(option.period_days);
                  setError(null);
                }}
                className={`w-full rounded-2xl p-4 text-left transition-all duration-200 ${
                  isBestValue ? 'border-2' : 'border'
                }`}
                style={{
                  background: isSelected
                    ? isDark
                      ? 'rgba(var(--color-accent-400), 0.08)'
                      : 'rgba(var(--color-accent-400), 0.05)'
                    : g.cardBg,
                  borderColor: isBestValue
                    ? BEST_VALUE_BORDER
                    : isSelected
                      ? 'rgb(var(--color-accent-400))'
                      : g.cardBorder,
                  // Выбранный выгодный вариант несёт обе метки: жёлтый контур
                  // снаружи и контур выбора внутри — иначе подсказка пропадала
                  // ровно тогда, когда человек ей последовал.
                  boxShadow:
                    isSelected && isBestValue
                      ? 'inset 0 0 0 2px rgb(var(--color-accent-400))'
                      : undefined,
                }}
              >
                {isBestValue && <BestValueBadge className="mb-2" />}
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-base font-semibold" style={{ color: g.text }}>
                      {option.period_days} {t('subscription.days', 'дней')}
                    </span>
                    {option.discount_percent > 0 && (
                      <span className="ml-2 rounded-full bg-success-400/15 px-2 py-0.5 text-[10px] font-semibold text-success-400">
                        -{option.discount_percent}%
                      </span>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="text-base font-semibold" style={{ color: g.text }}>
                      {option.price_kopeks === 0
                        ? t('subscription.free', 'Бесплатно')
                        : `${formatAmount(option.price_kopeks / 100)}\u00A0${currencySymbol}`}
                    </div>
                    {perMonth !== null && (
                      <div className="text-[11px]" style={{ color: g.textSecondary }}>
                        {formatAmount(perMonth / 100)}
                        {'\u00A0'}
                        {currencySymbol}/{t('subscription.month', 'мес')}
                      </div>
                    )}
                    {option.original_price_kopeks && (
                      <div className="text-[11px] line-through" style={{ color: g.textSecondary }}>
                        {formatAmount(option.original_price_kopeks / 100)}
                        {'\u00A0'}
                        {currencySymbol}
                      </div>
                    )}
                  </div>
                </div>
                {!canAfford && (
                  <div className="mt-1 text-[11px] text-error-400">
                    {t(
                      'subscription.insufficientBalanceAmount',
                      'Недостаточно средств. Не хватает {{missing}}',
                      {
                        missing: `${formatAmount((option.price_kopeks - balanceKopeks) / 100)}\u00A0${currencySymbol}`,
                      },
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Insufficient balance prompt */}
      {!(subscription?.is_daily && !subscription.is_trial) && missingAmount && (
        <InsufficientBalancePrompt
          missingAmountKopeks={missingAmount}
          returnTo={
            selectedPeriod ? `/subscriptions/${subId}/renew?periodDays=${selectedPeriod}` : undefined
          }
        />
      )}

      {/* Error */}
      {error && !serverMissingAmount && (
        <div className="rounded-xl bg-error-400/10 p-3 text-center text-sm text-error-400">
          {error}
        </div>
      )}

      {/* Renew button */}
      {!(subscription?.is_daily && !subscription.is_trial) && selectedPeriod && !missingAmount && (
        <button
          onClick={() => handleRenew(selectedPeriod)}
          disabled={renewMutation.isPending}
          className="w-full rounded-2xl bg-accent-500 py-3.5 text-base font-semibold text-on-accent transition-colors hover:bg-accent-600 disabled:opacity-50"
        >
          {renewMutation.isPending
            ? t('common.processing', 'Обработка...')
            : t('subscription.extend', 'Продлить подписку')}
        </button>
      )}
    </div>
  );
}
