import { addDays, formatRemaining, parseDateStr, prayerAt, toDateStr } from './dates';
import { isRamadan } from './hijri';
import type { Candidate } from './scheduler';
import type { DayTimes, RamadanMode } from './types';

export const SAHUR_WARN_MIN = 45;

/** Ramazan modu açık mı: 'on' her zaman, 'off' hiç, 'auto' Hicrî ay 9 iken. */
export function ramadanActive(mode: RamadanMode, d: Date): boolean {
  return mode === 'on' || (mode === 'auto' && isRamadan(d));
}

export interface RamadanCountdown {
  kind: 'iftar' | 'sahur';
  at: Date;
  minutes: number;
  text: string;
}

const make = (kind: 'iftar' | 'sahur', at: Date, now: Date): RamadanCountdown => {
  const minutes = Math.max(0, (at.getTime() - now.getTime()) / 60_000);
  return { kind, at, minutes, text: `${kind === 'iftar' ? 'İftara' : 'Sahura'} ${formatRemaining(minutes)} kaldı` };
};

/**
 * İmsaktan önce sahura (imsağa), imsak ile akşam arası iftara, iftardan sonra ertesi gün Ramazan sürüyorsa sahura kalan süre.
 * Ramazan'ın son günü iftardan sonra (sahur yok) ve Ramazan dışında null.
 */
export function ramadanCountdown(
  now: Date, getTimes: (date: string) => DayTimes | undefined, active: (d: Date) => boolean,
): RamadanCountdown | null {
  const today = toDateStr(now);
  const t = getTimes(today);
  if (t && active(now)) {
    const imsak = prayerAt(today, t.fajr);
    const iftar = prayerAt(today, t.maghrib);
    if (now < imsak) return make('sahur', imsak, now);
    if (now < iftar) return make('iftar', iftar, now);
  }
  const tomorrow = addDays(today, 1);
  const tt = getTimes(tomorrow);
  if (tt && active(parseDateStr(tomorrow))) return make('sahur', prayerAt(tomorrow, tt.fajr), now);
  return null;
}

export const ramadanKey = (kind: 'sahur' | 'iftar', date: string): string => `ramadan:${kind}:${date}`;

/** Bir günün Ramazan bildirimleri: imsaktan 45 dk önce sahur uyarısı, akşam vaktinde iftar. */
export function ramadanCandidates(date: string, times: DayTimes | undefined, who: string): Candidate[] {
  if (!times) return [];
  return [
    { key: ramadanKey('sahur', date), at: new Date(prayerAt(date, times.fajr).getTime() - SAHUR_WARN_MIN * 60_000), title: 'Seyit', body: `Sahur vakti yaklaşıyor, ${who}.` },
    { key: ramadanKey('iftar', date), at: prayerAt(date, times.maghrib), title: 'Seyit', body: 'İftar vakti! Afiyet olsun.' },
  ];
}
