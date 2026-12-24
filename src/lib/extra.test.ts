import { describe, expect, it } from 'vitest';
import { nearestTasks } from './recurrence';
import { canTickPrayer, prayerDoneKey, weekPrayerStats } from './prayerlog';
import { pickWord, pruneHistory, wordSlots } from './words';
import type { DayTimes, Task } from './types';

const TIMES: DayTimes = { fajr: '06:00', sunrise: '07:30', dhuhr: '12:00', asr: '14:30', maghrib: '17:00', isha: '18:30' };
const task = (id: string, time?: string): Task => ({ id, title: id, date: '2026-12-14', time, repeat: { kind: 'none' }, remind: [], done: {} });

describe('en yakın görevler', () => {
  it('geçmiş saatliler elenir, saatsizler sona', () => {
    const list = [task('a', '09:00'), task('b', '15:00'), task('c'), task('d', '16:00')];
    expect(nearestTasks(list, '2026-12-14', new Date(2026, 11, 14, 10, 0)).map((t) => t.id)).toEqual(['b', 'd', 'c']);
    expect(nearestTasks([], '2026-12-14', new Date())).toEqual([]);
  });
});

describe('namaz tiki ve haftalık sayım', () => {
  const get = () => TIMES;
  it('vakit girmeden tiklenemez', () => {
    expect(canTickPrayer('2026-12-14', '14:30', new Date(2026, 11, 14, 14, 29))).toBe(false);
    expect(canTickPrayer('2026-12-14', '14:30', new Date(2026, 11, 14, 14, 30))).toBe(true);
  });
  it('yalnız vakti geçmiş 5 vakit sayılır (Güneş hariç)', () => {
    // Pazartesi 13:00: imsak + öğle geçti (güneş sayılmaz)
    const now = new Date(2026, 11, 14, 13, 0);
    expect(weekPrayerStats('2026-12-14', now, get, {})).toEqual({ done: 0, total: 2 });
    const done = { [prayerDoneKey('2026-12-14', 'fajr')]: true as const };
    expect(weekPrayerStats('2026-12-14', now, get, done)).toEqual({ done: 1, total: 2 });
  });
  it('hafta toplamı: 6 gün sonunda 30, tüm hafta 35', () => {
    expect(weekPrayerStats('2026-12-14', new Date(2026, 11, 19, 23, 0), get, {}).total).toBe(30);
    expect(weekPrayerStats('2026-12-14', new Date(2026, 11, 20, 23, 0), get, {}).total).toBe(35);
  });
});

describe('günün sözleri', () => {
  it('3 slot, 09:00-21:00, en az 3 saat arayla, 2 ayet 1 hadis, güne göre sabit', () => {
    for (let d = 1; d <= 60; d++) {
      const date = `2026-${d <= 30 ? '11' : '12'}-${String(((d - 1) % 30) + 1).padStart(2, '0')}`;
      const s = wordSlots(date);
      expect(s).toHaveLength(3);
      expect(s.filter((x) => x.kind === 'hadis')).toHaveLength(1);
      expect(s[0].at.getHours()).toBeGreaterThanOrEqual(9);
      expect(s[2].at.getHours() * 60 + s[2].at.getMinutes()).toBeLessThanOrEqual(21 * 60);
      for (let i = 1; i < 3; i++) expect(s[i].at.getTime() - s[i - 1].at.getTime()).toBeGreaterThanOrEqual(180 * 60_000);
      expect(wordSlots(date).map((x) => x.at.getTime())).toEqual(s.map((x) => x.at.getTime()));
    }
  });
  it('60 gün tekrar etmez, hepsi kullanıldıysa en eskiyi seçer', () => {
    const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const hist = { a: '2026-12-10', b: '2026-12-01' };
    expect(pickWord(items, hist, '2026-12-15', 's')!.id).toBe('c');
    expect(pickWord(items, { ...hist, c: '2026-12-14' }, '2026-12-15', 's')!.id).toBe('b');
    expect(pickWord(items, { a: '2026-12-01', b: '2026-12-02', c: '2026-12-03' }, '2026-12-15', 's')!.id).toBe('a');
    expect(pickWord([], {}, '2026-12-15', 's')).toBeUndefined();
  });
  it('geçmiş budanır', () => {
    expect(Object.keys(pruneHistory({ a: '2026-01-01', b: '2026-12-10' }, '2026-12-15'))).toEqual(['b']);
  });
});

describe('vecize tekrar etmeme (14 gün)', () => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  it('14 gün içinde gösterilen seçilmez, 14 gün geçince yeniden havuza girer', () => {
    const hist = { a: '2026-12-10', b: '2026-12-01' };
    expect(pickWord(items, hist, '2026-12-15', 's', 14)!.id).not.toBe('a');
    for (let i = 0; i < 20; i++) expect(['b', 'c']).toContain(pickWord(items, hist, '2026-12-15', `s${i}`, 14)!.id);
    expect(pickWord(items, { a: '2026-12-01', b: '2026-12-02', c: '2026-12-03' }, '2026-12-20', 's', 14)).toBeDefined();
    expect(Object.keys(pruneHistory({ a: '2026-12-01', b: '2026-12-10' }, '2026-12-15', 14))).toEqual(['b']);
  });
});
