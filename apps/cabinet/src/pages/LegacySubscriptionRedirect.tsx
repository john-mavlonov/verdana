import { Navigate, useParams } from 'react-router';

export const SUBSCRIPTION_DETAIL_ROUTE = '/subscriptions/:subscriptionId';

export default function LegacySubscriptionRedirect() {
  const { subscriptionId } = useParams<{ subscriptionId: string }>();
  return <Navigate to={`/subscriptions/${subscriptionId}`} replace />;
}
