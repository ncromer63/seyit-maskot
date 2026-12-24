import { addDays, isValidDateStr } from './dates';

/**
 * Defter: alışkanlık, okuma, zikir ve notlar tek düz kayıtta durur; her anahtar ayrı damgalanıp eşitlenir.
 * h:<id> alışkanlık, hd:<id>:<gün> yapıldı, b:<id> kitap, bp:<id>:<gün> o gün okunan sayfa,
 * z:<zikir>:<gün> çekilen adet, n:<id> not, c:<id> kelime kartı, m:<id> harcama, mb:limit aylık bütçe,
 * a:<id> devamsızlık, ft:<cihaz>:<vazife>:<gün> vazifeye harcanan odak dakikası.
 */
export type Defter = Record<string, unknown>;
export interface Habit { id: string; name: string; since: string }
export interface Book { id: string; title: string; total: number; page: number }
export interface Note { id: string; text: string; at: number }

export const HABIT_MAX = 12, BOOK_MAX = 20, NOTE_MAX = 200;
export const NAME_MAX = 60, NOTE_TEXT_MAX = 2000, PAGE_MAX = 20000, ZIKIR_MAX = 100000;
export const ZIKIRS = [
  { id: 'subhanallah', label: 'Sübhânallah' }, { id: 'elhamdulillah', label: 'Elhamdülillah' }, { id: 'allahuekber', label: 'Allâhu ekber' },
  { id: 'salavat', label: 'Salavat' }, { id: 'istigfar', label: 'İstiğfar' }, { id: 'diger', label: 'Diğer' },
] as const;
export const CARD_MAX = 2000, CARD_TEXT_MAX = 200, MONEY_MAX = 100_000_000, COURSE_MAX = 20;
export const SPEND_CATS = ['Yemek', 'Market', 'Ulaşım', 'Barınma', 'Eğitim', 'Eğlence', 'Diğer'] as const;
export type SpendCat = typeof SPEND_CATS[number];
export type ZikirId = typeof ZIKIRS[number]['id'];

const ID = '[A-Za-z0-9-]{1,40}', DAY = '(\\d{4}-\\d{2}-\\d{2})';
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const str = (x: unknown, max: number): boolean => typeof x === 'string' && x.trim().length > 0 && x.length <= max;
const int = (x: unknown, lo: number, hi: number): boolean => Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi;
const day = (d: string | undefined): boolean => !!d && isValidDateStr(d);

const RULES: Array<[RegExp, (v: unknown, date?: string) => boolean]> = [
  [new RegExp(`^h:${ID}$`), (v) => isObj(v) && str(v.name, NAME_MAX) && typeof v.since === 'string' && isValidDateStr(v.since)],
  [new RegExp(`^hd:${ID}:${DAY}$`), (v, d) => day(d) && v === true],
  [new RegExp(`^b:${ID}$`), (v) => isObj(v) && str(v.title, 120) && int(v.total, 1, PAGE_MAX) && int(v.page, 0, v.total as number)],
  [new RegExp(`^bp:${ID}:${DAY}$`), (v, d) => day(d) && int(v, 0, PAGE_MAX)],
  [new RegExp(`^z:(?:${ZIKIRS.map((z) => z.id).join('|')}):${DAY}$`), (v, d) => day(d) && int(v, 0, ZIKIR_MAX)],
  [new RegExp(`^c:${ID}$`), (v) => isObj(v) && str(v.q, CARD_TEXT_MAX) && str(v.a, CARD_TEXT_MAX) && int(v.box, 0, 5) && typeof v.due === 'string' && isValidDateStr(v.due)],
  [new RegExp(`^m:${ID}$`), (v) => isObj(v) && typeof v.d === 'string' && isValidDateStr(v.d) && int(v.amt, 1, MONEY_MAX) && SPEND_CATS.includes(v.cat as SpendCat) && (v.note === undefined || str(v.note, 80))],
  [/^mb:limit$/, (v) => int(v, 1, MONEY_MAX)],
  [new RegExp(`^a:${ID}$`), (v) => isObj(v) && str(v.name, NAME_MAX) && int(v.limit, 1, 500) && int(v.used, 0, 500)],
  [new RegExp(`^ft:[a-z0-9]{8}:.{1,160}:${DAY}$`), (v, d) => day(d) && int(v, 1, 1440)],
  [new RegExp(`^n:${ID}$`), (v) => isObj(v) && str(v.text, NOTE_TEXT_MAX) && int(v.at, 0, Number.MAX_SAFE_INTEGER)],
];
export function validDefterEntry(key: string, v: unknown): boolean {
  for (const [re, ok] of RULES) { const m = re.exec(key); if (m) return ok(v, m[1]); }
  return false;
}
export const validDefter = (x: unknown): x is Defter => isObj(x) && Object.entries(x).every(([k, v]) => validDefterEntry(k, v));

/** Yama: undefined değer kaydı siler. Geçersiz kayıt yazılmaz. */
export type DefterPatch = Record<string, unknown>;
export function patchDefter(d: Defter, patch: DefterPatch): Defter {
  const out = { ...d };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete out[k];
    else if (validDefterEntry(k, v)) out[k] = v;
  }
  return out;
}

const list = <T>(d: Defter, prefix: string): Array<T & { id: string }> =>
  Object.entries(d).filter(([k]) => k.startsWith(prefix)).map(([k, v]) => ({ ...(v as T), id: k.slice(prefix.length) }));
export const habits = (d: Defter): Habit[] => list<Omit<Habit, 'id'>>(d, 'h:').sort((a, b) => a.since.localeCompare(b.since) || a.name.localeCompare(b.name, 'tr'));
export const books = (d: Defter): Book[] => list<Omit<Book, 'id'>>(d, 'b:').sort((a, b) => Number(a.page >= a.total) - Number(b.page >= b.total) || a.title.localeCompare(b.title, 'tr'));
export const notes = (d: Defter): Note[] => list<Omit<Note, 'id'>>(d, 'n:').sort((a, b) => b.at - a.at);

export type DefterKind = 'h' | 'b' | 'n' | 'c' | 'm' | 'a';
/** Bir kaydı ve ona bağlı günlük kayıtları silen yama. */
export function removal(d: Defter, kind: DefterKind, id: string): DefterPatch {
  const own = [`${kind}:${id}`], days = kind === 'h' ? `hd:${id}:` : kind === 'b' ? `bp:${id}:` : null;
  return Object.fromEntries([...own, ...Object.keys(d).filter((k) => days && k.startsWith(days))].map((k) => [k, undefined]));
}

export const habitDone = (d: Defter, id: string, date: string): boolean => d[`hd:${id}:${date}`] === true;
/** Zincir: bugün henüz yapılmadıysa dünden geriye sayılır, böylece gün bitmeden kopmuş görünmez. */
export function streak(d: Defter, id: string, today: string): number {
  let date = habitDone(d, id, today) ? today : addDays(today, -1), n = 0;
  while (habitDone(d, id, date)) { n++; date = addDays(date, -1); }
  return n;
}

/** Sayfayı ilerletir; o gün okunan sayfayı da işler (geri alınca eksilir, sıfırın altına inmez). */
export function readTo(d: Defter, b: Book, page: number, today: string): DefterPatch {
  const next = Math.max(0, Math.min(b.total, Math.round(page))), key = `bp:${b.id}:${today}`;
  const pages = Math.max(0, Number(d[key] ?? 0) + next - b.page);
  return { [`b:${b.id}`]: { title: b.title, total: b.total, page: next }, [key]: pages || undefined };
}
/** Son 7 günün günlük ortalamasıyla kalan gün; hiç okunmadıysa null. */
export function daysToFinish(d: Defter, b: Book, today: string): number | null {
  let read = 0;
  for (let i = 0; i < 7; i++) read += Number(d[`bp:${b.id}:${addDays(today, -i)}`] ?? 0);
  return read > 0 && b.page < b.total ? Math.ceil((b.total - b.page) / (read / 7)) : null;
}
export const zikirCount = (d: Defter, id: ZikirId, date: string): number => Number(d[`z:${id}:${date}`] ?? 0);
export const zikirTotal = (d: Defter, date: string): number => ZIKIRS.reduce((n, z) => n + zikirCount(d, z.id, date), 0);

/* ---------- Kelime kartları: bilinen kart gittikçe seyrek, bilinmeyen ertesi gün sorulur (Leitner) ---------- */
export interface Card { id: string; q: string; a: string; box: number; due: string }
const BOX_DAYS = [1, 2, 4, 8, 16, 35] as const;
export const cards = (d: Defter): Card[] => list<Omit<Card, 'id'>>(d, 'c:').sort((a, b) => a.due.localeCompare(b.due) || a.q.localeCompare(b.q, 'tr'));
export const dueCards = (d: Defter, today: string): Card[] => cards(d).filter((c) => c.due <= today);
export function answerCard(c: Card, known: boolean, today: string): DefterPatch {
  const box = known ? Math.min(BOX_DAYS.length - 1, c.box + 1) : 0;
  return { [`c:${c.id}`]: { q: c.q, a: c.a, box, due: addDays(today, BOX_DAYS[box]) } };
}
/** Her satır bir kart: "apple = elma" (=, sekme ya da " - " ayırır). */
export function parseCards(text: string): Array<{ q: string; a: string }> {
  return text.split(/\r?\n/).flatMap((line) => {
    const m = /^\s*(\S.*?)\s*(?:=|\t|\s[-–]\s)\s*(.+?)\s*$/.exec(line);
    return m && m[1].length <= CARD_TEXT_MAX && m[2].length <= CARD_TEXT_MAX ? [{ q: m[1], a: m[2] }] : [];
  });
}

/* ---------- Harcama: tutarlar kuruş ---------- */
export interface Spend { id: string; d: string; amt: number; cat: SpendCat; note?: string }
export const spends = (d: Defter, month: string): Spend[] =>
  list<Omit<Spend, 'id'>>(d, 'm:').filter((m) => m.d.startsWith(month)).sort((a, b) => b.d.localeCompare(a.d) || b.id.localeCompare(a.id));
export const budget = (d: Defter): number => Number(d['mb:limit'] ?? 0);
export const formatMoney = (kurus: number): string => `${(kurus / 100).toLocaleString('tr-TR', { minimumFractionDigits: kurus % 100 ? 2 : 0, maximumFractionDigits: 2 })} ₺`;
/** "45", "45,50", "1.250,75" -> kuruş; anlaşılmazsa null. */
export function parseMoney(s: string): number | null {
  const t = s.replace(/[₺\s]|tl/gi, '');
  if (!/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$|^\d+\.\d{1,2}$/.test(t)) return null;
  const n = Math.round(Number(/^\d+\.\d{1,2}$/.test(t) ? t : t.replace(/\./g, '').replace(',', '.')) * 100);
  return n > 0 && n <= MONEY_MAX ? n : null;
}

/* ---------- Devamsızlık ---------- */
export interface Course { id: string; name: string; limit: number; used: number }
export const courses = (d: Defter): Course[] => list<Omit<Course, 'id'>>(d, 'a:').sort((a, b) => a.name.localeCompare(b.name, 'tr'));

/* ---------- Vazifeye harcanan odak ---------- */
export function focusByTask(d: Defter, from = '', to = '9999'): Map<string, number> {
  const out = new Map<string, number>();
  for (const [k, v] of Object.entries(d)) {
    if (!k.startsWith('ft:')) continue;
    const date = k.slice(-10), id = k.slice(12, -11);
    if (date >= from && date <= to) out.set(id, (out.get(id) ?? 0) + Number(v));
  }
  return out;
}
