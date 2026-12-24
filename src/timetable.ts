import { platform } from './platform';
import { addDays, parseDateStr } from './lib/dates';
import { computeOffline, parseAladhanCalendar } from './lib/prayer';
import { findProvince } from './lib/provinces';
import type { DayTimes, Settings } from './lib/types';
import { keepMonths, pruneCalendars, trimFailures } from './lib/calcache';
import { getCalendars, setCalendars } from './state';

export type TimesSource = 'aladhan' | 'offline';
export interface DayResult {
  times: DayTimes;
  source: TimesSource;
}

const BASE = 'https://api.aladhan.com/v1';
const RETRY_MS = 15 * 60_000;
const failedAt = new Map<string, number>();
let memory: Record<string, Record<string, DayTimes>> | null = null;

const monthKey = (s: Settings, y: number, m: number): string =>
  `${s.province}|${s.district.trim()}|${y}-${String(m).padStart(2, '0')}`;

/** Bağlantı + başlık + gövde okuması toplamı için tek zaman aşımı (AbortController + yarış). */
async function fetchCalendar(url: string): Promise<Record<string, DayTimes>> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10_000);
  try {
    const work = (async () => {
      const res = await platform.fetch(url, { method: 'GET', signal: ctl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return parseAladhanCalendar(await res.json());
    })();
    const limit = new Promise<never>((_, rej) => ctl.signal.addEventListener('abort', () => rej(new Error('zaman aşımı'))));
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchMonth(s: Settings, y: number, m: number): Promise<Record<string, DayTimes> | null> {
  const p = findProvince(s.province);
  if (!p) return null;
  const byCoords = `${BASE}/calendar/${y}/${m}?latitude=${p.lat}&longitude=${p.lon}&method=13`;
  const district = s.district.trim();
  const urls = district
    ? [`${BASE}/calendarByAddress/${y}/${m}?address=${encodeURIComponent(`${district}, ${p.name}, Türkiye`)}&method=13`, byCoords]
    : [byCoords];
  for (const url of urls) {
    try {
      return await fetchCalendar(url);
    } catch {
      /* sıradaki adres / çevrimdışı yedek */
    }
  }
  return null;
}

async function ensureMonth(s: Settings, y: number, m: number): Promise<Record<string, DayTimes> | undefined> {
  const key = monthKey(s, y, m);
  if (!memory) {
    // RAM'de yalnız bu konumun bu ayı ve sonraki ayı tutulur.
    memory = pruneCalendars(await getCalendars(), `${s.province}|${s.district.trim()}|`, keepMonths(new Date()), key);
  }
  if (memory[key]) return memory[key];
  const last = failedAt.get(key);
  if (last !== undefined && Date.now() - last < RETRY_MS) return undefined;
  const days = await fetchMonth(s, y, m);
  if (!days) {
    failedAt.set(key, Date.now());
    trimFailures(failedAt, Date.now(), RETRY_MS);
    return undefined;
  }
  // Yalnız bu il/ilçenin içinde bulunulan ve sonraki ayı (ile yeni alınan ay) saklanır.
  const prefix = `${s.province}|${s.district.trim()}|`;
  memory = pruneCalendars({ ...memory, [key]: days }, prefix, keepMonths(new Date()), key);
  await setCalendars(memory);
  return days;
}

/** Verilen günler için vakitler: önce Aladhan (önbellekli), olmazsa adhan ile çevrimdışı hesap. */
export async function loadTimes(s: Settings, dates: string[]): Promise<Map<string, DayResult>> {
  const out = new Map<string, DayResult>();
  const p = findProvince(s.province);
  if (!p) return out;
  for (const date of dates) {
    const d = parseDateStr(date);
    const month = await ensureMonth(s, d.getFullYear(), d.getMonth() + 1);
    const online = month?.[date];
    out.set(date, online ? { times: online, source: 'aladhan' } : { times: await computeOffline(p.lat, p.lon, date), source: 'offline' });
  }
  return out;
}

export const daysFrom = (today: string, n: number): string[] => Array.from({ length: n }, (_, i) => addDays(today, i));
