import { addDays, parseDateStr } from './dates';

export type WordKind = 'ayet' | 'hadis';

export interface WordSlot {
  slot: number;
  at: Date;
  kind: WordKind;
}

export const WORD_REPEAT_DAYS = 60;
export const wordKey = (date: string, slot: number): string => `word:${date}:${slot}`;

/** Küçük, tohumlu rastgele sayı üreteci (mulberry32). */
export function seededRandom(seed: string): () => number {
  let h = 1779033703;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 3432918353) << 13 | (h >>> 19);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Günde 3 söz, sabit saatlerde: 10:00 âyet, 15:00 hadis, 20:30 âyet (her gün en az bir âyet ve bir hadis). */
const WORD_PLAN: Array<{ minutes: number; kind: WordKind }> = [
  { minutes: 10 * 60, kind: 'ayet' },
  { minutes: 15 * 60, kind: 'hadis' },
  { minutes: 20 * 60 + 30, kind: 'ayet' },
];

export function wordSlots(date: string): WordSlot[] {
  return WORD_PLAN.map((p, slot) => {
    const at = parseDateStr(date);
    at.setHours(Math.floor(p.minutes / 60), p.minutes % 60, 0, 0);
    return { slot, at, kind: p.kind };
  });
}

const dayDiff = (a: string, b: string): number => Math.round((parseDateStr(b).getTime() - parseDateStr(a).getTime()) / 86400000);

/** Son 60 günde gösterilmemiş bir öğe seçer; hepsi kullanıldıysa en eskiyi. */
export function pickWord<T extends { id: string }>(
  items: T[], history: Record<string, string>, today: string, seed: string, repeatDays = WORD_REPEAT_DAYS,
): T | undefined {
  if (items.length === 0) return undefined;
  const fresh = items.filter((it) => !(it.id in history) || dayDiff(history[it.id], today) >= repeatDays);
  const pool = fresh.length > 0 ? fresh : [[...items].sort((a, b) => history[a.id].localeCompare(history[b.id]))[0]];
  return pool[Math.floor(seededRandom(`pick:${seed}`)() * pool.length)];
}

export function pruneHistory(history: Record<string, string>, today: string, keepDays = WORD_REPEAT_DAYS): Record<string, string> {
  const cutoff = addDays(today, -keepDays);
  return Object.fromEntries(Object.entries(history).filter(([, d]) => d > cutoff));
}

export interface WordSource {
  text: string;
  source: string;
  ref?: string;
  attribution?: string;
  grade?: string;
}

/** Ayet/hadis kaydından başlık ve kaynak satırı (metin olduğu gibi, değiştirilmeden). */
export function formatWord(kind: WordKind, w: WordSource): { title: string; text: string; source: string } {
  return {
    title: kind === 'ayet' ? 'Günün ayeti' : 'Günün hadisi',
    text: w.text,
    source: kind === 'ayet' ? `${w.ref} — ${w.source}` : `HadeethEnc — ${w.attribution ?? ''} — ${w.grade ?? ''}`,
  };
}
