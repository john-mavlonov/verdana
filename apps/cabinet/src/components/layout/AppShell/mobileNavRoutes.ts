export type MobileNavKey = 'dashboard' | 'subscription' | 'profile';

export interface MobileNavItem {
  /** Ключ пункта: хвост ключа перевода `nav.*` и ключ иконки в панели. */
  readonly key: MobileNavKey;
  readonly path: string;
}

/** Флаги оставлены для совместимости с вызывающими местами и тестами. */
export interface MobileNavFlags {
  readonly wheelEnabled?: boolean;
  readonly referralEnabled?: boolean;
  readonly lite?: boolean;
}

const DASHBOARD: MobileNavItem = { key: 'dashboard', path: '/' };
const SUBSCRIPTION: MobileNavItem = { key: 'subscription', path: '/subscriptions' };
const PROFILE: MobileNavItem = { key: 'profile', path: '/profile' };

/** Экраны вне основных разделов, на которых нижняя панель остаётся доступна. */
const QUICK_ACTION_PATHS = new Set(['/balance', '/referral', '/support', '/subscription/purchase']);

/** Основные разделы кабинета — быстрые функции живут на главной странице. */
export function mobileNavItems(_flags: MobileNavFlags = {}): readonly MobileNavItem[] {
  return [DASHBOARD, SUBSCRIPTION, PROFILE];
}

function withoutTrailingSlash(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

/**
 * Карточка подписки — экран кнопки «Подписки», если список автоматически
 * перенаправил пользователя к единственной подписке.
 */
const SUBSCRIPTION_DETAIL_RE = /^\/subscriptions\/\d+$/;

export function isMobileNavScreen(pathname: string, items: readonly MobileNavItem[]): boolean {
  const path = withoutTrailingSlash(pathname);
  if (items.some((item) => item.path === path) || QUICK_ACTION_PATHS.has(path)) return true;
  return items.some((item) => item.path === SUBSCRIPTION.path) && SUBSCRIPTION_DETAIL_RE.test(path);
}
