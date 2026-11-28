// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  appConfig: vi.fn(),
  connectionLink: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
    i18n: { language: 'ru' },
  }),
}));
vi.mock('@/api/subscription', () => ({
  subscriptionApi: {
    getAppConfig: mocks.appConfig,
    getConnectionLink: mocks.connectionLink,
  },
}));
vi.mock('@/hooks/useSubscriptionMirror', () => ({
  useSubscriptionMirror: () => ({ url: null, selectedId: null }),
}));
vi.mock('@/components/connection/MirrorSelector', () => ({ MirrorSelector: () => null }));
vi.mock('@/hooks/useTelegramSDK', () => ({ useTelegramSDK: () => ({ isTelegramWebApp: false }) }));
vi.mock('@/platform', () => ({ useHaptic: () => ({ impact: vi.fn() }) }));
vi.mock('@/store/auth', () => ({
  useAuthStore: (selector: (state: { user: null; isAdmin: false }) => unknown) =>
    selector({ user: null, isAdmin: false }),
}));
vi.mock('@telegram-apps/sdk-react', () => ({ openLink: vi.fn() }));

import Connection from './Connection';

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/connection?sub=7']}>
        <Connection />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.appConfig.mockRejectedValue({ response: { status: 404 } });
  mocks.connectionLink.mockResolvedValue({
    subscription_id: 7,
    mirrors: [],
    subscription_url: 'https://vpn.example/sub/7',
    display_link: 'https://vpn.example/sub/7',
    happ_redirect_link: null,
    happ_scheme_link: null,
    connect_mode: 'subscription',
    hide_link: false,
    instructions: { steps: [] },
  });
});

afterEach(() => cleanup());

describe('connection app-config fallback', () => {
  it('shows the selected subscription link and QR action when app configuration is missing', async () => {
    renderPage();

    expect(
      await screen.findByRole('heading', { name: 'Инструкции приложений недоступны' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Скопировать ссылку' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Показать QR-код' })).toBeTruthy();
    expect(mocks.connectionLink).toHaveBeenCalledWith(7);
  });

  it('does not expose a hidden URL or QR when no allowed alternative exists', async () => {
    mocks.connectionLink.mockResolvedValue({
      subscription_id: 7,
      mirrors: [],
      subscription_url: null,
      display_link: null,
      happ_redirect_link: null,
      happ_scheme_link: null,
      happ_crypto_link: null,
      happ_cryptolink: null,
      happ_link: null,
      connect_mode: 'subscription',
      hide_link: true,
      instructions: { steps: [] },
    });
    renderPage();

    expect(
      await screen.findByRole('heading', { name: 'Не удалось получить данные подключения' }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Скопировать ссылку' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Показать QR-код' })).toBeNull();
  });
});
