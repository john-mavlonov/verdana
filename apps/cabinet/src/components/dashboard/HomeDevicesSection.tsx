import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { subscriptionApi } from '@/api/subscription';
import { DevicesPanel } from '@/components/subscription/manage/DevicesPanel';
import { Card } from '@/components/data-display/Card';
import { DevicesIcon } from '@/components/icons';
import { Skeleton } from '@/components/ui/skeleton';
import { useTheme } from '@/hooks/useTheme';
import { getGlassColors } from '@/utils/glassTheme';

export function HomeDevicesSection() {
  const { t } = useTranslation();
  const { isDark } = useTheme();
  const colors = getGlassColors(isDark);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['subscriptions-list'],
    queryFn: subscriptionApi.getSubscriptions,
    staleTime: 60_000,
  });

  const subscriptions = data?.subscriptions ?? [];
  const selectedSubscription =
    subscriptions.find((subscription) => subscription.id === selectedId) ?? subscriptions[0];

  if (isLoading) {
    return <Skeleton className="h-40 w-full rounded-2xl" />;
  }

  if (!selectedSubscription) return null;

  return (
    <section className="space-y-3" aria-labelledby="home-devices-heading">
      <div className="flex items-center justify-between gap-3 px-1">
        <div className="min-w-0">
          <h2 id="home-devices-heading" className="text-lg font-semibold text-dark-50">
            {t('subscription.myDevices', 'Мои устройства')}
          </h2>
        </div>
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          style={{ background: colors.innerBg, color: 'rgb(var(--color-accent-400))' }}
          aria-hidden="true"
        >
          <DevicesIcon className="h-5 w-5" />
        </span>
      </div>

      {subscriptions.length > 1 && (
        <div
          role="group"
          aria-label={t('subscriptions.title', 'Подписки')}
          className="flex gap-2 overflow-x-auto pb-1"
        >
          {subscriptions.map((subscription) => {
            const selected = subscription.id === selectedSubscription.id;
            return (
              <button
                key={subscription.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setSelectedId(subscription.id)}
                className={`min-h-10 shrink-0 rounded-xl border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 ${
                  selected
                    ? 'border-accent-500/35 bg-accent-500/10 text-accent-400'
                    : 'border-dark-700/40 bg-dark-800/30 text-dark-300 hover:border-dark-600'
                }`}
              >
                {subscription.tariff_name || t('subscription.defaultName', 'Подписка')}
              </button>
            );
          })}
        </div>
      )}

      <Card>
        <section aria-label={selectedSubscription.tariff_name || t('subscription.myDevices')}>
          <DevicesPanel
            subscription={selectedSubscription}
            subscriptionId={selectedSubscription.id}
            showHeading={false}
            showSummary={false}
          />
        </section>
      </Card>
    </section>
  );
}
