// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSubscriptions: vi.fn(),
  getSubscription: vi.fn(),
  getDevices: vi.fn(),
  getTrialInfo: vi.fn(),
  getPurchaseOptions: vi.fn(),
  refreshTraffic: vi.fn(),
  activateTrial: vi.fn(),
  getReferralInfo: vi.fn(),
  getBalance: vi.fn(),
  getPendingGifts: vi.fn(),
  refreshUser: vi.fn(),
  getTrafficCache: vi.fn((key: string) => mocks.trafficCache.get(key) ?? null),
  setTrafficCache: vi.fn((key: string, value: string) => mocks.trafficCache.set(key, value)),
  trafficCache: new Map<string, string>(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: unknown) => (typeof fallback === 'string' ? fallback : key),
  }),
}));

vi.mock('../api/subscription', () => ({
  subscriptionApi: {
    getSubscriptions: mocks.getSubscriptions,
    getSubscription: mocks.getSubscription,
    getDevices: mocks.getDevices,
    getTrialInfo: mocks.getTrialInfo,
    getPurchaseOptions: mocks.getPurchaseOptions,
    refreshTraffic: mocks.refreshTraffic,
    activateTrial: mocks.activateTrial,
  },
}));
vi.mock('../api/referral', () => ({ referralApi: { getReferralInfo: mocks.getReferralInfo } }));
vi.mock('../api/balance', () => ({ balanceApi: { getBalance: mocks.getBalance } }));
vi.mock('../api/gift', () => ({ giftApi: { getPendingGifts: mocks.getPendingGifts } }));
vi.mock('../store/auth', () => ({
  useAuthStore: (selector: (state: { user: null; refreshUser: () => void }) => unknown) =>
    selector({ user: null, refreshUser: mocks.refreshUser }),
}));
vi.mock('../store/blocking', () => ({
  useBlockingStore: (selector: (state: { blockingType: null }) => unknown) =>
    selector({ blockingType: null }),
}));
vi.mock('../utils/safeStorage', () => ({
  safeLocal: {
    getItem: mocks.getTrafficCache,
    setItem: mocks.setTrafficCache,
  },
}));
vi.mock('../components/Onboarding', () => ({
  default: () => null,
  useOnboarding: () => ({ isCompleted: true, complete: () => {} }),
}));
vi.mock('../components/PromoOffersSection', () => ({ default: () => null }));
vi.mock('../components/news/NewsSection', () => ({ default: () => null }));
vi.mock('../components/dashboard/SubscriptionCardActive', () => ({
  default: ({ subscription }: { subscription: { id: number } }) => (
    <div data-testid="active-subscription">{subscription.id}</div>
  ),
}));
vi.mock('../components/dashboard/SubscriptionCardExpired', () => ({ default: () => null }));
vi.mock('../components/dashboard/TrialOfferCard', () => ({ default: () => null }));
vi.mock('../components/dashboard/ReminderCards', () => ({ default: () => null }));
vi.mock('../components/dashboard/StatsGrid', () => ({ default: () => null }));
vi.mock('../components/dashboard/HomeQuickLinks', () => ({ HomeQuickLinks: () => null }));
vi.mock('../components/dashboard/HomeDevicesSection', () => ({ HomeDevicesSection: () => null }));
vi.mock('../components/dashboard/PendingGiftCard', () => ({ default: () => null }));
vi.mock('../components/subscription/SubscriptionListCard', () => ({
  default: ({ subscription, onClick }: { subscription: { id: number }; onClick: () => void }) => (
    <button type="button" data-testid={`subscription-card-${subscription.id}`} onClick={onClick}>
      {subscription.id}
    </button>
  ),
}));
vi.mock('../components/subscription/DeviceLimitSheet', () => ({ DeviceLimitSheet: () => null }));

import Dashboard from './Dashboard';

function activeSubscription(id: number) {
  return {
    id,
    status: 'active',
    is_trial: false,
    is_expired: false,
    is_limited: false,
    start_date: '2026-01-01T00:00:00Z',
    end_date: '2027-01-01T00:00:00Z',
    days_left: 365,
    hours_left: 0,
    minutes_left: 0,
    time_left_display: '',
    traffic_limit_gb: 100,
    traffic_used_gb: 25,
    traffic_used_percent: 25,
    device_limit: 3,
    connected_squads: [],
    servers: [],
    autopay_enabled: false,
    autopay_days_before: 3,
    subscription_url: 'https://example.test/subscription',
    hide_subscription_link: false,
    is_active: true,
    tariff_id: 1,
    tariff_name: 'Базовый',
  };
}

function RouteProbe() {
  const location = useLocation();
  return <output data-testid="route-location">{location.pathname}</output>;
}

function renderDashboard() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const result = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Dashboard />
        <RouteProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...result, queryClient };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.trafficCache.clear();
  mocks.getSubscriptions.mockResolvedValue({ multi_tariff_enabled: false, subscriptions: [] });
  mocks.getSubscription.mockResolvedValue({
    has_subscription: true,
    subscription: activeSubscription(7),
  });
  mocks.getDevices.mockResolvedValue({ total: 1, device_limit: 3, devices: [] });
  mocks.getTrialInfo.mockResolvedValue({ is_available: false });
  mocks.getPurchaseOptions.mockResolvedValue({ sales_mode: 'tariffs', tariffs: [{ id: 2, is_available: true, is_purchased: false, periods: [{ days: 30 }] }] });
  mocks.refreshTraffic.mockResolvedValue({
    traffic_used_gb: 25,
    traffic_used_percent: 25,
    is_unlimited: false,
  });
  mocks.activateTrial.mockResolvedValue({});
  mocks.getReferralInfo.mockResolvedValue({ total_referrals: 0, available_balance_rubles: 0 });
  mocks.getBalance.mockResolvedValue({ balance_kopeks: 0, balance_rubles: 0 });
  mocks.getPendingGifts.mockResolvedValue([]);
});

afterEach(cleanup);

describe('Dashboard subscription state', () => {
  it('opens management details when an existing multi-tariff card is clicked', async () => {
    mocks.getSubscriptions.mockResolvedValue({
      multi_tariff_enabled: true,
      subscriptions: [{ id: 42, status: 'active', is_trial: false, tariff_name: 'Базовый' }],
    });

    renderDashboard();

    fireEvent.click(await screen.findByTestId('subscription-card-42'));
    await waitFor(() =>
      expect(screen.getByTestId('route-location').textContent).toBe('/subscriptions/42'),
    );
  });

  it('waits for multi-tariff configuration before requesting the single subscription', async () => {
    const pendingConfig = deferred<{ multi_tariff_enabled: boolean; subscriptions: [] }>();
    mocks.getSubscriptions.mockReturnValue(pendingConfig.promise);

    renderDashboard();

    expect(screen.getAllByRole('status').length).toBeGreaterThan(0);
    expect(mocks.getSubscription).not.toHaveBeenCalled();
    expect(screen.queryByTestId('active-subscription')).toBeNull();

    await act(async () => {
      pendingConfig.resolve({ multi_tariff_enabled: false, subscriptions: [] });
      await pendingConfig.promise;
    });

    expect((await screen.findByTestId('active-subscription')).textContent).toBe('7');
    expect(mocks.getSubscription).toHaveBeenCalled();
  });

  it('uses the per-subscription traffic cache and refreshes after switching subscriptions', async () => {
    let activeId = 7;
    mocks.getSubscription.mockImplementation(async () => ({
      has_subscription: true,
      subscription: activeSubscription(activeId),
    }));
    mocks.trafficCache.set(`traffic_refresh_ts_${activeId}`, Date.now().toString());

    const { queryClient } = renderDashboard();
    await screen.findByTestId('active-subscription');
    await waitFor(() => expect(mocks.getTrafficCache).toHaveBeenCalledWith('traffic_refresh_ts_7'));
    expect(mocks.refreshTraffic).not.toHaveBeenCalled();

    activeId = 9;
    await act(async () => {
      queryClient.setQueryData(['subscription'], {
        has_subscription: true,
        subscription: activeSubscription(activeId),
      });
    });

    await waitFor(() => expect(mocks.refreshTraffic).toHaveBeenCalledWith(9));
    expect(mocks.refreshTraffic).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mocks.trafficCache.has('traffic_refresh_ts_9')).toBe(true));
  });
});
