# Contract: one operator palette across the cabinet

Last reviewed: 2026-11-29. Scope: web user cabinet and admin UI.

## Source of truth

There is ONE theme editor, `ThemeColors` (see `src/types/theme.ts`), with:
- Accent: `accent`
- Dark: `darkBackground`, `darkSurface`, `darkText`, `darkTextSecondary`
- Light: `lightBackground`, `lightSurface`, `lightText`, `lightTextSecondary`
- Status: `success`, `warning`, `error`

No duplicate pickers for a heading, balance card, menu icon, support card, etc.

`useThemeColors.ts` resolves user-entered colors to CSS tokens and now adjusts
primary text **only when needed** to prevent unreadable text/surface pairs.
An operator-selected readable color is preserved.

## Required semantic roles

| UI role | Dark token | Light token |
| --- | --- | --- |
| Card surface | `--color-dark-800` | `--color-champagne-50` |
| Page background | `--color-dark-950` | `--color-champagne-200` |
| Primary text | `--color-dark-50` | `--color-champagne-950` |
| Secondary text | `--color-dark-400` | `--color-champagne-600` |
| Quiet caption | `--color-dark-500` | `--color-champagne-500` |

`globals.css` remaps `dark-*` utilities to the appropriate `champagne-*`
tokens when `html.light` is active. When a component already knows `isDark`,
`getGlassColors(isDark)` returns explicit theme-specific variables, avoiding
a mismatch between a glass surface and its text color.

All repeated subscription, dashboard, balance and support tiles should use
`getGlassColors` instead of ad-hoc white/black/glass gradients.

For a **filled status button**, use matching on-color tokens:
- `bg-accent-500 text-on-accent`
- `bg-success-500 text-on-success`
- `bg-warning-500 text-on-warning`
- `bg-error-500 text-on-error`

Never use `text-white` on a fill taken from the operator's theme: the operator
may choose a light green, yellow, or accent. Use status colors only to express
status and actions; do not invent new warning/red shades for the same role.

## Video

A video is a background, not a second theme. The optional visibility toggle
`contrast_enabled` is off by default and changes only the strength of the
surface and outline, **not** the palette. Prior saved `contrast_*` color values
are tolerated by the server for compatibility but ignored by the web UI.
Disabling the toggle restores ordinary styles. Do not reintroduce a separate
video color picker.

## Legitimate exceptions

- QR code backgrounds are deliberately white because scanning reliability
  requires a quiet high-contrast field.
- BrandName supports explicit per-letter operator-selected branding colors;
  its light-header outline is derived from the theme, not a new color picker.
- A user-created prize or custom label color is content data and should not
  be silently rewritten as a theme color.
- Shadows, transparent masks, media content, platform-specific brand
  identities, and visualizations with category-specific data colors may
  require neutral or deliberate colors; this must not become an alternative
  palette for ordinary UI controls.

## Regression checklist

At minimum review on phone (360px, 390px), tablet and desktop in BOTH themes,
after changing each editable color in the admin theme:
- Dashboard: heading, Manage all, Buy another, active/expired/trial cards,
  balance, referrals, support, gifts, bottom navigation
- Subscriptions: list/detail, traffic, device actions, renewal, change plan
- Purchase: periods, discount badges, payment actions and results
- Profile, balance/top-up, support and tickets, instructions and login
- Admin: settings, tariff editing, promotions, roles, withdrawals and
  other status-filled buttons

Code review scanned 46 user-facing page files and 79 admin page files for
hardcoded white/black/hex fills, plus common UI components. This is a static
code audit, **not** proof of an end-to-end live browser walkthrough. Before
release, build the frontend and run the theme and component regression tests.
