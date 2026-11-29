/**
 * Theme-aware glass morphism color tokens.
 * Provides consistent colors for the glassmorphic card components
 * that work on both dark and light backgrounds.
 */
// Цвет текста темы: darkText в тёмной, через ремап .light — lightText в светлой.
const TEXT_VAR = '--color-dark-50';

export function getGlassColors(isDark: boolean) {
  return {
    // Card container
    // Glass surfaces use the operator's configured surface color. Fixed white
    // left the UI permanently pale even when a different lightSurface was chosen.
    cardBg: isDark
      ? 'linear-gradient(145deg, rgba(var(--color-dark-800), 0.90) 0%, rgba(var(--color-dark-800), 0.82) 100%)'
      : 'linear-gradient(145deg, rgba(var(--color-champagne-50), 0.97) 0%, rgba(var(--color-champagne-50), 0.92) 100%)',
    cardBorder: isDark
      ? 'rgba(var(--color-dark-600), 0.35)'
      : 'rgba(var(--color-champagne-600), 0.2)',

    // Inner sections (cards within cards)
    innerBg: isDark ? 'rgba(var(--color-dark-600), 0.12)' : 'rgba(var(--color-champagne-600), 0.08)',
    innerBorder: isDark ? 'rgba(var(--color-dark-600), 0.20)' : 'rgba(var(--color-champagne-600), 0.15)',

    // Hover states
    hoverBg: isDark ? 'rgba(var(--color-dark-600), 0.2)' : 'rgba(var(--color-champagne-600), 0.12)',
    hoverBorder: isDark ? 'rgba(var(--color-dark-600), 0.35)' : 'rgba(var(--color-champagne-600), 0.25)',

    // Text — из палитры оператора, а не зашитые белый/чёрный: иначе кастомный
    // цвет текста не доходил до дашборда и карточек подписок. Годится только
    // для CSS-свойств: в SVG-атрибутах var() не раскрывается — там передавать
    // через style={{ stroke }}.
    text: isDark ? `rgb(var(${TEXT_VAR}))` : 'rgb(var(--color-champagne-950))',
    // Вторичный текст — готовые токены палитры, а не доля основного цвета.
    // Доля (0.4 / 0.3 / 0.25) давала контраст 3.4 и ниже: подписи «Трафик»,
    // «104.0 / 1500 ГБ» и дата в карточке подписки читались с трудом. Токены
    // dark-400/500 клампятся по контрасту в applyThemeColors, поэтому остаются
    // читаемыми на любой палитре оператора.
    textSecondary: isDark ? 'rgb(var(--color-dark-400))' : 'rgb(var(--color-champagne-600))',
    textMuted: isDark ? 'rgb(var(--color-dark-500))' : 'rgb(var(--color-champagne-500))',
    textFaint: isDark ? 'rgb(var(--color-dark-500))' : 'rgb(var(--color-champagne-500))',
    textGhost: isDark ? 'rgba(var(--color-dark-50), 0.08)' : 'rgba(var(--color-champagne-950), 0.06)',

    // Progress bar track
    trackBg: isDark ? 'rgba(var(--color-dark-500), 0.15)' : 'rgba(var(--color-champagne-600), 0.14)',
    trackBorder: isDark ? 'rgba(var(--color-dark-500), 0.15)' : 'rgba(var(--color-champagne-600), 0.15)',

    // Code blocks
    codeBg: isDark ? 'rgba(var(--color-dark-600), 0.12)' : 'rgba(var(--color-champagne-600), 0.1)',
    codeBorder: isDark ? 'rgba(var(--color-dark-600), 0.18)' : 'rgba(var(--color-champagne-600), 0.15)',

    // Glow effects — reduced in light mode
    glowAlpha: isDark ? '15' : '08',

    // Shadows for light mode depth
    shadow: isDark ? 'none' : '0 2px 16px rgba(0,0,0,0.08), 0 0 0 1px rgba(0,0,0,0.03)',
  };
}
