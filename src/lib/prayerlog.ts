import { addDays, prayerAt } from './dates';
import type { DayTimes, PrayerName } from './types';

/** Tiklenebilen 5 vakit (Güneş hariç). */
export const FARD: PrayerName[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export type PrayerDone = Record<string, true>;
export const prayerDoneKey = (date: string, name: PrayerName): string => `${date}:${name}`;

/** Vakit girdikten sonra tiklenebilir. */
export const canTickPrayer = (date: string, time: string, now: Date): boolean => prayerAt(date, time) <= now;

/** Haftalık namaz: kılınan / vakti geçmiş 5 vakit (Pazartesi'den `now`'a kadar). */
export function weekPrayerStats(
  weekStartDate: string, now: Date, getTimes: (date: string) => DayTimes | undefined, done: PrayerDone,
): { done: number; total: number } {
  let d = 0;
  let total = 0;
  for (let i = 0; i < 7; i++) {
    const date = addDays(weekStartDate, i);
    const times = getTimes(date);
    if (!times) continue;
    for (const name of FARD) {
      if (!canTickPrayer(date, times[name], now)) continue;
      total++;
      if (done[prayerDoneKey(date, name)]) d++;
    }
  }
  return { done: d, total };
}
