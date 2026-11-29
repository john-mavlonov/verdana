import { resolvePayHotTarget } from '@/utils/payhotRecurring';
import { resolveCisPayTarget } from '@/utils/cispayRecurring';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { subscriptionApi } from '../api/subscription';
import { WebBackButton } from '../components/WebBackButton';
import { getGlassColors } from '../utils/glassTheme';
import { useTheme } from '../hooks/useTheme';
import type { Tariff, ClassicPurchaseOptions } from '../types';
import { useCloseOnSuccessNotification } from '../store/successNotification';
import { SwitchTariffSheet } from '../components/subscription/sheets/SwitchTariffSheet';
import { TariffPurchaseForm } from '../components/subscription/purchase/TariffPurchaseForm';
import { canOpenTariffSwitch, needsTariff } from '../utils/legacySubscription';
import { TariffPickerGrid } from '../components/subscription/purchase/TariffPickerGrid';
import { TariffPickerLite } from '../components/subscription/purchase/TariffPickerLite';
import { formatLiteDate } from '@/utils/liteDate';
import { useLiteMode } from '../hooks/useLiteMode';
import { ClassicPurchaseWizard } from '../components/subscription/purchase/ClassicPurchaseWizard';
import { getVisibleTariffs, tariffAction } from '../components/subscription/purchase/tariffAction';
import { ExclamationIcon } from '@/components/icons';
import { PageSkeleton, Skeleton } from '@/components/ui/skeleton';

function SubscriptionPageHeader({ subtitle }: { subtitle: ReactNode }) {
  const { t } = useTranslation();

  return (
    <header className="flex items-start gap-3">
      <WebBackButton to="/" />
      <div className="min-w-0">
        <h1 className="video-readable-heading text-2xl font-bold text-dark-50 sm:text-3xl">
          {t('subscription.title', 'Подписка')}
        </h1>
        <p className="video-readable-muted mt-1 text-sm text-dark-400">{subtitle}</p>
      </div>
    </header>
  );
}

export default function SubscriptionPurchase() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const rawSubscriptionId = searchParams.get('subscriptionId');
  const subscriptionId = rawSubscriptionId ? Number.parseInt(rawSubscriptionId, 10) : undefined;
  const { isDark } = useTheme();
  const g = getGlassColors(isDark);
  // Витрина тарифов в двух видах. Обработчики и данные общие, различается
  // только подача; что делает нажатие — решает tariffAction() внутри обеих.
  const { lite } = useLiteMode();
  const TariffPicker = lite ? TariffPickerLite : TariffPickerGrid;

  // Subscription query (shares cache with /subscription page)
  const {
    data: subscriptionResponse,
    isLoading,
    isError: subscriptionError,
    refetch: refetchSubscription,
  } = useQuery({
    queryKey: ['subscription', subscriptionId],
    queryFn: () => subscriptionApi.getSubscription(subscriptionId),
    enabled: subscriptionId !== undefined,
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });

  // Purchase options
  const {
    data: purchaseOptions,
    isLoading: optionsLoading,
    isError: optionsError,
    refetch: refetchOptions,
  } = useQuery({
    queryKey: ['purchase-options', subscriptionId],
    queryFn: () => subscriptionApi.getPurchaseOptions(subscriptionId),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  // Sales mode detection
  const isTariffsMode = purchaseOptions?.sales_mode === 'tariffs';
  const classicOptions = !isTariffsMode ? (purchaseOptions as ClassicPurchaseOptions) : null;
  const tariffs =
    isTariffsMode && purchaseOptions && 'tariffs' in purchaseOptions ? purchaseOptions.tariffs : [];

  // Multi-tariff: check via subscriptions list query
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
  const subscription =
    isMultiTariff && subscriptionId === undefined
      ? null
      : (subscriptionResponse?.subscription ?? null);
  const isScopedSwitch =
    isTariffsMode &&
    subscriptionId === subscription?.id &&
    canOpenTariffSwitch(subscription) &&
    !(
      purchaseOptions &&
      'subscription_on_free_tariff' in purchaseOptions &&
      purchaseOptions.subscription_on_free_tariff
    );
  const scopedSwitchTariffs = getVisibleTariffs(tariffs, {
    subscription,
    isMultiTariff,
    switchSelection: true,
  });

  // (active promo discount + applyPromoDiscount live in usePromoDiscount;
  //  consumed directly by the sub-components, not threaded as props)

  // (classic-mode state moved into <ClassicPurchaseWizard>)

  // Tariffs mode state
  const [selectedTariff, setSelectedTariff] = useState<Tariff | null>(null);
  const [showTariffPurchase, setShowTariffPurchase] = useState(false);
  const [shouldScrollToPurchase, setShouldScrollToPurchase] = useState(false);
  const didSeedCurrentTariff = useRef(false);

  useEffect(() => {
    if (
      didSeedCurrentTariff.current ||
      subscriptionId === undefined ||
      isLoading ||
      optionsLoading ||
      !multiSubData ||
      !isTariffsMode ||
      isScopedSwitch ||
      !subscription
    ) {
      return;
    }

    didSeedCurrentTariff.current = true;
    const currentTariff = tariffs.find(
      (tariff) => tariff.is_current || tariff.id === subscription.tariff_id,
    );
    if (!currentTariff) return;

    const action = tariffAction({
      tariff: currentTariff,
      subscription,
      purchaseOptions,
      isTariffsMode,
      isMultiTariff,
      subscriptionId,
    });
    if (action === 'extend') {
      setSelectedTariff(currentTariff);
      setShowTariffPurchase(true);
      setShouldScrollToPurchase(false);
    }
  }, [
    isLoading,
    optionsLoading,
    multiSubData,
    isTariffsMode,
    isScopedSwitch,
    subscription,
    tariffs,
    purchaseOptions,
    isMultiTariff,
    subscriptionId,
  ]);
  // (selectedTariffPeriod / customDays / customTrafficGb / useCustomDays /
  //  useCustomTraffic moved into <TariffPurchaseForm>; form remounts with
  //  fresh state via key=tariff.id when the parent picks a new tariff)

  // (tariffPurchaseRef moved into <TariffPurchaseForm>; switch-modal ref
  //  moved into <SwitchTariffSheet>)

  // Tariff switch
  const [switchTariffId, setSwitchTariffId] = useState<number | null>(null);

  // Auto-close all modals on success notification
  const handleCloseAllModals = () => {
    // setShowPurchaseForm moved into <ClassicPurchaseWizard>'s own useCloseOnSuccessNotification
    setShowTariffPurchase(false);
    setShouldScrollToPurchase(false);
    setSwitchTariffId(null);

    setSelectedTariff(null);
    // (selectedTariffPeriod lives inside <TariffPurchaseForm> now; unmount clears it)
  };
  useCloseOnSuccessNotification(handleCloseAllModals);

  // (switch preview query + switchTariffMutation moved into <SwitchTariffSheet>)

  // (tariffPurchaseMutation moved into <TariffPurchaseForm>)
  // (auto-scroll effects: switch-modal into <SwitchTariffSheet>,
  //  tariff-purchase into <TariffPurchaseForm>)

  // (classic-mode helpers moved into <ClassicPurchaseWizard>)

  if (isLoading || optionsLoading || multiSubLoading) {
    return (
      <PageSkeleton leading={1} titleWidth="w-56">
        <Skeleton variant="card" className="h-32" />
        <Skeleton variant="card" count={2} className="h-40" />
      </PageSkeleton>
    );
  }

  if (multiSubError || subscriptionError || optionsError || (!purchaseOptions && !optionsLoading)) {
    return (
      <div className="space-y-6">
        <SubscriptionPageHeader subtitle={t(subscriptionId === undefined ? 'subscription.newPurchaseSubtitle' : 'subscription.purchaseSubtitle')} />
        <div
          className="rounded-3xl p-6 text-center"
          style={{
            background: g.cardBg,
            border: `1px solid ${g.cardBorder}`,
          }}
        >
          <p className="mb-4 text-dark-300">
            {t('subscription.loadError', 'Не удалось загрузить варианты подписки')}
          </p>
          <button
            onClick={() => {
              if (multiSubError) void refetchMultiSub();
              if (subscriptionError) void refetchSubscription();
              if (optionsError) void refetchOptions();
            }}
            className="rounded-xl bg-accent-500 px-6 py-2 text-sm font-medium text-on-accent transition-colors hover:bg-accent-600"
          >
            {t('common.retry')}
          </button>
        </div>
      </div>
    );
  }

  if (isScopedSwitch && subscription && !showTariffPurchase) {
    return (
      <div className="space-y-6">
        <SubscriptionPageHeader
          subtitle={
            <>
              {t('subscription.switchTariff.sourceContext', { name: subscription.tariff_name })}
              {!subscription.is_daily && subscription.end_date && (
                <span className="mt-1 block">
                  {t('subscription.switchTariff.validUntil', {
                    date: formatLiteDate(subscription.end_date),
                  })}
                </span>
              )}
            </>
          }
        />
        <div
          className="relative overflow-hidden rounded-3xl p-5 sm:px-7 sm:py-6"
          style={{ background: g.cardBg, border: `1px solid ${g.cardBorder}`, boxShadow: g.shadow }}
        >
          {switchTariffId === null ? (
            <>
              <p className="mb-5 text-sm text-dark-400">
                {t('subscription.switchTariff.chooseHint')}
              </p>
              {scopedSwitchTariffs.length > 0 ? (
                <TariffPicker
                  tariffs={scopedSwitchTariffs}
                  subscription={subscription}
                  purchaseOptions={purchaseOptions}
                  isTariffsMode={isTariffsMode}
                  isMultiTariff={isMultiTariff}
                  subscriptionId={subscriptionId}
                  switchSelection
                  onSelectTariff={(tariff) => setSwitchTariffId(tariff.id)}
                  onSwitchTariff={setSwitchTariffId}
                />
              ) : (
                <p className="py-4 text-sm text-dark-400">
                  {t('subscription.switchTariff.noAlternatives')}
                </p>
              )}
            </>
          ) : (
            <SwitchTariffSheet
              open
              tariffId={switchTariffId}
              subscriptionId={subscriptionId}
              subscription={subscription}
              tariffs={tariffs}
              onClose={() => setSwitchTariffId(null)}
              onExpiredFallback={(tariff) => {
                didSeedCurrentTariff.current = true;
                setSelectedTariff(tariff);
                setShowTariffPurchase(true);
                setShouldScrollToPurchase(true);
              }}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SubscriptionPageHeader subtitle={t(subscriptionId === undefined ? 'subscription.newPurchaseSubtitle' : 'subscription.purchaseSubtitle')} />

      {/* Tariffs Section */}
      {isTariffsMode && tariffs.length > 0 && (
        <section className="space-y-4">
          <h2 className="px-1 text-lg font-semibold text-dark-50">
            {t('subscription.chooseTariff')}
          </h2>

          {/* Expired subscription notice */}
          {isTariffsMode &&
            purchaseOptions &&
            'subscription_is_expired' in purchaseOptions &&
            purchaseOptions.subscription_is_expired && (
              <div
                className="mb-6 rounded-[14px] p-4"
                style={{
                  background: 'linear-gradient(135deg, rgba(255,59,92,0.08), rgba(255,184,0,0.06))',
                  border: '1px solid rgba(255,59,92,0.15)',
                }}
              >
                <div className="flex items-start gap-3">
                  <div
                    className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-[10px]"
                    style={{
                      background: 'rgba(255,59,92,0.12)',
                      color: 'rgb(var(--color-critical-500))',
                    }}
                  >
                    <ExclamationIcon className="h-4 w-4" />
                  </div>
                  <div>
                    <div
                      className="text-sm font-semibold"
                      style={{ color: 'rgb(var(--color-critical-500))' }}
                    >
                      {t('subscription.expiredBanner.title')}
                    </div>
                    <div className="mt-1 text-[12px] text-dark-400">
                      {t('subscription.expiredBanner.selectTariff')}
                    </div>
                  </div>
                </div>
              </div>
            )}

          {/* Старая подписка (куплена в классике, тарифа нет): тариф надевается на неё же */}
          {needsTariff(subscription) && (
            <div className="mb-6 rounded-xl border border-accent-500/30 bg-accent-500/10 p-4">
              <div className="mb-2 font-medium text-accent-400">
                {t('subscription.legacy.selectTariffTitle')}
              </div>
              <div className="text-sm text-dark-300">
                {t('subscription.legacy.selectTariffDescription')}
              </div>
              <div className="mt-2 text-xs text-dark-500">
                {t('subscription.legacy.currentSubContinues')}
              </div>
            </div>
          )}

          {/* Switch Tariff Preview Modal */}
          <SwitchTariffSheet
            open={switchTariffId !== null}
            tariffId={switchTariffId}
            subscriptionId={subscriptionId}
            tariffs={tariffs}
            onClose={() => setSwitchTariffId(null)}
            onExpiredFallback={(tariff) => {
              didSeedCurrentTariff.current = true;
              setSelectedTariff(tariff);
              setShowTariffPurchase(true);
              setShouldScrollToPurchase(true);
            }}
          />

          <TariffPicker
            tariffs={tariffs}
            subscription={subscription}
            purchaseOptions={purchaseOptions}
            isTariffsMode={isTariffsMode}
            isMultiTariff={isMultiTariff}
            subscriptionId={subscriptionId}
            selectedTariffId={selectedTariff?.id}
            onSelectTariff={(tariff) => {
              didSeedCurrentTariff.current = true;
              setSelectedTariff(tariff);
              setShowTariffPurchase(true);
              setShouldScrollToPurchase(true);
            }}
            onSwitchTariff={(tariffId) => setSwitchTariffId(tariffId)}
          />

          {showTariffPurchase && selectedTariff && (
            <div
              className="rounded-2xl border p-4 sm:p-6"
              style={{
                background: g.cardBg,
                borderColor: g.cardBorder,
                boxShadow: g.shadow,
              }}
            >
              <TariffPurchaseForm
                key={selectedTariff.id}
                payhotPurchaseEnabled={purchaseOptions?.payhot_recurrent_enabled === true}
                payhotMethods={purchaseOptions?.payhot_recurrent_methods ?? []}
                payhotSubscriptionId={resolvePayHotTarget(
                  subscriptionId,
                  subscription,
                  selectedTariff.id,
                  isMultiTariff,
                )}
                cispaySubscriptionId={resolveCisPayTarget(
                  subscriptionId,
                  subscription,
                  selectedTariff.id,
                  isMultiTariff,
                )}
                tariff={selectedTariff}
                subscriptionId={subscriptionId}
                balanceKopeks={purchaseOptions?.balance_kopeks}
                gatewayPaymentMethods={
                  purchaseOptions && 'gateway_payment_methods' in purchaseOptions
                    ? (purchaseOptions.gateway_payment_methods ?? [])
                    : []
                }
                sbpPurchaseEnabled={
                  isTariffsMode &&
                  purchaseOptions !== undefined &&
                  'platega_recurrent_enabled' in purchaseOptions &&
                  purchaseOptions.platega_recurrent_enabled === true
                }
                lavaPurchaseEnabled={
                  isTariffsMode &&
                  purchaseOptions !== undefined &&
                  'lava_recurrent_enabled' in purchaseOptions &&
                  purchaseOptions.lava_recurrent_enabled === true
                }
                cispayPurchaseEnabled={
                  purchaseOptions !== undefined &&
                  'cispay_recurrent_enabled' in purchaseOptions &&
                  purchaseOptions.cispay_recurrent_enabled === true
                }
                casheraPurchaseEnabled={
                  isTariffsMode &&
                  purchaseOptions !== undefined &&
                  'cashera_recurrent_enabled' in purchaseOptions &&
                  purchaseOptions.cashera_recurrent_enabled === true
                }
                scrollIntoViewOnMount={shouldScrollToPurchase}
                onBack={() => {
                  setShowTariffPurchase(false);
                  setShouldScrollToPurchase(false);
                  setSelectedTariff(null);
                }}
              />
            </div>
          )}
        </section>
      )}

      {/* Purchase/Extend Section - Classic Mode */}
      {classicOptions && classicOptions.periods.length > 0 && (
        <ClassicPurchaseWizard
          classicOptions={classicOptions}
          subscription={subscription}
          subscriptionId={subscriptionId}
        />
      )}

      {/* No options available fallback */}
      {purchaseOptions &&
        !optionsLoading &&
        !(isTariffsMode && tariffs.length > 0) &&
        !(classicOptions && classicOptions.periods.length > 0) && (
          <div
            className="rounded-3xl p-6 text-center"
            style={{
              background: g.cardBg,
              border: `1px solid ${g.cardBorder}`,
            }}
          >
            <p className="mb-4 text-dark-300">
              {t('subscription.noOptionsAvailable', 'Нет доступных вариантов подписки')}
            </p>
            <button
              onClick={() => refetchOptions()}
              className="rounded-xl bg-accent-500 px-6 py-2 text-sm font-medium text-on-accent transition-colors hover:bg-accent-600"
            >
              {t('common.retry')}
            </button>
          </div>
        )}
    </div>
  );
}
