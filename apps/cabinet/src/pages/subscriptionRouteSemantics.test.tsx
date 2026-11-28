// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import LegacySubscriptionRedirect, {
  SUBSCRIPTION_DETAIL_ROUTE,
} from './LegacySubscriptionRedirect';
import { subscriptionDetailsPath, tariffSelectionPath } from '@/utils/legacySubscription';

function SubscriptionScreenProbe() {
  const { subscriptionId } = useParams();
  return <h1>Subscription management {subscriptionId}</h1>;
}

afterEach(cleanup);

describe('subscription route semantics', () => {
  it('keeps the canonical detail route distinct from tariff selection', () => {
    expect(SUBSCRIPTION_DETAIL_ROUTE).toBe('/subscriptions/:subscriptionId');
    expect(subscriptionDetailsPath(42)).toBe('/subscriptions/42');
    expect(tariffSelectionPath(42)).toBe('/subscription/purchase?subscriptionId=42');
  });

  it('redirects the legacy singular URL to the selected subscription details', async () => {
    render(
      <MemoryRouter initialEntries={['/subscription/42']}>
        <Routes>
          <Route path="/subscription/:subscriptionId" element={<LegacySubscriptionRedirect />} />
          <Route path={SUBSCRIPTION_DETAIL_ROUTE} element={<SubscriptionScreenProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: 'Subscription management 42' })).toBeTruthy();
  });
});
