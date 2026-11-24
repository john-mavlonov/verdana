// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const storageDescriptors = new Map<string, PropertyDescriptor | undefined>();

function blockStorage(name: 'localStorage' | 'sessionStorage') {
  storageDescriptors.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
  Object.defineProperty(globalThis, name, {
    configurable: true,
    get() {
      throw new DOMException('Storage access denied', 'SecurityError');
    },
  });
}

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(async () => {
  for (const [name, descriptor] of storageDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete (globalThis as Record<string, unknown>)[name];
  }
  storageDescriptors.clear();
  const { resetSafeStorage } = await import('./safeStorage');
  resetSafeStorage();
  vi.restoreAllMocks();
});

it.each(['localStorage', 'sessionStorage'] as const)(
  'does not report a session as saved when %s is blocked',
  async (blockedStorage) => {
    blockStorage(blockedStorage);
    const { AuthStorageError, tokenStorage } = await import('./token');

    expect(() => tokenStorage.setTokens('masked-access-token', 'masked-refresh-token')).toThrow(
      AuthStorageError,
    );
    expect(tokenStorage.getAccessToken()).toBeNull();
    expect(tokenStorage.getRefreshToken()).toBeNull();
  },
);
