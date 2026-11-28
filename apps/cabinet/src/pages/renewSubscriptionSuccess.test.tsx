// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlatformProvider } from '@/platform/PlatformProvider';

const mocks = vi.hoisted(() => ({
  getSubscription: vi.fn(),
  getRenewalOptions: vi.fn(),
  getPurchaseOptions: vi.fn(),
  renewSubscription: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: unknown) => (typeof fallback === 'string' ? fallback : _key),
    i18n: { language: 'ru', changeLanguage: () => Promise.resolve() },
  }),
  Trans: ({ children }: { children?: unknown }) => children ?? null,
  initReactI18next: { type: '3rdParty', init: () => {} },
}));
vi.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ isDark: true }) }));
vi.mock('@/hooks/useCurrency', () => ({
  useCurrency: () => ({ formatAmount: (amount: number) => String(amount), currencySymbol: '₽' }),
}));
vi.mock('@/api/subscription', () => ({
  subscriptionApi: {
    getSubscription: (...args: unknown[]) => mocks.getSubscription(...args),
    getRenewalOptions: (...args: unknown[]) => mocks.getRenewalOptions(...args),
    getPurchaseOptions: (...args: unknown[]) => mocks.getPurchaseOptions(...args),
    renewSubscription: (...args: unknown[]) => mocks.renewSubscription(...args),
  },
}));

import RenewSubscription from './RenewSubscription';

function CurrentLocation() {
  return <output data-testid="location">{useLocation().pathname}</output>;
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <PlatformProvider>
        <MemoryRouter initialEntries={['/subscriptions/42/renew']}>
          <Routes>
            <Route path="/subscriptions/:subscriptionId/renew" element={<RenewSubscription />} />
            <Route path="/subscriptions/:subscriptionId" element={<h1>Подписка 42</h1>} />
          </Routes>
          <CurrentLocation />
        </MemoryRouter>
      </PlatformProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.getSubscription.mockResolvedValue({
    subscription: {
      id: 42,
      tariff_id: 7,
      tariff_name: 'Базовый',
      status: 'active',
      is_active: true,
      is_trial: false,
      is_daily: false,
      is_limited: false,
      device_limit: 3,
      end_date: '2026-12-20T00:00:00Z',
    },
  });
  mocks.getRenewalOptions.mockResolvedValue([
    { period_days: 30, price_kopeks: 10000, discount_percent: 0 },
  ]);
  mocks.getPurchaseOptions.mockResolvedValue({ balance_kopeks: 50000 });
  mocks.renewSubscription.mockResolvedValue({
    amount_paid_kopeks: 10000,
    new_end_date: '2027-01-19T00:00:00Z',
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('successful subscription renewal', () => {
  it('renews once and returns to the selected subscription details', async () => {
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: /30 дней/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Продлить подписку' }));

    await screen.findByRole('heading', { name: 'Подписка 42' });
    await waitFor(() => expect(mocks.renewSubscription).toHaveBeenCalledTimes(1));
    expect(mocks.renewSubscription).toHaveBeenCalledWith(30, 42, '2026-12-20T00:00:00Z');
    expect(screen.getByTestId('location').textContent).toBe('/subscriptions/42');
  });
});
