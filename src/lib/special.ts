import { addDays } from './dates';

export type SpecialKind = 'dogum' | 'yildonumu' | 'diger';
export const SPECIAL_KINDS: Array<{ id: SpecialKind; label: string }> = [
  { id: 'dogum', label: 'Doğum günü' }, { id: 'yildonumu', label: 'Yıldönümü' }, { id: 'diger', label: 'Diğer' },
];
export const SPECIAL_MAX = 50;
export const SPECIAL_NAME_MAX = 40;

export interface SpecialDay {
  id: string;
  name: string;
  month: number;
  day: number;
  kind: SpecialKind;
}

export const MONTH_NAMES = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

const isLeap = (y: number): boolean => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const daysIn = (month: number, leap: boolean): number => [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];

/** Ay/gün geçerli mi (29 Şubat kayıt için geçerli). */
export const validMonthDay = (month: unknown, day: unknown): boolean =>
  Number.isInteger(month) && Number.isInteger(day) && (month as number) >= 1 && (month as number) <= 12 && (day as number) >= 1 && (day as number) <= daysIn(month as number, true);

export const validSpecialDay = (x: unknown): x is SpecialDay => {
  const s = x as Partial<SpecialDay> | null;
  return typeof s === 'object' && s !== null && typeof s.id === 'string' && s.id.length > 0 && typeof s.name === 'string' &&
    SPECIAL_KINDS.some((k) => k.id === s.kind) && validMonthDay(s.month, s.day);
};

/** "YYYY-MM-DD" günü bu özel günün günü mü? 29 Şubat artık olmayan yıllarda 28 Şubat'ta kutlanır. */
export function fallsOn(s: SpecialDay, date: string): boolean {
  const [y, m, d] = date.split('-').map(Number);
  const day = s.month === 2 && s.day === 29 && !isLeap(y) ? 28 : s.day;
  return m === s.month && d === day;
}

export interface DueSpecials {
  today: SpecialDay[];
  tomorrow: SpecialDay[];
}

export function dueSpecials(days: SpecialDay[], today: string): DueSpecials {
  const tomorrow = addDays(today, 1);
  return { today: days.filter((s) => fallsOn(s, today)), tomorrow: days.filter((s) => fallsOn(s, tomorrow)) };
}

/** Büyük ünlü uyumu: son ünlüye göre 4'lü (ı/i/u/ü) ek ünlüsü. */
const HARMONY: Record<string, string> = { a: 'ı', ı: 'ı', o: 'u', u: 'u', e: 'i', i: 'i', ö: 'ü', ü: 'ü' };

/** Özel ad + tamlayan eki: "Ahmet'in", "Ayşe'nin", "Fatma'nın", "Ömer'in". Ünlü bulunamazsa "'in". */
export function genitive(name: string): string {
  const n = name.trim();
  const lower = [...n.toLocaleLowerCase('tr')];
  const last = [...lower].reverse().find((c) => c in HARMONY);
  if (!last) return `${n}'in`;
  const v = HARMONY[last];
  return `${n}'${lower[lower.length - 1] in HARMONY ? `n${v}n` : `${v}n`}`;
}

/** Sabah balonu ve bildirim metni. */
export function specialText(s: SpecialDay, when: 'today' | 'tomorrow'): string {
  const lead = when === 'today' ? 'Bugün' : 'Yarın';
  if (s.kind === 'dogum') return when === 'today' ? `${lead} ${genitive(s.name)} doğum günü! Bir tebrik iyi gider.` : `${lead} ${genitive(s.name)} doğum günü. Unutmayın!`;
  if (s.kind === 'yildonumu') return `${lead} ${s.name} yıl dönümü.`;
  return `${lead} ${s.name}.`;
}

export const specialKey = (date: string): string => `special:${date}`;
