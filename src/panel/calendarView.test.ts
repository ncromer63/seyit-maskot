import { describe, expect, it } from 'vitest';
import { monthDays, shiftMonth } from './calendarView';

describe('takvim', () => {
  it('tam haftalar, Pazartesi başlar', () => {
    const d = monthDays('2026-12');
    expect([d[0], d.at(-1), d.length]).toEqual(['2026-11-30', '2027-01-03', 35]);
    expect(monthDays('2027-02')).toHaveLength(28);
  });
  it('ay kaydırma yıl sınırını geçer', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
  });
});
