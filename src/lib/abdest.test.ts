import { describe, expect, it } from 'vitest';
import { buildCandidates, dueCandidates, prayerKey } from './scheduler';
import { DEFAULT_SETTINGS, type DayTimes } from './types';

const TIMES: DayTimes = { fajr: '05:30', sunrise: '07:00', dhuhr: '12:30', asr: '14:30', maghrib: '17:00', isha: '18:30' };
const settings = { ...DEFAULT_SETTINGS, province: '34' };
const base = { date: '2026-12-14', times: TIMES, tasks: [], settings };

describe('abdest uyarısı', () => {
  it('her vakitten 10 dk önce bir kez gelir', () => {
    const c = buildCandidates(base);
    const a = c.find((x) => x.key === prayerKey('2026-12-14', 'asr', 10))!;
    expect(a.at).toEqual(new Date(2026, 11, 14, 14, 20));
    expect(a.body).toBe('İkindi vaktine 10 dakika var, abdest tazeleyelim mi?');
    const now = new Date(2026, 11, 14, 14, 20, 15);
    const due = dueCandidates(c, now, {});
    expect(due.map((x) => x.key)).toEqual(['prayer:2026-12-14:asr:10']);
    expect(dueCandidates(c, new Date(2026, 11, 14, 14, 21), { [due[0].key]: now.getTime() })).toEqual([]);
  });
  it('güneş vaktinden önce abdest uyarısı yoktur', () => {
    const c = buildCandidates({ ...base, settings: { ...settings, sunriseNotify: true } });
    expect(c.some((x) => x.key === prayerKey('2026-12-14', 'sunrise', 10))).toBe(false);
    expect(c.filter((x) => x.key.endsWith(':10'))).toHaveLength(5);
  });
  it('30 dk önceki bildirim kapalıysa abdest uyarısı da çıkmaz', () => {
    const c = buildCandidates({ ...base, settings: { ...settings, prayerBefore30: false } });
    expect(c.some((x) => x.key.endsWith(':10'))).toBe(false);
  });
});
