import { describe, expect, it } from 'vitest';
import { getStartParamRoute } from './startParamRoutes';

describe('getStartParamRoute', () => {
  it('opens the purchase catalog for the subscriptions bot button', () => {
    expect(getStartParamRoute('subscriptions')).toBe('/subscription/purchase');
  });

  it('preserves subscription renewal deep links', () => {
    expect(getStartParamRoute('renew_42')).toBe('/subscriptions/42/renew');
  });

  it('preserves admin ticket deep links', () => {
    expect(getStartParamRoute('admin_ticket_42')).toBe('/admin/tickets/42');
  });

  it('returns null for missing or unsupported start parameters', () => {
    expect(getStartParamRoute(undefined)).toBeNull();
    expect(getStartParamRoute('unknown')).toBeNull();
  });
});
