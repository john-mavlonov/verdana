import { tariffTrafficLabel } from '../../../utils/tariffTrafficLabel';
import { useTranslation } from 'react-i18next';
import { BestValueBadge } from '../BestValueBadge';
import { useNavigate } from 'react-router';
import { useTheme } from '../../../hooks/useTheme';
import { getGlassColors } from '../../../utils/glassTheme';
import { CheckIcon, GiftIcon } from '@/components/icons';
import type { Tariff, Subscription, PurchaseOptions } from '../../../types';
import { tariffAction } from './tariffAction';

// ──────────────────────────────────────────────────────────────────
// TariffPickerGrid
//
// The tariff selection surface inside SubscriptionPurchase. Renders:
//   - the "all tariffs purchased" empty state (multi-tariff mode)
//   - full-width selectable tariff rows with limits and current-plan state,
//     while preserving the existing extend / switch / purchase actions
//
// Owns nothing — pure presentation that calls back into the parent
// for selection (`onSelectTariff`) and switch (`onSwitchTariff`).
// ──────────────────────────────────────────────────────────────────

export interface TariffPickerGridProps {
  tariffs: Tariff[];
  subscription: Subscription | null;
  purchaseOptions: PurchaseOptions | undefined;
  isTariffsMode: boolean;
  isMultiTariff: boolean;
  subscriptionId?: number;
  switchSelection?: boolean;
  selectedTariffId?: number;
  onSelectTariff: (tariff: Tariff) => void;
  onSwitchTariff: (tariffId: number) => void;
}

export function TariffPickerGrid({
  tariffs,
  subscription,
  purchaseOptions,
  isTariffsMode,
  isMultiTariff,
  subscriptionId,
  switchSelection = false,
  selectedTariffId,
  onSelectTariff,
  onSwitchTariff,
}: TariffPickerGridProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isDark } = useTheme();
  const g = getGlassColors(isDark);
  return (
    <>
      {/* Tariff Grid */}
      {isMultiTariff &&
        purchaseOptions &&
        'all_tariffs_purchased' in purchaseOptions &&
        purchaseOptions.all_tariffs_purchased && (
          <div
            className="rounded-2xl border p-6 text-center"
            style={{ background: g.cardBg, borderColor: g.cardBorder }}
          >
            <div className="mb-2 text-3xl">✅</div>
            <h3 className="mb-1 text-lg font-semibold" style={{ color: g.text }}>
              {t('subscription.allTariffsPurchased', 'Все тарифы подключены')}
            </h3>
            <p className="mb-4 text-sm" style={{ color: g.textSecondary }}>
              {t(
                'subscription.allTariffsPurchasedDesc',
                'Вы уже приобрели все доступные тарифы. Продлить подписку можно на странице тарифа.',
              )}
            </p>
            <button
              onClick={() => navigate('/subscriptions')}
              className="rounded-xl bg-accent-500 px-6 py-2.5 text-sm font-medium text-on-accent transition-colors hover:bg-accent-600"
            >
              {t('subscription.backToList', 'Мои подписки')}
            </button>
          </div>
        )}
      <div className="grid grid-cols-1 gap-4">
        {[...tariffs]
          .filter((tariff) => {
            // In multi-tariff mode: hide already purchased tariffs
            if (isMultiTariff && tariff.is_purchased) return false;
            if (subscription?.is_trial && tariff.name.toLowerCase().includes('trial')) {
              return false;
            }
            return true;
          })
          .sort((a, b) => {
            const aIsCurrent = a.is_current || a.id === subscription?.tariff_id;
            const bIsCurrent = b.is_current || b.id === subscription?.tariff_id;
            if (aIsCurrent && !bIsCurrent) return -1;
            if (!aIsCurrent && bIsCurrent) return 1;
            return 0;
          })
          .map((tariff) => {
            const isCurrentTariff = tariff.is_current || tariff.id === subscription?.tariff_id;
            const isSelected = selectedTariffId === tariff.id;
            // Ветвление действия общее для обеих витрин: переключение тарифа
            // открывает существующий сценарий смены, остальные действия — форму покупки.
            const action = tariffAction({
              tariff,
              subscription,
              purchaseOptions,
              isTariffsMode,
              isMultiTariff,
              subscriptionId,
            });
            const rowStyle = {
              background: g.cardBg,
              borderColor:
                isSelected || isCurrentTariff
                  ? 'rgba(var(--color-accent-400), 0.62)'
                  : tariff.is_highlighted
                    ? 'rgba(var(--color-accent-400), 0.32)'
                    : g.cardBorder,
              boxShadow:
                isSelected || isCurrentTariff
                  ? '0 0 0 1px rgba(var(--color-accent-400), 0.12)'
                  : g.shadow,
            };
            const rowContent = (
              <span className="flex w-full items-center gap-3 p-4 sm:gap-4 sm:p-5">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent-500/10 text-accent-400">
                  <GiftIcon className="size-5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1 text-left">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="truncate text-base font-semibold text-dark-100 sm:text-lg">
                      {tariff.name}
                    </span>
                    {tariff.is_highlighted && !isCurrentTariff && (
                      <BestValueBadge className="shrink-0" />
                    )}
                  </span>
                  {tariff.description && (
                    <span className="mt-0.5 block line-clamp-1 text-xs text-dark-400">
                      {tariff.description}
                    </span>
                  )}
                  <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm">
                    <span className="font-medium text-accent-400">
                      {tariffTrafficLabel(tariff.traffic_limit_gb, t)}
                    </span>
                    <span className="text-dark-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-dark-300">
                      {tariff.device_limit === 0
                        ? '∞'
                        : t('subscription.devices', { count: tariff.device_limit })}
                    </span>
                    {tariff.traffic_reset_mode && tariff.traffic_reset_mode !== 'NO_RESET' && (
                      <>
                        <span className="text-dark-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-dark-300">
                          {t(`subscription.trafficReset.${tariff.traffic_reset_mode}`)}
                        </span>
                      </>
                    )}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  {isCurrentTariff && (
                    <span className="whitespace-nowrap rounded-full border border-accent-400/35 bg-accent-400/10 px-2.5 py-1 text-[11px] font-semibold text-accent-300 sm:px-3">
                      {t('subscription.currentTariff')}
                    </span>
                  )}
                  <span
                    className={`flex size-6 items-center justify-center rounded-full border-2 ${
                      isSelected
                        ? 'border-accent-500 bg-accent-500 text-on-accent'
                        : 'border-dark-600 text-transparent'
                    }`}
                    aria-hidden="true"
                  >
                    {isSelected && <CheckIcon className="size-3.5" />}
                  </span>
                </span>
              </span>
            );

            if (action === 'current-daily') {
              return (
                <article
                  key={tariff.id}
                  className="overflow-hidden rounded-2xl border"
                  style={rowStyle}
                >
                  {rowContent}
                </article>
              );
            }

            return (
              <button
                key={tariff.id}
                type="button"
                onClick={() =>
                  action === 'switch' ? onSwitchTariff(tariff.id) : onSelectTariff(tariff)
                }
                aria-pressed={action === 'switch' ? undefined : isSelected}
                aria-label={
                  action === 'switch'
                    ? `${tariff.name}: ${t(
                        switchSelection
                          ? 'subscription.switchTariff.choose'
                          : 'subscription.switchTariff.switch',
                      )}`
                    : undefined
                }
                className="flex w-full overflow-hidden rounded-2xl border text-left transition-colors hover:border-accent-400/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-400"
                style={rowStyle}
              >
                {rowContent}
              </button>
            );
          })}
      </div>
    </>
  );
}
