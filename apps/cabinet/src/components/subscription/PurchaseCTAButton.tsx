import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ChevronRightIcon, SubscriptionIcon, PlusIcon } from '@/components/icons';
import type { Subscription } from '../../types';
import { buttonVariants } from '@/components/primitives/Button/Button.variants';
import { cn } from '@/lib/utils';
import { canOpenTariffSwitch, needsTariff, tariffSelectionPath } from '../../utils/legacySubscription';
import {
  actionTileClass, actionTileIconClass, actionTileTitleClass,
  actionTileDescriptionClass, actionTileChevronClass,
} from '@/components/ui/actionTileStyles';

interface PurchaseCTAButtonProps {
  subscription: Subscription | null;
  isMultiTariff?: boolean;
  isTariffsMode?: boolean;
  /** True when at least one enabled/purchasable tariff remains. */
  canBuyPlans?: boolean;
  /** Both upgrade and downgrade disabled in the admin -> no switch action. */
  canSwitchTariff?: boolean;
}

function ActionTile({ to, title, description, purchase = false }: {
  to: string;
  title: string;
  description?: string;
  purchase?: boolean;
}) {
  const Icon = purchase ? PlusIcon : SubscriptionIcon;
  return (
    <Link to={to} aria-label={title} className={actionTileClass}>
      <span className={actionTileIconClass}><Icon className="size-5" /></span>
      <span className="min-w-0 flex-1">
        <span className={actionTileTitleClass}>{title}</span>
        {description && <span className={actionTileDescriptionClass}>{description}</span>}
      </span>
      <ChevronRightIcon className={actionTileChevronClass} />
    </Link>
  );
}

export default function PurchaseCTAButton({
  subscription,
  isMultiTariff = false,
  isTariffsMode = false,
  canBuyPlans = true,
  canSwitchTariff = true,
}: PurchaseCTAButtonProps) {
  const { t } = useTranslation();
  const isExpired = !subscription ||
    (!subscription.is_active && !subscription.is_trial && !subscription.is_limited);
  const isTrial = subscription?.is_trial;
  const isDaily = subscription?.is_daily;
  const requiresTariff = needsTariff(subscription);

  if (isTariffsMode && subscription && canOpenTariffSwitch(subscription)) {
    if (isDaily && !canSwitchTariff) return null;
    return (
      <div className="flex flex-col gap-3 sm:flex-row">
        {!isDaily && (
          <Link
            to={`/subscriptions/${subscription.id}/renew`}
            className={cn(
              buttonVariants({ variant: 'primary', size: 'lg' }),
              'flex-none shadow-none hover:-translate-y-px hover:bg-accent-500 hover:shadow-none active:translate-y-0 active:bg-accent-500 focus-visible:ring-dark-100 sm:flex-1',
            )}
          >
            {t('subscription.extend')}
          </Link>
        )}
        {canSwitchTariff && (
          <Link
            to={tariffSelectionPath(subscription.id)}
            className={cn(
              buttonVariants({ variant: 'secondary', size: 'lg' }),
              'flex-none focus-visible:ring-dark-100 sm:flex-1',
            )}
          >
            {t('subscription.switchTariff.title')}
          </Link>
        )}
      </div>
    );
  }

  // Daily plans renew automatically, so do not show a dead manual renewal link.
  if (isMultiTariff && isDaily && !isExpired) return null;
  // No active sale in the admin: do not advertise a new subscription.
  if ((!subscription || isExpired || isTrial || requiresTariff) && !canBuyPlans) return null;

  const title = requiresTariff
    ? t('subscription.cta.moveToTariff')
    : isExpired
      ? t('subscription.getSubscription')
      : isTrial
        ? t('subscription.trialUpgrade.title')
        : t('subscription.extend');
  const description = isExpired
    ? t('subscription.cta.expiredHint')
    : requiresTariff
      ? t('subscription.cta.moveToTariffHint')
      : isTrial
        ? t('subscription.cta.trialHint')
        : isMultiTariff
          ? t('subscription.cta.renewHint', 'Продление подписки')
          : t('subscription.cta.activeHint');
  const to =
    (requiresTariff || isTrial) && subscription?.id
      ? tariffSelectionPath(subscription.id)
      : isMultiTariff && subscription?.id && !isTrial
        ? `/subscriptions/${subscription.id}/renew`
        : '/subscription/purchase';
  return <ActionTile to={to} title={title} description={description} purchase={isExpired || Boolean(isTrial)} />;
}
