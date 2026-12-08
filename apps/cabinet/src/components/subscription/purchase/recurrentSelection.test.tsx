// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { PlatformProvider } from '@/platform/PlatformProvider';
import type { Tariff } from '@/types';
import { TariffPurchaseForm } from './TariffPurchaseForm';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      key === 'subscription.purchaseDevices.recurringPrice'
        ? `${values?.price} / ${values?.days}`
        : key,
    i18n: { language: 'ru' },
  }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));
const purchase = vi.hoisted(() => ({
  previewRecurrentPurchase: vi.fn().mockResolvedValue({
    amount_kopeks: 12345,
    charge_days: 7,
    selected_device_limit: 3,
    quote_id: 'provider-quote',
    expires_at: new Date(Date.now() + 300000).toISOString(),
  }),
  previewTariffPurchase: vi.fn().mockResolvedValue({
    device_selection: {
      selectable: true,
      effective_limit: 3,
      included_limit: 1,
      min_limit: 1,
      max_limit: 5,
    },
    expires_at: new Date(Date.now() + 300000).toISOString(),
    total_kopeks: 50000,
  }),
  purchaseWithSbpRecurring: vi.fn().mockResolvedValue({ subscription_id: 10 }),
  purchaseWithLavaRecurring: vi.fn().mockResolvedValue({ subscription_id: 10 }),
  purchaseWithCasheraRecurring: vi.fn().mockResolvedValue({ subscription_id: 10 }),
}));
vi.mock('@/api/subscription', () => ({ subscriptionApi: purchase }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('hides external recurrent buttons and shows top-up prompt when balance is insufficient', async () => {
  purchase.previewTariffPurchase.mockResolvedValue({
    purchase_kind: 'new',
    recurrent_checkout_pending: false,
    device_selection: {
      selectable: true,
      effective_limit: 3,
      included_limit: 1,
      min_limit: 1,
      max_limit: 5,
    },
    expires_at: new Date(Date.now() + 300000).toISOString(),
    total_kopeks: 50000,
    balance_kopeks: 10000,
  });
  window.matchMedia = vi
    .fn()
    .mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  HTMLElement.prototype.scrollIntoView = vi.fn();
  const tariff = {
    id: 1,
    name: 'Test',
    device_limit: 1,
    purchase_device_selection_supported: true,
    servers: [],
    traffic_limit_gb: 100,
    periods: [{ days: 30, label: '30 days', price_kopeks: 30000 }],
  } as unknown as Tariff;
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <PlatformProvider>
        <MemoryRouter initialEntries={['/subscription/purchase?subscriptionId=10']}>
          <TariffPurchaseForm
            tariff={tariff}
            subscriptionId={10}
            balanceKopeks={10000}
            onBack={() => {}}
            sbpPurchaseEnabled
            lavaPurchaseEnabled
            casheraPurchaseEnabled
          />
        </MemoryRouter>
      </PlatformProvider>
    </QueryClientProvider>,
  );
  await screen.findByRole('combobox');
  expect(screen.queryByRole('button', { name: 'subscription.sbpRecurring.purchaseButton' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'subscription.lavaRecurring.purchaseButton' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'subscription.casheraRecurring.purchaseButton' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'subscription.purchase' })).toBeNull();
  expect(screen.getByRole('button', { name: 'balance.topUpBalance' })).toBeTruthy();
  expect(purchase.previewRecurrentPurchase).not.toHaveBeenCalled();
});
