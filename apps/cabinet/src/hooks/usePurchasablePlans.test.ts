import { describe, expect, it } from 'vitest';
import { hasPurchasablePlan } from './usePurchasablePlans';
import type { PurchaseOptions } from '@/types';

const tariff = (active: boolean, purchased = false) => ({
  id: 2, name: 'PRO', is_available: active, is_purchased: purchased,
  is_daily: false, periods: [{ days: 30 }],
});

describe('hasPurchasablePlan (operator enabled sales)', () => {
  it('hides Buy another when all enabled tariffs are already purchased', () => {
    expect(hasPurchasablePlan({
      sales_mode: 'tariffs', tariffs: [tariff(true, true)],
    } as unknown as PurchaseOptions)).toBe(false);
  });

  it('hides Buy another when the admin disables every tariff', () => {
    expect(hasPurchasablePlan({
      sales_mode: 'tariffs', tariffs: [tariff(false)],
    } as unknown as PurchaseOptions)).toBe(false);
  });

  it('shows Buy another only for an available unpurchased tariff', () => {
    expect(hasPurchasablePlan({
      sales_mode: 'tariffs', tariffs: [tariff(false), tariff(true, true), tariff(true)],
    } as unknown as PurchaseOptions)).toBe(true);
  });

  it('hides disabled classic periods and empty catalogs', () => {
    expect(hasPurchasablePlan({
      sales_mode: 'classic', periods: [{ is_available: false }],
    } as unknown as PurchaseOptions)).toBe(false);
    expect(hasPurchasablePlan(undefined)).toBe(false);
  });
});
