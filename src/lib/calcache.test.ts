import { describe, expect, it } from 'vitest';
import { FAIL_KEEP, keepMonths, pruneCalendars, trimFailures } from './calcache';
import type { DayTimes } from './types';

const day: Record<string, DayTimes> = {};
const P = '34||';

describe('takvim önbelleği', () => {
  it('içinde bulunulan ve sonraki ay (yıl dönümü dahil)', () => {
    expect(keepMonths(new Date(2026, 5, 10))).toEqual(['2026-06', '2026-07']);
    expect(keepMonths(new Date(2026, 11, 31))).toEqual(['2026-12', '2027-01']);
  });
  it('başka konum ve eski aylar atılır, istenen ek anahtar kalır', () => {
    const cache = { [`${P}2026-11`]: day, [`${P}2026-12`]: day, [`${P}2027-01`]: day, [`${P}2027-02`]: day, '06||2026-12': day };
    const out = pruneCalendars(cache, P, keepMonths(new Date(2026, 11, 15)), `${P}2026-11`);
    expect(Object.keys(out).sort()).toEqual([`${P}2026-11`, `${P}2026-12`, `${P}2027-01`]);
  });
  it('başarısızlık kayıtları süre dolunca ve sayı sınırında atılır', () => {
    const m = new Map<string, number>([['eski', 0]]);
    for (let i = 0; i < 20; i++) m.set(`k${i}`, 1_000_000 + i);
    trimFailures(m, 1_000_100, 15 * 60_000);
    expect(m.has('eski')).toBe(false);
    expect(m.size).toBe(FAIL_KEEP);
    expect(m.has('k19')).toBe(true);
    expect(m.has('k0')).toBe(false);
  });
});
