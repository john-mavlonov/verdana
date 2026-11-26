import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';

import { useFeatureFlags } from '@/hooks/useFeatureFlags';
import {
  ChevronRightIcon,
  ClipboardIcon,
  GamepadIcon,
  GiftIcon,
  InfoIcon,
  WheelIcon,
} from '@/components/icons';

export function HomeQuickLinks() {
  const { t } = useTranslation();
  const { wheelEnabled, hasContests, hasPolls, giftEnabled } = useFeatureFlags();
  const items = [
    ...(wheelEnabled ? [{ path: '/wheel', label: t('nav.wheel'), Icon: WheelIcon }] : []),
    ...(hasContests ? [{ path: '/contests', label: t('nav.contests'), Icon: GamepadIcon }] : []),
    ...(hasPolls ? [{ path: '/polls', label: t('nav.polls'), Icon: ClipboardIcon }] : []),
    { path: '/info', label: t('nav.info'), Icon: InfoIcon },
  ];

  return (
    <div className="flex flex-col gap-3">
      {giftEnabled && (
        <Link
          to="/gift"
          className="group flex min-h-16 items-center gap-3 rounded-2xl border border-accent-400/20 bg-dark-900/55 px-4 py-3 transition-colors hover:border-accent-400/40 hover:bg-dark-800/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-400"
        >
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent-500/10 text-accent-400">
            <GiftIcon className="size-5" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-dark-100">
              {t('gift.pageTitle', 'Подарки')}
            </span>
            <span className="mt-0.5 block text-xs text-dark-400">
              {t('gift.tabBuy')} · {t('gift.tabActivate')}
            </span>
          </span>
          <ChevronRightIcon
            className="size-4 shrink-0 text-dark-400 transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </Link>
      )}
      <nav
        aria-label={t('dashboard.quickAccess', 'Дополнительные разделы')}
        className="flex flex-wrap gap-2"
      >
        {items.map(({ path, label, Icon }) => (
          <Link
            key={path}
            to={path}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-dark-700/30 bg-dark-900/35 px-3 py-2 text-sm text-dark-300 transition-colors hover:border-dark-600/40 hover:bg-dark-800/45 hover:text-dark-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-400"
          >
            <Icon className="h-4 w-4 text-accent-400" aria-hidden="true" />
            <span>{label}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
