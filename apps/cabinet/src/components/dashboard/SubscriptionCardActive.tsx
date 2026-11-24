import { hasUnknownManagedTraffic } from '@/utils/trafficAccounting';
import ManagedTrafficSummary from '@/components/subscription/ManagedTrafficSummary';
import { uiLocale } from '@/utils/uiLocale';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import TrafficProgressBar from './TrafficProgressBar';
import Sparkline from './Sparkline';
import ConnectDeviceTile from './ConnectDeviceTile';
import { useAnimatedNumber } from '../../hooks/useAnimatedNumber';
import { useTheme } from '../../hooks/useTheme';
import { useTrafficZone } from '../../hooks/useTrafficZone';
import { formatTraffic } from '../../utils/formatTraffic';
import { getGlassColors } from '../../utils/glassTheme';
import { tariffSelectionPath } from '../../utils/legacySubscription';
import { CalendarIcon, ChevronRightIcon, SparklesIcon } from '@/components/icons';
import type { Subscription } from '../../types';

interface SubscriptionCardActiveProps {
  subscription: Subscription;
  trafficData: {
    traffic_used_gb: number;
    traffic_used_percent: number;
    is_unlimited: boolean;
    traffic_accounting_mode?: 'legacy' | 'managed';
    traffic_remaining_gb?: number | null;
    base_traffic_remaining_gb?: number | null;
    next_traffic_refresh_at?: string | null;
  } | null;
  connectedDevices: number;
  showTariffLink?: boolean;
}

export default function SubscriptionCardActive({
  subscription,
  trafficData,
  connectedDevices,
  showTariffLink = true,
}: SubscriptionCardActiveProps) {
  const { t } = useTranslation();
  const { isDark } = useTheme();
  const g = getGlassColors(isDark);

  const unknownTraffic = hasUnknownManagedTraffic(subscription, trafficData);
  const usedPercent = trafficData?.traffic_used_percent ?? subscription.traffic_used_percent;
  const usedGb = trafficData?.traffic_used_gb ?? subscription.traffic_used_gb;
  const isUnlimited = trafficData?.is_unlimited ?? subscription.traffic_limit_gb === 0;
  const zone = useTrafficZone(usedPercent);
  const animatedPercent = useAnimatedNumber(usedPercent);

  const formattedDate = new Date(subscription.end_date).toLocaleDateString(uiLocale());
  const daysLeft = subscription.days_left;

  // Sparkline placeholder data (hidden until API provides daily usage)
  const dailyUsage: number[] = [];

  const ringPercent = Math.max(0, Math.min(100, animatedPercent));
  const tariffTileStyle = { background: g.innerBg, border: `1px solid ${g.innerBorder}` };
  const tariffTileContent = (
    <div className="flex min-w-0 items-center justify-between gap-2">
      <div className="min-w-0">
        <div
          className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider"
          style={{ color: g.textFaint }}
        >
          {t('dashboard.tariff')}
        </div>
        <div className="line-clamp-2 min-w-0 break-words text-base font-bold leading-tight tracking-tight text-dark-50">
          {subscription.tariff_name || t('subscription.currentPlan')}
        </div>
        <div className="mt-0.5 font-mono text-[10px] text-dark-400">
          {t('dashboard.validUntil', { date: formattedDate })}
        </div>
      </div>
      {showTariffLink && (
        <span aria-hidden="true">
          <ChevronRightIcon className="h-4 w-4 shrink-0 text-dark-400 transition-transform group-hover:translate-x-0.5" />
        </span>
      )}
    </div>
  );

  return (
    <div
      className="relative overflow-hidden rounded-3xl p-4 sm:p-6 lg:backdrop-blur-xl"
      style={{
        background: g.cardBg,
        border: subscription.is_trial
          ? '1px solid rgba(var(--color-accent-400), 0.15)'
          : isDark
            ? `1px solid ${g.cardBorder}`
            : `1px solid rgba(${zone.mainVarRaw}, 0.14)`,
        boxShadow: isDark
          ? g.shadow
          : `0 2px 16px rgba(${zone.mainVarRaw}, 0.07), 0 0 0 1px rgba(${zone.mainVarRaw}, 0.03)`,
      }}
    >
      {/* ─── Traffic summary ─── */}
      <div className="mb-5 flex items-center justify-between gap-4 sm:mb-6">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span
              className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide"
              style={{ color: zone.mainVar }}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ background: zone.mainVar }}
                aria-hidden="true"
              />
              {isUnlimited ? t('dashboard.unlimited') : t(zone.labelKey)}
            </span>
            {subscription.is_trial && (
              <span className="inline-flex items-center gap-1 rounded-full border border-accent-400/25 bg-accent-400/10 px-2 py-0.5 text-[10px] font-semibold text-accent-400">
                <SparklesIcon className="h-3 w-3" aria-hidden="true" />
                {t('subscription.trialStatus')}
              </span>
            )}
          </div>
          <h2 className="text-lg font-bold tracking-tight text-dark-50">
            {t('dashboard.trafficUsageTitle')}
          </h2>
          <p className="mt-2 flex flex-wrap items-baseline gap-x-2 text-dark-400">
            <span className="text-2xl font-bold tracking-tight text-dark-50 sm:text-3xl">
              {unknownTraffic ? '—' : formatTraffic(usedGb)}
            </span>
            {!isUnlimited && !unknownTraffic && (
              <span className="text-sm font-medium sm:text-base">
                / {formatTraffic(subscription.traffic_limit_gb)}
              </span>
            )}
            {isUnlimited && !unknownTraffic && (
              <span className="text-sm">{t('dashboard.usedSuffix')}</span>
            )}
          </p>
        </div>

        <div
          className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full p-2 sm:h-24 sm:w-24"
          style={{
            background: `conic-gradient(${zone.mainVar} ${ringPercent}%, ${g.trackBg} ${ringPercent}% 100%)`,
            transition: 'background 0.6s ease',
          }}
          role={unknownTraffic || isUnlimited ? 'img' : 'progressbar'}
          aria-label={
            unknownTraffic
              ? t('dashboard.trafficUsageTitle')
              : isUnlimited
                ? `${t('dashboard.unlimited')}: ${formatTraffic(usedGb)}`
                : `${Math.round(ringPercent)}% ${t('dashboard.trafficUsageTitle')}`
          }
          aria-valuenow={!unknownTraffic && !isUnlimited ? Math.round(ringPercent) : undefined}
          aria-valuemin={!unknownTraffic && !isUnlimited ? 0 : undefined}
          aria-valuemax={!unknownTraffic && !isUnlimited ? 100 : undefined}
        >
          <div
            className="flex h-full w-full items-center justify-center rounded-full text-center"
            style={{ background: g.cardBg }}
          >
            {unknownTraffic ? (
              <span className="text-xl font-semibold text-dark-400">—</span>
            ) : isUnlimited ? (
              <span className="text-3xl font-semibold" style={{ color: zone.mainVar }}>
                ∞
              </span>
            ) : (
              <span className="text-2xl font-bold leading-none text-dark-50 sm:text-3xl">
                {Math.round(ringPercent)}
                <span className="text-sm font-medium text-dark-400">%</span>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ─── Progress Bar ─── */}
      <div className="mb-6">
        {unknownTraffic ? (
          <div className="h-8" aria-hidden="true" />
        ) : (
          <TrafficProgressBar
            usedGb={usedGb}
            limitGb={subscription.traffic_limit_gb}
            percent={usedPercent}
            isUnlimited={isUnlimited}
          />
        )}
        <ManagedTrafficSummary subscription={subscription} refreshed={trafficData} />
      </div>

      {/* ─── Connect Device Button ─── */}
      <ConnectDeviceTile
        subscription={subscription}
        connectedDevices={connectedDevices}
        usedPercent={usedPercent}
      />

      {/* ─── Stats row: Tariff + Days Left ─── */}
      {/* Обеим плиткам нужен `min-w-0`: без него минимальная ширина флекс-элемента
          равна ширине неразрывного имени тарифа, и длинное имя («🟡 Компания -
          10 устройств») выпихивало плитку «Осталось» за правый край карточки. */}
      <div className="mb-5 flex gap-2.5">
        {/* Tariff badge — clickable. Neutral chrome: the tariff name has
            no traffic-zone semantics, so tinting it by the traffic zone
            (DESIGN.md Status-Hue Lockout) was wrong. */}
        {showTariffLink ? (
          <Link
            to={tariffSelectionPath(subscription.id)}
            className="group min-w-0 flex-1 rounded-[14px] p-3.5 transition-colors"
            style={tariffTileStyle}
          >
            {tariffTileContent}
          </Link>
        ) : (
          <div className="min-w-0 flex-1 rounded-[14px] p-3.5" style={tariffTileStyle}>
            {tariffTileContent}
          </div>
        )}

        {/* Days remaining */}
        <div
          className="min-w-0 flex-1 rounded-[14px] p-3.5 transition-colors duration-300"
          style={{
            background: g.innerBg,
            border:
              daysLeft <= 3
                ? '1px solid rgba(var(--color-warning-400), 0.2)'
                : `1px solid ${g.innerBorder}`,
          }}
        >
          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-dark-400">
            <div
              className="flex h-6 w-6 items-center justify-center rounded-[7px] transition-colors duration-300"
              style={{
                background: daysLeft <= 3 ? 'rgba(var(--color-warning-400), 0.1)' : g.hoverBg,
              }}
            >
              <span
                style={{
                  color: daysLeft <= 3 ? 'rgb(var(--color-warning-400))' : g.textSecondary,
                }}
                aria-hidden="true"
              >
                <CalendarIcon className="h-[13px] w-[13px]" />
              </span>
            </div>
            {t('dashboard.remaining')}
          </div>
          <div className="flex items-baseline gap-1">
            <span
              className="text-[22px] font-bold tracking-tight transition-colors duration-300"
              style={{ color: daysLeft <= 3 ? 'rgb(var(--color-warning-400))' : g.text }}
            >
              {daysLeft}
            </span>
            <span className="text-xs font-medium text-dark-400">{t('subscription.daysShort')}</span>
          </div>
        </div>
      </div>

      {/* ─── Sparkline ─── */}
      {dailyUsage.length >= 2 && (
        <div
          className="rounded-[14px] p-3.5 pb-3"
          style={{ background: g.innerBg, border: `1px solid ${g.innerBorder}` }}
        >
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-dark-400">
              {t('dashboard.usageLast14Days')}
            </span>
            <span className="font-mono text-[11px] text-dark-400">
              {t('dashboard.maxUsage', { amount: formatTraffic(Math.max(...dailyUsage)) })}
            </span>
          </div>
          <Sparkline data={dailyUsage} width={440} height={44} color={zone.mainVar} />
        </div>
      )}
    </div>
  );
}
