import { describe, expect, it } from 'vitest';
import { localizedPeriodLabel } from './periodLabel';

describe('tariff duration labels', () => {
  it('renders Russian server labels in English without leaking Russian', () => {
    expect(localizedPeriodLabel(60, '2 месяца', 'en')).toBe('2 months');
    expect(localizedPeriodLabel(90, '3 месяца', 'en')).toBe('3 months');
    expect(localizedPeriodLabel(45, '45 дней', 'en')).toBe('45 days');
  });
  it('keeps operator-edited Russian names for Russian users', () => {
    expect(localizedPeriodLabel(60, 'Специальные 2 месяца', 'ru')).toBe('Специальные 2 месяца');
  });
});
