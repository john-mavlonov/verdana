import { Link, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';

import { cn } from '@/lib/utils';
import { usePlatform } from '@/platform';
import { HIDDEN_UNDER_KEYBOARD, useVirtualKeyboard } from '@/hooks/useVirtualKeyboard';

import { HomeIcon, SubscriptionIcon, UserIcon } from './icons';
import type { MobileNavItem, MobileNavKey } from './mobileNavRoutes';

type NavIcon = React.ComponentType<{ className?: string }>;

const ICONS: Record<MobileNavKey, NavIcon> = {
  dashboard: HomeIcon,
  subscription: SubscriptionIcon,
  profile: UserIcon,
};

interface MobileBottomNavProps {
  items: readonly MobileNavItem[];
}

export function MobileBottomNav({ items }: MobileBottomNavProps) {
  const { t } = useTranslation();
  const location = useLocation();
  const { haptic } = usePlatform();
  const isKeyboardOpen = useVirtualKeyboard();

  const isActive = (path: string) => {
    if (path === '/') return location.pathname === '/';
    if (path === '/subscriptions') {
      return location.pathname.startsWith(path) || location.pathname === '/subscription/purchase';
    }
    return location.pathname.startsWith(path);
  };

  const handleNavClick = () => {
    haptic.impact('light');
  };

  return (
    <nav
      aria-label={t('dashboard.quickAccess', 'Основная навигация')}
      className={cn(
        'fixed z-50 transition-all duration-200 lg:hidden',
        'border border-dark-700/35 bg-dark-900/95 backdrop-blur-linear',
        isKeyboardOpen ? HIDDEN_UNDER_KEYBOARD : 'opacity-100',
      )}
      style={{
        bottom: 'var(--mobile-nav-offset)',
        left: 'max(16px, env(safe-area-inset-left, 0px))',
        right: 'max(16px, env(safe-area-inset-right, 0px))',
        maxWidth: '440px',
        marginInline: 'auto',
        borderRadius: '20px',
        padding: '6px',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.18)',
      }}
    >
      <div className="flex gap-1">
        {items.map((item) => {
          const Icon = ICONS[item.key];
          const active = isActive(item.path);
          return (
            <Link
              key={item.path}
              to={item.path}
              onClick={handleNavClick}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'relative flex min-w-0 flex-1 flex-col items-center justify-center rounded-2xl px-2 py-2 transition-colors duration-200',
                active ? 'text-accent-400' : 'text-dark-400 hover:text-dark-200',
              )}
            >
              {active && (
                <motion.span
                  layoutId="bottom-nav-active"
                  className="absolute inset-0 rounded-2xl bg-accent-500/10"
                  transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                />
              )}
              <Icon className="relative z-10 h-5 w-5" aria-hidden="true" />
              <span className="relative z-10 mt-1 max-w-full truncate text-xs">
                {t(`navShort.${item.key}`, { defaultValue: t(`nav.${item.key}`) })}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
