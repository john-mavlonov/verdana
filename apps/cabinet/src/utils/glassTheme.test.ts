import { describe, expect, it } from 'vitest';
import { getGlassColors } from './glassTheme';

/** A single operator-configured palette owns every glass card. */
describe('getGlassColors', () => {
  it.each([true, false])('uses theme variables, never hardcoded white/black (isDark=%s)', (isDark) => {
    const g = getGlassColors(isDark);
    for (const token of [
      g.text, g.textSecondary, g.textMuted, g.textFaint, g.textGhost,
      g.cardBg, g.cardBorder, g.innerBg, g.innerBorder,
      g.hoverBg, g.hoverBorder, g.trackBg, g.trackBorder,
    ]) {
      expect(token).toContain('var(--color-');
    }
    expect(g.cardBg).not.toContain('rgba(255,255,255');
    expect(g.cardBg).not.toContain('rgba(0,0,0');
  });

  it('uses the exact operator light palette when isDark=false', () => {
    const g = getGlassColors(false);
    expect(g.cardBg).toContain('--color-champagne-50');
    expect(g.text).toBe('rgb(var(--color-champagne-950))');
    expect(g.textSecondary).toBe('rgb(var(--color-champagne-600))');
    expect(g.textMuted).toBe('rgb(var(--color-champagne-500))');
  });

  it('uses the exact operator dark palette when isDark=true', () => {
    const g = getGlassColors(true);
    expect(g.cardBg).toContain('--color-dark-800');
    expect(g.text).toBe('rgb(var(--color-dark-50))');
    expect(g.textSecondary).toBe('rgb(var(--color-dark-400))');
    expect(g.textMuted).toBe('rgb(var(--color-dark-500))');
  });

  it('keeps ghost decoration translucent rather than ghosting actual text', () => {
    expect(getGlassColors(true).textGhost).toContain('rgba(');
  });
});
