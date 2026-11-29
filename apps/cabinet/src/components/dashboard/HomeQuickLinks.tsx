import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';

import { useFeatureFlags } from '@/hooks/useFeatureFlags';
import { actionTileClass, actionTileIconClass, actionTileTitleClass, actionTileDescriptionClass, actionTileChevronClass } from '@/components/ui/actionTileStyles';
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
          className={actionTileClass}
        >
          <span className={actionTileIconClass}>
            <GiftIcon className="size-5" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className={actionTileTitleClass}>
              {t('gift.pageTitle', 'Подарки')}
            </span>
            <span className={actionTileDescriptionClass}>
              {t('gift.tabBuy')} · {t('gift.tabActivate')}
            </span>
          </span>
          <ChevronRightIcon
            className={actionTileChevronClass}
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
