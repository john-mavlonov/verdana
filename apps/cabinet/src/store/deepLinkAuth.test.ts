// @vitest-environment jsdom
import axios, { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

function jwt(expiresAt: number): string {
  return `masked.${btoa(JSON.stringify({ exp: expiresAt }))}.signature`;
}

function makeUser(id: number) {
  return {
    id,
    telegram_id: 900000 + id,
    username: null,
    first_name: 'Test',
    last_name: null,
    email: null,
    email_verified: false,
    balance_kopeks: 0,
    balance_rubles: 0,
    referral_code: null,
    language: 'ru',
    created_at: new Date().toISOString(),
    auth_type: 'telegram' as const,
  };
}

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => vi.restoreAllMocks());

it('does not create a session when deep-link polling returns HTTP 202', async () => {
  const { authApi } = await import('../api/auth');
  const { tokenStorage } = await import('../utils/token');
  const { useAuthStore } = await import('./auth');
  vi.spyOn(authApi, 'pollDeepLinkToken').mockRejectedValue({ response: { status: 202 } });

  await expect(
    useAuthStore.getState().loginWithDeepLink('one-time-test-token'),
  ).rejects.toMatchObject({ response: { status: 202 } });

  expect(useAuthStore.getState().isAuthenticated).toBe(false);
  expect(tokenStorage.getAccessToken()).toBeNull();
  expect(tokenStorage.getRefreshToken()).toBeNull();
});

it('rejects malformed or expired credentials before committing a deep-link session', async () => {
  const { authApi } = await import('../api/auth');
  const { tokenStorage } = await import('../utils/token');
  const { useAuthStore } = await import('./auth');
  vi.spyOn(authApi, 'pollDeepLinkToken').mockResolvedValue({
    access_token: jwt(1),
    refresh_token: 'valid-refresh-token',
    token_type: 'bearer',
    expires_in: 3600,
    user: makeUser(42),
  });

  await expect(useAuthStore.getState().loginWithDeepLink('one-time-test-token')).rejects.toThrow();

  expect(useAuthStore.getState().isAuthenticated).toBe(false);
  expect(tokenStorage.getAccessToken()).toBeNull();
  expect(tokenStorage.getRefreshToken()).toBeNull();
});

it('does not let an in-flight bootstrap overwrite a newer Telegram login', async () => {
  const { authApi } = await import('../api/auth');
  const { apiClient } = await import('../api/client');
  const { tokenStorage } = await import('../utils/token');
  const { useAuthStore } = await import('./auth');
  tokenStorage.setTokens(jwt(Date.now() / 1000 + 3600), 'old-refresh-token');

  let resolveProfile!: (user: Awaited<ReturnType<typeof authApi.getMe>>) => void;
  const staleProfile = new Promise<Awaited<ReturnType<typeof authApi.getMe>>>((resolve) => {
    resolveProfile = resolve;
  });
  vi.spyOn(authApi, 'getMe').mockReturnValue(staleProfile);
  vi.spyOn(authApi, 'pollDeepLinkToken').mockResolvedValue({
    access_token: jwt(Date.now() / 1000 + 7200),
    refresh_token: 'new-refresh-token',
    token_type: 'bearer',
    expires_in: 7200,
    user: makeUser(84),
  });
  vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { is_admin: false } } as never);

  const bootstrap = useAuthStore.getState().initialize();
  await Promise.resolve();
  await useAuthStore.getState().loginWithDeepLink('one-time-test-token');
  resolveProfile(makeUser(42));
  await bootstrap;

  expect(useAuthStore.getState().isAuthenticated).toBe(true);
  expect(useAuthStore.getState().user?.id).toBe(84);
  expect(tokenStorage.getRefreshToken()).toBe('new-refresh-token');
});

it('restores the persisted Telegram session after a fresh app bootstrap', async () => {
  const firstAuthApi = await import('../api/auth');
  const { tokenStorage } = await import('../utils/token');
  const { useAuthStore } = await import('./auth');
  const signedInUser = makeUser(64);
  vi.spyOn(firstAuthApi.authApi, 'pollDeepLinkToken').mockResolvedValue({
    access_token: jwt(Date.now() / 1000 + 3600),
    refresh_token: 'persisted-refresh-token',
    token_type: 'bearer',
    expires_in: 3600,
    user: signedInUser,
  });
  const { apiClient } = await import('../api/client');
  vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { is_admin: false } } as never);

  await useAuthStore.getState().loginWithDeepLink('one-time-test-token');
  expect(tokenStorage.getAccessToken()).not.toBeNull();
  expect(localStorage.getItem('refresh_token')).toBe('persisted-refresh-token');

  vi.resetModules();
  const { authApi } = await import('../api/auth');
  const { apiClient: restoredApiClient } = await import('../api/client');
  const { useAuthStore: restoredStore } = await import('./auth');
  vi.spyOn(authApi, 'getMe').mockResolvedValue(signedInUser);
  vi.spyOn(restoredApiClient, 'get').mockResolvedValue({ data: { is_admin: false } } as never);

  await restoredStore.getState().initialize();

  expect(restoredStore.getState().isAuthenticated).toBe(true);
  expect(restoredStore.getState().user?.id).toBe(64);
  expect(restoredStore.getState().refreshToken).toBe('persisted-refresh-token');
});

it('preserves the user session when the admin authorization probe returns 401', async () => {
  const { apiClient } = await import('../api/client');
  const { tokenStorage } = await import('../utils/token');
  const { useAuthStore } = await import('./auth');
  const accessToken = jwt(Date.now() / 1000 + 3600);
  tokenStorage.setTokens(accessToken, 'valid-refresh-token');
  useAuthStore.setState({ isAuthenticated: true });

  const adapter = apiClient.defaults.adapter;
  apiClient.defaults.adapter = async (config) => {
    throw new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, {
      status: 401,
      statusText: 'Unauthorized',
      data: { detail: 'Admin probe unavailable' },
      headers: new AxiosHeaders(),
      config,
    });
  };
  const refreshRequest = vi.spyOn(axios, 'post');

  try {
    await expect(apiClient.get('/cabinet/auth/me/is-admin')).rejects.toMatchObject({
      response: { status: 401 },
    });
  } finally {
    apiClient.defaults.adapter = adapter;
  }

  expect(refreshRequest).not.toHaveBeenCalled();
  expect(tokenStorage.getAccessToken()).toBe(accessToken);
  expect(tokenStorage.getRefreshToken()).toBe('valid-refresh-token');
  expect(useAuthStore.getState().isAuthenticated).toBe(true);
});
