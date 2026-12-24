import { isValidTime, toDateStr } from './dates';
import { FARD, prayerDoneKey, type PrayerDone } from './prayerlog';
import type { Task, SentMap } from './types';

export const EVENING_CHOICES = {
  university: ['Yapılmadı', 'Kısmen', 'Tamamlandı'], cyber: ['Yapılmadı', 'Kısmen', 'Tamamlandı'],
  ai: ['Yapılmadı', 'Kısmen', 'Tamamlandı'], english: ['Yapılmadı', 'Kısmen', 'Tamamlandı'],
  projects: ['Yok', '<30 dk.', '30–60 dk.', '1–2 sa.', '2+ sa.'],
  sport: ['Yok', 'Hafif', 'Yürüyüş', 'Ağırlık', 'İkisi'], book: ['Yok', '1–10 sayfa', '11–20 sayfa', '20+ sayfa'],
  reels: ['<1 sa.', '1–2 sa.', '2–3 sa.', '3+ sa.'], rested: ['Dinlenmedim', 'Kısmen', 'Dinlendim'], energy: ['Düşük', 'Orta', 'Yüksek'],
} as const;
export type Evening = Partial<Record<keyof typeof EVENING_CHOICES, number>> & {
  prayers?: number; water?: number; bedtime?: string; wakeTime?: string; note?: string;
};
export type EveningLog = Record<string, Evening>;
export function validEvening(x: unknown): x is Evening {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return false;
  return Object.entries(x).every(([k, v]) => {
    if (k === 'note') return typeof v === 'string' && v.length <= 2000;
    if (k === 'bedtime' || k === 'wakeTime') return typeof v === 'string' && isValidTime(v);
    const hi = k === 'prayers' ? 5 : k === 'water' ? 1000 : Object.hasOwn(EVENING_CHOICES, k) ? EVENING_CHOICES[k as keyof typeof EVENING_CHOICES].length - 1 : -1;
    return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= hi;
  });
}
export function eveningDefaults(date: string, prayers: PrayerDone, water: Record<string, number>): Evening {
  return { prayers: FARD.filter(n => prayers[prayerDoneKey(date, n)]).length, water: water[date] ?? 0 };
}
export function eveningReminder(now: Date, isha: Date | undefined, saved: EveningLog, sent: SentMap): string | null {
  const date = toDateStr(now), key = `evening:${date}`;
  return now.getHours() * 60 + now.getMinutes() >= 1350 && !!isha && now >= isha && !saved[date] && !(key in sent) ? key : null;
}
/** Üç durum aynı gün damgasını paylaşır; tamamlama kısmi kaydı kaldırır. */
export function setCompletion(task: Task, date: string, status: 'none' | 'partial' | 'done', on = date): Task {
  const done = { ...task.done }, partial = { ...task.partial };
  delete done[date]; delete partial[date];
  if (status === 'done') done[date] = on;
  if (status === 'partial') partial[date] = on;
  return { ...task, done, partial };
}

/** Yalnız değişen alanlar kaydedilir; dışarıdan gelen diğer alanlar korunur. */
export function draftPatch<T extends object>(base: T, draft: T): Partial<T> {
  return Object.fromEntries([...new Set([...Object.keys(base), ...Object.keys(draft)])]
    .filter(k => JSON.stringify(draft[k as keyof T]) !== JSON.stringify(base[k as keyof T]))
    .map(k => [k, draft[k as keyof T]])) as Partial<T>;
}
