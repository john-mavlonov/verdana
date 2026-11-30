import { tariffTrafficLabel } from '../../../utils/tariffTrafficLabel';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { CheckIcon, GiftIcon } from '@/components/icons';
import { useTheme } from '../../../hooks/useTheme';
import { getGlassColors } from '../../../utils/glassTheme';
import type { Tariff } from '../../../types';
import { getVisibleTariffs, tariffAction } from './tariffAction';
import type { TariffPickerGridProps } from './TariffPickerGrid';

/**
 * Простой вид витрины тарифов.
 *
 * Те же данные и те же обработчики, что у обычной витрины, но вместо сетки
 * карточек — список: название, одна строка характеристик, цена. Решение о том,
 * что делает нажатие, берётся из общей функции tariffAction(), поэтому два
 * вида витрины не могут разойтись в платёжном сценарии.
 *
 * Текущий тариф выделяется тонкой акцентной рамкой, а остальные детали остаются
 * спокойными, чтобы цену и ограничения можно было сравнить одним взглядом.
 */
export function TariffPickerLite({
  tariffs,
  subscription,
  purchaseOptions,
  isTariffsMode,
  isMultiTariff,
  switchSelection = false,
  subscriptionId,
  selectedTariffId,
  onSelectTariff,
  onSwitchTariff,
}: TariffPickerGridProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isDark } = useTheme();
  const g = getGlassColors(isDark);
  const cardStyle = (isSelected: boolean) => ({
    background: g.cardBg,
    borderColor: isSelected ? 'rgba(var(--color-accent-400), 0.62)' : g.cardBorder,
    boxShadow: isSelected ? '0 0 0 1px rgba(var(--color-accent-400), 0.12)' : g.shadow,
  });

  const details = (tariff: Tariff) => {
    const devices =
      tariff.device_limit === 0
        ? t('lite.tariff.unlimitedDevices', 'Устройств без ограничений')
        : t('subscription.devices', { count: tariff.device_limit });
    const values = [tariffTrafficLabel(tariff.traffic_limit_gb, t), devices];
    if (tariff.traffic_reset_mode && tariff.traffic_reset_mode !== 'NO_RESET') {
      values.push(t(`subscription.trafficReset.${tariff.traffic_reset_mode}`));
    }
    return values.join(' · ');
  };

  return (
    <div className="space-y-3">
      {isMultiTariff &&
        purchaseOptions &&
        'all_tariffs_purchased' in purchaseOptions &&
        purchaseOptions.all_tariffs_purchased && (
          <div
            className="rounded-2xl border p-6 text-center"
            style={{ background: g.cardBg, borderColor: g.cardBorder }}
          >
            <h3 className="mb-1 text-lg font-semibold text-dark-50">
              {t('subscription.allTariffsPurchased', 'Все тарифы подключены')}
            </h3>
            <p className="mb-4 text-sm text-dark-400">
              {t('subscription.allTariffsPurchasedDesc', 'Вы уже приобрели все доступные тарифы.')}
            </p>
            <button
              type="button"
              onClick={() => navigate('/subscriptions')}
              className="rounded-xl bg-accent-500 px-6 py-2.5 text-sm font-medium text-on-accent"
            >
              {t('subscription.backToList', 'Мои подписки')}
            </button>
          </div>
        )}
      {getVisibleTariffs(tariffs, { subscription, isMultiTariff, switchSelection }).map(
        (tariff) => {
          const action = tariffAction({
            tariff,
            subscription,
            purchaseOptions,
            isTariffsMode,
            isMultiTariff,
            subscriptionId,
          });
          const isCurrentTariff = tariff.is_current || tariff.id === subscription?.tariff_id;
          const isSelected = selectedTariffId === tariff.id;
          const body = (
            <span className="flex w-full items-center gap-3 p-4 text-left sm:gap-4 sm:p-5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent-500/10 text-accent-400">
                <GiftIcon className="size-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base font-semibold text-dark-50">
                  {tariff.name}
                </span>
                <span className="mt-1 block truncate text-sm text-dark-400">{details(tariff)}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                {isCurrentTariff && (
                  <span className="whitespace-nowrap rounded-full border border-accent-400/35 bg-accent-400/10 px-2.5 py-1 text-[11px] font-semibold text-accent-300">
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

          // Текущий посуточный тариф не предлагает действия: он списывается сам,
          // и кнопка здесь обещала бы то, чего не произойдёт.
          if (action === 'current-daily') {
            return (
              <div
                key={tariff.id}
                className="rounded-2xl border backdrop-blur-xl"
                style={cardStyle(isSelected || isCurrentTariff)}
              >
                {body}
              </div>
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
                  ? `${tariff.name}: ${t('subscription.switchTariff.switch')}`
                  : undefined
              }
              className="flex w-full items-center justify-between rounded-2xl border text-left backdrop-blur-xl transition-colors hover:border-accent-400/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-400"
              style={cardStyle(isSelected || isCurrentTariff)}
            >
              {body}
            </button>
          );
        },
      )}
    </div>
  );
}

export default TariffPickerLite;
