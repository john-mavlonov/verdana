/** Render server-provided period lengths in the viewer's language.
 * The API's human-readable label can be Russian even for English users.
 * Preserve the operator's custom label in Russian, where it is authored.
 */
export function localizedPeriodLabel(days: number, original: string, locale: string): string {
  if (locale.toLowerCase().startsWith('ru')) return original;
  if (!Number.isInteger(days) || days < 1) return original;
  const months = days / 30;
  const isMonths = months === Math.floor(months);
  const count = isMonths ? months : days;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'unit',
      unit: isMonths ? 'month' : 'day',
      unitDisplay: 'long',
      maximumFractionDigits: 0,
    }).format(count);
  } catch {
    return isMonths ? `${count} month${count === 1 ? '' : 's'}` : `${count} day${count === 1 ? '' : 's'}`;
  }
}
