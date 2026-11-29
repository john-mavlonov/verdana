/**
 * Shared cabinet action-tile palette.
 *
 * The Gifts tile on the dashboard is the visual reference. Every inline
 * subscription action uses these same theme-controlled colors instead of
 * creating a parallel set of rgba/hex overrides.
 */
export const actionTileClass =
  'group flex min-h-16 w-full items-center gap-3 rounded-2xl border border-accent-400/20 bg-dark-900/55 px-4 py-3 text-left transition-colors hover:border-accent-400/40 hover:bg-dark-800/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-400';

export const actionTileIconClass =
  'flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent-500/10 text-accent-400';

export const actionTileTitleClass = 'block text-sm font-semibold text-dark-100';
export const actionTileDescriptionClass = 'mt-0.5 block text-xs text-dark-400';
export const actionTileChevronClass =
  'size-4 shrink-0 text-dark-400 transition-transform group-hover:translate-x-0.5';

/** Small header actions use precisely the same color roles as the Gifts tile. */
export const compactActionTileClass =
  'group inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-accent-400/20 bg-dark-900/55 px-3 py-2 text-sm font-medium text-dark-100 transition-colors hover:border-accent-400/40 hover:bg-dark-800/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-400';
