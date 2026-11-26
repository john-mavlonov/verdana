import { describe, expect, it } from 'vitest';
import { isMobileNavScreen, mobileNavItems } from './mobileNavRoutes';

describe('mobileNavItems', () => {
  it('содержит три основных раздела независимо от флагов и режима', () => {
    const expected = ['/', '/subscriptions', '/profile'];
    expect(mobileNavItems({}).map((item) => item.path)).toEqual(expected);
    expect(
      mobileNavItems({ wheelEnabled: true, referralEnabled: true, lite: true }).map(
        (item) => item.path,
      ),
    ).toEqual(expected);
  });

  it('ключ пункта совпадает с ключом перевода nav.*', () => {
    expect(mobileNavItems({}).map((item) => item.key)).toEqual([
      'dashboard',
      'subscription',
      'profile',
    ]);
  });
});

describe('isMobileNavScreen', () => {
  const items = mobileNavItems({});

  it('основные разделы, быстрые действия и единственная карточка подписки — да', () => {
    for (const path of [
      '/',
      '/subscriptions',
      '/subscriptions/12',
      '/profile',
      '/balance',
      '/referral',
      '/support',
      '/subscription/purchase',
    ]) {
      expect(isMobileNavScreen(path, items), path).toBe(true);
    }
  });

  it('хвостовой слеш не мешает', () => {
    expect(isMobileNavScreen('/profile/', items)).toBe(true);
    expect(isMobileNavScreen('/subscriptions/12/', items)).toBe(true);
  });

  it('админка, быстрые разделы и вложенные страницы — нет', () => {
    for (const path of [
      '/admin',
      '/admin/reachability',
      '/balance/top-up',
      '/referral/withdrawal/request',
      '/support/tickets/12',
      '/wheel',
      '/profile/accounts',
      '/subscriptions/12/renew',
    ]) {
      expect(isMobileNavScreen(path, items), path).toBe(false);
    }
  });
});
