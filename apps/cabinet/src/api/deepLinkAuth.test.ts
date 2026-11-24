// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';

it('rejects HTTP 202 as pending rather than treating it as a completed login', async () => {
  const { apiClient } = await import('./client');
  const { authApi } = await import('./auth');
  const post = vi.spyOn(apiClient, 'post').mockRejectedValue({ response: { status: 202 } });

  await expect(authApi.pollDeepLinkToken('non-secret-test-token')).rejects.toMatchObject({
    response: { status: 202 },
  });

  const config = post.mock.calls[0]?.[2];
  expect(config?.validateStatus?.(202)).toBe(false);
  expect(config?.validateStatus?.(200)).toBe(true);
});

it('rejects a 200 response that does not contain a complete user session', async () => {
  const { apiClient } = await import('./client');
  const { authApi, InvalidDeepLinkAuthResponseError } = await import('./auth');
  vi.spyOn(apiClient, 'post').mockResolvedValue({
    data: { access_token: 'access', refresh_token: 'refresh' },
  } as never);

  await expect(authApi.pollDeepLinkToken('non-secret-test-token')).rejects.toBeInstanceOf(
    InvalidDeepLinkAuthResponseError,
  );
});

afterEach(() => vi.restoreAllMocks());
