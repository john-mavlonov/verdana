import { useQuery } from '@tanstack/react-query';
import { subscriptionApi } from '@/api/subscription';
import type { PurchaseOptions } from '@/types';

/** A product is actually purchasable, not just displayed in the catalog. */
export function hasPurchasablePlan(options: PurchaseOptions | undefined): boolean {
  if (!options) return false;
  if (options.sales_mode === 'classic') {
    return options.periods.some((period) => period.is_available);
  }
  return options.tariffs.some(
    (tariff) =>
      tariff.is_available &&
      tariff.is_purchased !== true &&
      (tariff.is_daily === true || tariff.periods.length > 0),
  );
}

/**
 * Use the real purchase-options endpoint, which honors the enabled tariffs,
 * pricing periods, and tariffs already owned by this user.
 * An API failure must NOT show a button leading to a disabled checkout.
 */
export function usePurchasablePlans(enabled = true) {
  const query = useQuery({
    queryKey: ['purchase-options', 'catalog-availability'],
    queryFn: () => subscriptionApi.getPurchaseOptions(),
    enabled,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  return { ...query, canBuy: hasPurchasablePlan(query.data) };
}
