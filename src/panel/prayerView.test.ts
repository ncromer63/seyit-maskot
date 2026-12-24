import { describe, expect, it } from 'vitest';
import type { DayTimes } from '../lib/types';
import { countdownText, prayerItems } from './prayerView';

const times: DayTimes = { fajr: '06:45', sunrise: '08:17', dhuhr: '12:58', asr: '15:20', maghrib: '17:40', isha: '19:05' };
const day = '2026-12-22';
const at = (hhmm: string): Date => new Date(`${day}T${hhmm}:00+03:00`);
const states = (now: Date, done = {}, logged = {}, date = day, t: DayTimes | undefined = times): string[] => prayerItems(date, day, t, done, logged, now).map((p) => p.state);

describe('vakit durumları', () => {
  it('içinde bulunulan vakit, geçmiş ve girmemiş vakitler ayrılır', () => {
    expect(states(at('14:00'))).toEqual(['open', 'current', 'later', 'later', 'later']);
    expect(states(at('05:00'))).toEqual(['later', 'later', 'later', 'later', 'later']);
  });
  it('sabah vakti güneş doğunca biter', () => {
    expect(states(at('07:30'))[0]).toBe('current');
    expect(states(at('08:17'))[0]).toBe('open');
  });
  it('kılınan ve kazaya yazılan vakitler', () => {
    expect(states(at('16:00'), { [`${day}:fajr`]: true }, { [`${day}:dhuhr`]: true }).slice(0, 3)).toEqual(['done', 'missed', 'current']);
  });
  it('memleket seçilmemişken geçmiş gün işaretlenebilir, bugün işaretlenemez', () => {
    expect(new Set(states(at('14:00'), {}, {}, '2026-12-21', undefined))).toEqual(new Set(['open']));
    expect(new Set(prayerItems(day, day, undefined, {}, {}, at('14:00')).map((p) => p.state))).toEqual(new Set(['later']));
  });
  it('kalan süre metni', () => {
    expect(countdownText({ name: 'asr', time: '15:20', at: at('15:20'), minutes: 78 })).toBe('İkindiye 1 sa. 18 dk. kaldı');
  });
});
