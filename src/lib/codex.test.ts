import { describe, expect, it } from 'vitest';
import { prayerAt } from './dates';
import { parseAladhanCalendar } from './prayer';
import { buildCandidates, dueCandidates } from './scheduler';
import { DEFAULT_SETTINGS, type Task } from './types';

describe('namaz saati mutlak (Türkiye UTC+3)', () => {
  it('prayerAt cihaz saat diliminden bağımsız', () => {
    expect(prayerAt('2026-12-15', '15:12').toISOString()).toBe('2026-12-15T12:12:00.000Z');
    expect(prayerAt('2026-12-15', '00:30').toISOString()).toBe('2026-12-14T21:30:00.000Z');
  });
});

describe('Aladhan doğrulama', () => {
  const mk = (fajr: string, date: string) => ({ data: [{ timings: { Fajr: fajr, Sunrise: '06:40', Dhuhr: '12:05', Asr: '15:12', Maghrib: '17:30', Isha: '18:55' }, date: { gregorian: { date } } }] });
  it('geçersiz saat ve tarih reddedilir', () => {
    expect(() => parseAladhanCalendar(mk('99:99 (+03)', '15-12-2026'))).toThrow();
    expect(() => parseAladhanCalendar(mk('05:12', '31-02-2026'))).toThrow();
    expect(() => parseAladhanCalendar(mk('05:12', '15-12-2026'))).not.toThrow();
  });
});

describe('gün sınırı bildirimleri', () => {
  const task: Task = { id: 't', title: 'Gece', date: '2026-12-16', time: '00:01', repeat: { kind: 'none' }, remind: [10, 0], done: {} };
  const settings = { ...DEFAULT_SETTINGS, province: '34' };
  it('yarın 00:01 görevinin 10 dk önceki ihtarı bugün 23:51 de hesaplanır', () => {
    const cands = ['2026-12-15', '2026-12-16'].flatMap((date) => buildCandidates({ date, times: undefined, tasks: [task], settings }));
    const due = dueCandidates(cands, new Date(2026, 11, 15, 23, 52), {});
    expect(due.map((c) => c.key)).toEqual(['task:t:2026-12-16:10']);
  });
});
