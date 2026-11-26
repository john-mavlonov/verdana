import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { usePlatform } from '../platform';
import { BackIcon } from './icons';

interface WebBackButtonProps {
  to: string;
  replace?: boolean;
  className?: string;
}

/**
 * Back button visible only on web platform.
 * Hidden in Telegram Mini App — native back button handles navigation there.
 */
export function WebBackButton({ to, replace, className }: WebBackButtonProps) {
  const { platform } = usePlatform();
  const { t } = useTranslation();
  const label = t('common.back', 'Назад');

  if (platform === 'telegram') return null;

  return (
    <Link
      to={to}
      replace={replace}
      aria-label={label}
      title={label}
      className={
        className ||
        'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-dark-700 bg-dark-800 transition-colors hover:border-dark-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-400'
      }
    >
      <BackIcon aria-hidden="true" />
    </Link>
  );
}
