import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useCurrency } from '../../hooks/useCurrency';
import { useTheme } from '../../hooks/useTheme';
import { getGlassColors } from '../../utils/glassTheme';
import { CardIcon, ChatIcon, ChevronRightIcon, PlusIcon, UsersIcon } from '@/components/icons';
import { Skeleton } from '@/components/ui/skeleton';

interface StatsGridProps {
  balanceRubles: number;
  referralCount: number;
  earningsRubles: number;
  refLoading: boolean;
}

export default function StatsGrid({
  balanceRubles,
  referralCount,
  earningsRubles,
  refLoading,
}: StatsGridProps) {
  const { t } = useTranslation();
  const { formatAmount, currencySymbol } = useCurrency();
  const { isDark } = useTheme();
  const colors = getGlassColors(isDark);

  const surfaceStyle = {
    background: colors.cardBg,
    borderColor: colors.cardBorder,
  };

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <div
        className="flex min-h-24 items-center justify-between gap-2 rounded-2xl border p-3 transition-colors hover:border-accent-500/35"
        style={surfaceStyle}
        data-onboarding="balance"
      >
        <Link
          to="/balance"
          className="flex min-w-0 flex-1 items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-400"
        >
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
            style={{ background: colors.innerBg, color: 'rgb(var(--color-accent-400))' }}
            aria-hidden="true"
          >
            <CardIcon className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-xs text-dark-400">
              {t('dashboard.stats.balance')}
            </span>
            <span className="mt-1 block break-words text-lg font-semibold leading-tight text-dark-50">
              {formatAmount(balanceRubles)}&nbsp;{currencySymbol}
            </span>
          </span>
        </Link>
        <Link
          to="/balance/top-up"
          aria-label={t('balance.topUpBalance', 'Пополнить баланс')}
          title={t('balance.topUpBalance', 'Пополнить баланс')}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-500 text-on-accent transition-colors hover:bg-accent-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent"
        >
          <PlusIcon className="h-4 w-4" />
        </Link>
      </div>

      <Link
        to="/referral"
        className="flex min-h-24 items-center gap-3 rounded-2xl border p-3 transition-colors hover:border-accent-500/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-400"
        style={surfaceStyle}
      >
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          style={{ background: colors.innerBg, color: 'rgb(var(--color-accent-400))' }}
          aria-hidden="true"
        >
          <UsersIcon className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs text-dark-400">
            {t('dashboard.stats.referrals')}
          </span>
          {refLoading ? (
            <Skeleton className="mt-1 h-6 w-14" />
          ) : (
            <>
              <span className="mt-1 block text-lg font-semibold leading-tight text-dark-50">
                {referralCount}
              </span>
              <span className="mt-0.5 block truncate text-xs font-medium text-success-400">
                +{formatAmount(earningsRubles)}&nbsp;{currencySymbol}
              </span>
            </>
          )}
        </span>
        <ChevronRightIcon className="h-4 w-4 shrink-0 text-dark-500" aria-hidden="true" />
      </Link>

      <Link
        to="/support"
        aria-label={t('support.title')}
        className="col-span-2 flex min-h-20 items-center gap-3 rounded-2xl border p-3 transition-colors hover:border-accent-500/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 sm:col-span-1"
        style={surfaceStyle}
      >
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          style={{ background: colors.innerBg, color: 'rgb(var(--color-accent-400))' }}
          aria-hidden="true"
        >
          <ChatIcon className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-dark-400">{t('support.title')}</span>
          <span className="mt-1 block truncate text-sm font-semibold text-dark-50">
            {t('support.newTicket')}
          </span>
        </span>
        <ChevronRightIcon className="h-4 w-4 shrink-0 text-dark-500" aria-hidden="true" />
      </Link>
    </div>
  );
}
