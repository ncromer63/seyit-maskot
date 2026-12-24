import { prayerAt, toDateStr } from './dates';
import type { HolyDay } from './holy';
import type { DayTimes } from './types';

export type DayPart = 'sabah' | 'gun' | 'aksam' | 'gece';

/** Akşam ezanı okundu mu? Vakitler bilinmiyorsa 17:00 kabul edilir. */
const afterMaghrib = (d: Date, times?: DayTimes): boolean => times ? d >= prayerAt(toDateStr(d), times.maghrib) : d.getHours() >= 17;

/** Günün bölümü: sabah 05-08, akşam o günün akşam ezanından 22:00'ye (yatsı daha geçse yatsıya) kadar. */
export function dayPart(d: Date, times?: DayTimes): DayPart {
  const h = d.getHours();
  if (h < 5) return 'gece';
  if (h < 9) return 'sabah';
  if (!afterMaghrib(d, times)) return 'gun';
  return h < 22 || (times && d < prayerAt(toDateStr(d), times.isha)) ? 'aksam' : 'gece';
}

/** Vakte göre eski usul selam. */
export function greeting(d: Date, who = 'efendim', times?: DayTimes): string {
  const part = dayPart(d, times);
  if (part === 'sabah') return 'Sabah-ı şerifleriniz hayrolsun!';
  if (part === 'aksam') return 'Akşam-ı şerifleriniz hayrolsun!';
  return part === 'gun' ? `Hayırlı günler, ${who}.` : `Hayırlı geceler, ${who}.`;
}

const PART_WORD: Record<DayPart, string> = { sabah: 'sabahlar', gun: 'günler', aksam: 'akşamlar', gece: 'geceler' };
/** Günlük özetin ilk sözü: "sabahlar" yalnız sabah saatlerinde söylenir. */
export const summaryGreeting = (part: DayPart, who?: string): string => `Hayırlı ${PART_WORD[part]}${who ? `, ${who}` : ''}!`;

/** Kandil mesajı o günün akşam ezanından sonra söylenir; cuma ve bayram gün boyu. */
export const holyHourOk = (h: HolyDay, now: Date, times?: DayTimes): boolean => h.kind !== 'kandil' || afterMaghrib(now, times);
