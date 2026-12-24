import type { DayTimes } from './types';

export type CalendarCache = Record<string, Record<string, DayTimes>>;

export const FAIL_KEEP = 12;

const ym = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/** Bellekte tutulacak aylar: içinde bulunulan ay ve sonraki ay ("YYYY-MM"). */
export function keepMonths(now: Date): string[] {
  return [ym(now), ym(new Date(now.getFullYear(), now.getMonth() + 1, 1))];
}

/** Yalnız bu il/ilçe önekli ve istenen aylardaki girdiler (ile `extraKey`) kalır. Anahtar: "il|ilçe|YYYY-MM". */
export function pruneCalendars(cache: CalendarCache, prefix: string, months: string[], extraKey?: string): CalendarCache {
  const out: CalendarCache = {};
  for (const [k, v] of Object.entries(cache)) {
    if (k === extraKey || (k.startsWith(prefix) && months.includes(k.slice(prefix.length)))) out[k] = v;
  }
  return out;
}

/** Başarısız deneme kayıtları: süresi dolanlar atılır, en yeni `FAIL_KEEP` kalır. */
export function trimFailures(failed: Map<string, number>, now: number, retryMs: number): void {
  for (const [k, t] of failed) if (now - t >= retryMs) failed.delete(k);
  if (failed.size <= FAIL_KEEP) return;
  const oldest = [...failed].sort((a, b) => a[1] - b[1]).slice(0, failed.size - FAIL_KEEP);
  for (const [k] of oldest) failed.delete(k);
}
