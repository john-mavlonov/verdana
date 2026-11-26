import { SubscriptionMirrorSelector } from '@/components/connection/SubscriptionMirrorSelector';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useTheme } from '../../hooks/useTheme';
import { getGlassColors } from '../../utils/glassTheme';
import { useHaptic } from '../../platform';
import {
  CalendarIcon,
  CheckIcon,
  GiftIcon,
  ChevronRightIcon,
  DevicesIcon,
  StarIcon,
  XIcon,
} from '@/components/icons';
import type { SubscriptionListItem } from '../../types';
import { needsTariff, tariffSelectionPath } from '@/utils/legacySubscription';
import { hasUnknownManagedTraffic } from '@/utils/trafficAccounting';
import { useTrafficZone } from '@/hooks/useTrafficZone';
import { formatTraffic } from '@/utils/formatTraffic';
import { connectFooterState } from './connectFooterState';
import { SubscriptionConnectFooter } from './SubscriptionConnectFooter';

function formatDate(iso: string | null, locale?: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString(locale ?? undefined, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return '—';
  }
}

function StatusBadge({
  status,
  isTrial,
  t,
}: {
  status: string;
  isTrial: boolean;
  t: (key: string, fallback: string) => string;
}) {
  const isActive = status === 'active' || status === 'trial';
  const isLimited = status === 'limited';
  const isExpired = status === 'expired' || status === 'disabled';

  if (isTrial) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-warning-400/25 bg-warning-400/10 px-2 py-0.5 text-[10px] font-semibold text-warning-400">
        <StarIcon filled className="h-2.5 w-2.5" />
        {t('subscription.statusTrial', 'Тестовая')}
      </span>
    );
  }

  // Подложка и рамка берут шейд 500, а текст — 400. В светлой теме 300/400
  // ремапятся в тёмный шейд (иначе статусный текст на белом не читается), и
  // подложка из того же 400 темнела вместе с текстом: контраст надписи падал до
  // 4.2. Шейд 500 в ремап не входит, поэтому плашка остаётся светлой подкраской.
  const color = isActive
    ? 'bg-success-500/15 text-success-400 border-success-500/20'
    : isLimited
      ? 'bg-warning-500/15 text-warning-400 border-warning-500/20'
      : 'bg-error-500/15 text-error-400 border-error-500/20';

  const label = isActive
    ? t('subscription.statusActive', 'Активна')
    : isLimited
      ? t('subscription.statusLimited', 'Ограничена')
      : isExpired
        ? t('subscription.statusExpired', 'Истекла')
        : status;

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${color}`}
    >
      {label}
    </span>
  );
}

export default function SubscriptionListCard({
  subscription,
  onClick,
  connect,
}: {
  subscription: SubscriptionListItem;
  onClick: () => void;
  /**
   * Подключение устройства прямо из карточки. Задаётся только на главной:
   * список «Все подписки» остаётся простым перечнем без действий.
   */
  connect?: {
    /** `undefined`, пока число устройств не загрузилось. */
    connectedDevices: number | undefined;
    onConnect: () => void;
    onManage: () => void;
  };
}) {
  const { t, i18n } = useTranslation();
  const { isDark } = useTheme();
  const g = getGlassColors(isDark);
  const { impact } = useHaptic();

  const handleClick = () => {
    impact('light');
    onClick();
  };

  const isTrial = subscription.is_trial;
  const isActive =
    subscription.status === 'active' ||
    subscription.status === 'trial' ||
    subscription.status === 'limited';
  const isExpired = subscription.status === 'expired' || subscription.status === 'disabled';
  const trafficLimit = subscription.traffic_limit_gb;
  const trafficUsed = subscription.traffic_used_gb;
  const unknownTraffic = hasUnknownManagedTraffic(subscription);
  const isUnlimited = trafficLimit === 0;
  const trafficPercent = isUnlimited
    ? 0
    : trafficLimit > 0
      ? Math.min(100, (trafficUsed / trafficLimit) * 100)
      : 0;
  const ringPercent = Math.max(0, Math.min(100, trafficPercent));
  const trafficZone = useTrafficZone(ringPercent);

  const isLimitedStatus = subscription.status === 'limited';

  const borderColor =
    isTrial || isLimitedStatus
      ? 'rgba(251,191,36,0.2)'
      : isExpired
        ? 'rgba(255,59,92,0.15)'
        : g.cardBorder;

  const bgColor =
    isTrial || isLimitedStatus
      ? isDark
        ? 'rgba(251,191,36,0.04)'
        : 'rgba(251,191,36,0.03)'
      : isExpired
        ? isDark
          ? 'rgba(255,59,92,0.04)'
          : 'rgba(255,59,92,0.03)'
        : g.cardBg;

  const footer = connect
    ? connectFooterState({
        status: subscription.status,
        subscriptionUrl: subscription.subscription_url,
        deviceLimit: subscription.device_limit,
        connected: connect.connectedDevices,
      })
    : { kind: 'hidden' as const };

  // Подвал — своя зона нажатия, поэтому карточка снаружи не `<button>`:
  // вложенные кнопки невалидны и ведут себя в браузерах непредсказуемо.
  return (
    <div
      className="overflow-hidden rounded-2xl border transition-all duration-200 hover:scale-[1.01] active:scale-[0.99]"
      style={{ background: bgColor, borderColor }}
    >
      <button
        onClick={handleClick}
        className="w-full p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-400 sm:p-5"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-500/10 text-accent-400">
              <GiftIcon className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="min-w-0 truncate text-base font-semibold"
                  style={{ color: g.text }}
                >
                  {subscription.tariff_name || t('subscription.defaultName', 'Подписка')}
                </span>
                <StatusBadge status={subscription.status} isTrial={isTrial} t={t} />
              </div>
              {isActive && (
                <div className="mt-1.5 text-sm tabular-nums" style={{ color: g.textSecondary }}>
                  {unknownTraffic
                    ? '—'
                    : isUnlimited
                      ? `${formatTraffic(trafficUsed)} · ∞`
                      : `${formatTraffic(trafficUsed)} / ${formatTraffic(trafficLimit)}`}
                </div>
              )}
            </div>
          </div>

          {isActive && (
            <div
              className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full p-1.5"
              style={{
                background: `conic-gradient(${trafficZone.mainVar} ${ringPercent}%, ${g.trackBg} ${ringPercent}% 100%)`,
              }}
              role={unknownTraffic || isUnlimited ? 'img' : 'progressbar'}
              aria-label={
                unknownTraffic
                  ? t('subscription.traffic', 'Трафик')
                  : isUnlimited
                    ? `${t('dashboard.unlimited')}: ${formatTraffic(trafficUsed)}`
                    : `${Math.round(ringPercent)}% ${t('subscription.traffic', 'Трафик')}`
              }
              aria-valuenow={!unknownTraffic && !isUnlimited ? Math.round(ringPercent) : undefined}
              aria-valuemin={!unknownTraffic && !isUnlimited ? 0 : undefined}
              aria-valuemax={!unknownTraffic && !isUnlimited ? 100 : undefined}
            >
              <span
                className="flex h-full w-full items-center justify-center rounded-full text-base font-bold text-dark-50"
                style={{ background: bgColor }}
              >
                {unknownTraffic ? '—' : isUnlimited ? '∞' : `${Math.round(ringPercent)}%`}
              </span>
            </div>
          )}
          {!isActive && <ChevronRightIcon className="h-4 w-4 shrink-0 opacity-40" />}
        </div>

        {isActive && (
          <div className="mt-4">
            <div
              className="h-2 overflow-hidden rounded-full"
              style={{ background: g.trackBg, border: `1px solid ${g.trackBorder}` }}
              role={isUnlimited || unknownTraffic ? 'img' : 'progressbar'}
              aria-label={t('subscription.traffic', 'Трафик')}
              aria-valuenow={!isUnlimited && !unknownTraffic ? Math.round(ringPercent) : undefined}
              aria-valuemin={!isUnlimited && !unknownTraffic ? 0 : undefined}
              aria-valuemax={!isUnlimited && !unknownTraffic ? 100 : undefined}
            >
              {!unknownTraffic && (
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: isUnlimited ? '100%' : `${ringPercent}%`,
                    background: trafficZone.mainVar,
                  }}
                />
              )}
            </div>
          </div>
        )}

        <div
          className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs"
          style={{ color: g.textSecondary }}
        >
          {footer.kind === 'hidden' && (
            <span className="flex items-center gap-1">
              <DevicesIcon className="h-3.5 w-3.5 opacity-50" />
              {subscription.device_limit}
            </span>
          )}
          <span className="flex items-center gap-1">
            <CalendarIcon className="h-3.5 w-3.5 opacity-50" />
            {formatDate(subscription.end_date, i18n.language)}
          </span>
          {!needsTariff(subscription) &&
            !isTrial &&
            (() => {
              const isDaily = subscription.is_daily;
              const enabled = isDaily
                ? !subscription.is_daily_paused
                : subscription.autopay_enabled;
              const label = isDaily
                ? t('subscription.dailyAutoCharge', 'Автосписание')
                : t('subscription.autopay', 'Автопродление');
              return (
                <span
                  className={`flex items-center gap-1 ${enabled ? 'text-success-400' : 'text-error-400'}`}
                >
                  {enabled ? <CheckIcon className="h-3 w-3" /> : <XIcon className="h-3 w-3" />}
                  {label}
                </span>
              );
            })()}
        </div>
      </button>

      {needsTariff(subscription) && (
        // Старая подписка: единственный путь — витрина тарифов с этой подпиской.
        // Настоящая кнопка, а не подпись внутри карточки: вся карточка ведёт на
        // страницу подписки, а эта кнопка — сразу на выбор тарифа.
        <Link
          to={tariffSelectionPath(subscription.id)}
          onClick={() => impact('light')}
          className="btn-primary mx-4 mb-4 flex items-center justify-center gap-2 py-2.5 text-sm"
        >
          {t('subscription.cta.moveToTariff')}
          <ChevronRightIcon className="h-4 w-4" />
        </Link>
      )}

      {footer.kind !== 'hidden' && <SubscriptionMirrorSelector subscriptionId={subscription.id} />}
      <SubscriptionConnectFooter
        state={footer}
        borderColor={borderColor}
        mutedColor={g.textSecondary}
        onConnect={() => connect?.onConnect()}
        onManage={() => connect?.onManage()}
      />
    </div>
  );
}
