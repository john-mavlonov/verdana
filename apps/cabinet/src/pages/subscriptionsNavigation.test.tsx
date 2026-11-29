// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getSubscriptions: vi.fn() }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (_key: string, fallback?: string) => fallback ?? _key }),
}));
vi.mock('../api/subscription', () => ({
  subscriptionApi: {
    getSubscriptions: mocks.getSubscriptions,
    getTrialInfo: vi.fn(),
    getPurchaseOptions: vi.fn().mockResolvedValue({ sales_mode: 'tariffs', tariffs: [{ id: 2, is_available: true, is_purchased: false, periods: [{ days: 30 }] }] }),
    activateTrial: vi.fn(),
  },
}));
vi.mock('../api/balance', () => ({ balanceApi: { getBalance: vi.fn() } }));
vi.mock('../store/auth', () => ({
  useAuthStore: (selector: (state: { refreshUser: () => void }) => unknown) =>
    selector({ refreshUser: vi.fn() }),
}));
vi.mock('../hooks/useTheme', () => ({ useTheme: () => ({ isDark: true }) }));
vi.mock('../components/subscription/SubscriptionListCard', () => ({
  default: ({ subscription, onClick }: { subscription: { id: number }; onClick: () => void }) => (
    <button type="button" data-testid={`subscription-card-${subscription.id}`} onClick={onClick}>
      {subscription.id}
    </button>
  ),
}));
vi.mock('../components/dashboard/TrialOfferCard', () => ({ default: () => null }));

import Subscriptions from './Subscriptions';

function RouteProbe() {
  return <output data-testid="route-location">{useLocation().pathname}</output>;
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Subscriptions />
        <RouteProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.getSubscriptions.mockResolvedValue({
    multi_tariff_enabled: true,
    subscriptions: [
      { id: 42, status: 'active', is_trial: false },
      { id: 77, status: 'active', is_trial: false, requires_tariff_selection: true },
    ],
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('subscription list navigation', () => {
  it('opens the selected subscription details from a card, including legacy cards', async () => {
    renderPage();

    fireEvent.click(await screen.findByTestId('subscription-card-77'));

    await waitFor(() =>
      expect(screen.getByTestId('route-location').textContent).toBe('/subscriptions/77'),
    );
  });

  it('keeps buy-another independent of an existing legacy subscription', async () => {
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Новый тариф' }));

    await waitFor(() =>
      expect(screen.getByTestId('route-location').textContent).toBe('/subscription/purchase'),
    );
  });
});
