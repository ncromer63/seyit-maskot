const pad = (n: number): string => String(n).padStart(2, '0');

/** Yerel tarihi "YYYY-MM-DD" yapar. */
export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "YYYY-MM-DD" -> yerel gece yarısı. */
export function parseDateStr(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s: string, n: number): string {
  const d = parseDateStr(s);
  d.setDate(d.getDate() + n);
  return toDateStr(d);
}

/** 0 = Pazar ... 6 = Cumartesi */
export function dayOfWeek(s: string): number {
  return parseDateStr(s).getDay();
}

/** Tarih + "HH:MM" -> yerel Date. */
export function atTime(date: string, time: string): Date {
  const [h, m] = time.split(':').map(Number);
  const d = parseDateStr(date);
  d.setHours(h, m, 0, 0);
  return d;
}

/** Namaz vakitleri Türkiye saatindedir (UTC+3 sabit): "YYYY-MM-DD" + "HH:MM" -> mutlak an, cihaz saat diliminden bağımsız. */
export function prayerAt(date: string, time: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  return new Date(Date.UTC(y, m - 1, d, h - 3, min));
}

export function isValidDateStr(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && toDateStr(parseDateStr(s)) === s;
}

export function isValidTime(s: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

/** 42 -> "42 dk", 65 -> "1 sa 5 dk", 120 -> "2 sa". */
export function formatRemaining(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} dk`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r === 0 ? `${h} sa` : `${h} sa ${r} dk`;
}

const DAY_NAMES = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
export const dayName = (dow: number): string => DAY_NAMES[dow] ?? '';

/** Vazifenin bitiş günü ve kapalı dönemleri geçerli mi? (eşitleme ve yedek ortak kullanır) */
export function validPeriods(until: unknown, off: unknown): boolean {
  const day = (v: unknown): boolean => typeof v === 'string' && isValidDateStr(v);
  return (until === undefined || day(until)) &&
    (off === undefined || (Array.isArray(off) && off.length <= 1000 && off.every((p) => !!p && typeof p === 'object' && day(p.from) && (p.to === undefined || day(p.to)))));
}
