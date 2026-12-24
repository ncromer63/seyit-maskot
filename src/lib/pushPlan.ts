import { isValidDateStr, isValidTime } from './dates';
import { daysLeft, deadlineLabel, pendingDeadlines } from './deadline';
import { FARD } from './prayerlog';
import { isDone, tasksForDate } from './recurrence';
import { PRAYER_LABELS, type DayTimes, type Task } from './types';

export type { DayTimes, Task } from './types';

export interface PushPrefs {
  prayerAtTime: boolean;
  prayerBefore30: boolean;
  tasks: boolean;
  deadlines: boolean;
}

export const DEFAULT_PUSH_PREFS: PushPrefs = {
  prayerAtTime: true,
  prayerBefore30: false,
  tasks: true,
  deadlines: true,
};

export interface PushItem {
  key: string;
  title: string;
  body: string;
  tab: 'today' | 'tasks' | 'prayers';
  /** Telefon kapalıyken bildirimin bekletileceği süre (saniye); sonrası anlamsızdır. */
  ttl: number;
  /** Olayın anı (ms) ve geç ulaşırsa gösterilecek metin: "30 dakika kaldı" geç gelince yanlış olur. */
  at?: number;
  late?: string;
  /** Aynı konudaki bekleyen eski bildirimin yerine yenisi geçer (öğle, ikindiden sonra gelmez). */
  topic?: string;
}

export interface PushPlanInput {
  tasks: Task[];
  prefs: PushPrefs;
  times: Record<string, DayTimes>;
  now: Date;
  sent: ReadonlySet<string>;
}

const WINDOW_MS = 10 * 60_000;
const MAX_TITLE = 120;
const PRAYER_TOPIC = 'seyit-namaz';
const TASK_TTL = 3600;
/** Vaktin bildirimi bir sonraki vakte kadar geçerlidir; yatsıdan sonrası için 4 saat. */
const PRAYER_END = { fajr: 'sunrise', dhuhr: 'asr', asr: 'maghrib', maghrib: 'isha', isha: null } as const;

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const atIstanbul = (date: string, hhmm: string): Date => new Date(`${date}T${hhmm}:00+03:00`);
const formatDot = (hhmm: string): string => hhmm.replace(':', '.');
const clipTitle = (s: string): string => {
  const clean = s.replace(/[\r\n]+/g, ' ').trim();
  return clean.length > MAX_TITLE ? `${clean.slice(0, MAX_TITLE - 1)}…` : clean;
};

/** İstanbul takvim günü, "YYYY-MM-DD" (yerel saat diliminden bağımsız). */
export function istanbulToday(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** İstanbul saati (0–23) ve dakikası (0–59). */
export function istanbulTime(now: Date): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Istanbul',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  return {
    hour: Number(parts.find(p => p.type === 'hour')?.value ?? -1),
    minute: Number(parts.find(p => p.type === 'minute')?.value ?? -1),
  };
}

/** Takvim gününü UTC üzerinden kaydırır; yerel saat dilimine dokunmaz. */
export function shiftDate(date: string, delta: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

/** Sunucu yalnız bilinen bildirim servislerine istek atar: abonelik adresi kullanıcıdan gelir (SSRF önlemi). */
export function allowedPushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length > 2048) return false;
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && !u.username && !u.password &&
      /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com)$/.test(u.hostname);
  } catch { return false; }
}

/** Eksik ya da bozuk tercih alanlarını varsayılana döndürür. */
export function normalizePushPrefs(raw: unknown): PushPrefs {
  const o = isObj(raw) ? raw : {};
  return {
    prayerAtTime: typeof o.prayerAtTime === 'boolean' ? o.prayerAtTime : DEFAULT_PUSH_PREFS.prayerAtTime,
    prayerBefore30: typeof o.prayerBefore30 === 'boolean' ? o.prayerBefore30 : DEFAULT_PUSH_PREFS.prayerBefore30,
    tasks: typeof o.tasks === 'boolean' ? o.tasks : DEFAULT_PUSH_PREFS.tasks,
    deadlines: typeof o.deadlines === 'boolean' ? o.deadlines : DEFAULT_PUSH_PREFS.deadlines,
  };
}

function isSafeTask(t: unknown): t is Task {
  if (!isObj(t)) return false;
  if (typeof t.id !== 'string' || !t.id) return false;
  if (typeof t.title !== 'string' || !t.title.trim()) return false;
  if (typeof t.date !== 'string' || !isValidDateStr(t.date)) return false;
  if (!isObj(t.repeat) || typeof t.repeat.kind !== 'string') return false;
  const kind = t.repeat.kind;
  if (!['none', 'daily', 'weekdays', 'weekly', 'monthly'].includes(kind)) return false;
  if (kind === 'weekly' && !Array.isArray(t.repeat.days)) return false;
  if (!isObj(t.done)) return false;
  if (t.time !== undefined && typeof t.time !== 'string') return false;
  if (t.skip !== undefined && !isObj(t.skip)) return false;
  if (t.partial !== undefined && !isObj(t.partial)) return false;
  return true;
}

const inWindow = (nowMs: number, atMs: number): boolean => {
  const diff = nowMs - atMs;
  return diff >= 0 && diff < WINDOW_MS;
};

/**
 * Gönderilecek namaz, vazife ve son teslim bildirimlerini planlar.
 * Sunucu UTC'de çalışır; tüm saatler açık +03:00 (İstanbul) ile hesaplanır.
 */
export function planPush(input: PushPlanInput): PushItem[] {
  const { now, sent } = input;
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) return [];

  const prefs = normalizePushPrefs(input.prefs);
  const times = isObj(input.times) ? input.times : {};
  const safeTasks = Array.isArray(input.tasks) ? input.tasks.filter(isSafeTask) : [];
  const hasSent = (key: string): boolean => typeof sent?.has === 'function' && sent.has(key);

  const nowMs = now.getTime();
  const today = istanbulToday(now);
  const dates = [shiftDate(today, -1), today, shiftDate(today, 1)];
  const out: PushItem[] = [];
  const planned = new Set<string>();
  const push = (item: PushItem): void => {
    if (hasSent(item.key) || planned.has(item.key)) return;
    planned.add(item.key);
    out.push(item);
  };

  if (prefs.prayerAtTime || prefs.prayerBefore30) {
    for (const date of dates) {
      const dayTimes = times[date];
      if (!isObj(dayTimes)) continue;
      for (const name of FARD) {
        const hhmm = dayTimes[name];
        if (typeof hhmm !== 'string' || !isValidTime(hhmm)) continue;
        const atMs = atIstanbul(date, hhmm).getTime();
        const label = PRAYER_LABELS[name];
        const dot = formatDot(hhmm);
        const endName = PRAYER_END[name as keyof typeof PRAYER_END];
        const end = endName ? dayTimes[endName] : null;
        const endMs = typeof end === 'string' && isValidTime(end) ? atIstanbul(date, end).getTime() : atMs + 4 * 3_600_000;
        const ttlUntil = (ms: number): number => Math.max(60, Math.round((ms - nowMs) / 1000));
        const late = `${label} vakti: ${dot}.`;
        if (prefs.prayerBefore30 && inWindow(nowMs, atMs - 30 * 60_000)) {
          push({
            key: `push:prayer:${date}:${name}:30`,
            title: 'Seyit · Namaz',
            body: `${label} vaktine 30 dakika kaldı (${dot}).`,
            tab: 'prayers', ttl: ttlUntil(atMs), at: atMs - 30 * 60_000, late, topic: PRAYER_TOPIC,
          });
        }
        if (prefs.prayerAtTime && inWindow(nowMs, atMs)) {
          push({
            key: `push:prayer:${date}:${name}:0`,
            title: 'Seyit · Namaz',
            body: `${label} vakti girdi (${dot}). Haydi namaza!`,
            tab: 'prayers', ttl: ttlUntil(endMs), at: atMs, late, topic: PRAYER_TOPIC,
          });
        }
      }
    }
  }

  if (prefs.tasks) {
    for (const date of dates) {
      for (const task of tasksForDate(safeTasks, date)) {
        if (!task.time || !isValidTime(task.time)) continue;
        if (isDone(task, date) || task.partial?.[date]) continue;
        if (!Array.isArray(task.remind)) continue;
        const baseMs = atIstanbul(date, task.time).getTime();
        const dot = formatDot(task.time);
        const title = clipTitle(task.title);
        for (const offset of task.remind as unknown[]) {
          if (typeof offset !== 'number' || !Number.isInteger(offset) || offset < 0 || offset > 1440) continue;
          if (!inWindow(nowMs, baseMs - offset * 60_000)) continue;
          push({
            key: `push:task:${task.id}:${date}:${task.time}:${offset}`,
            title: 'Seyit · Vazife',
            body: offset === 0 ? `${title} (${dot})` : `${title}, ${offset} dakika sonra (${dot})`,
            tab: 'tasks',
          // Vaktinde ayrı hatırlatma varsa ön hatırlatma ona yerini bırakır; ikisi birden yığılmaz.
          ttl: offset > 0 && (task.remind ?? []).includes(0) ? Math.max(60, Math.round((baseMs - nowMs) / 1000)) : TASK_TTL, at: baseMs - offset * 60_000, late: `${title} (${dot})`,
          });
        }
      }
    }
  }

  if (prefs.deadlines) {
    const { hour } = istanbulTime(now);
    if (hour >= 9 && hour <= 21) {
      for (const task of pendingDeadlines(safeTasks)) {
        const days = daysLeft(task.date, today);
        if (![7, 3, 1, 0].includes(days)) continue;
        push({
          key: `deadline:${task.id}:${task.date}:${days}`,
          title: 'Seyit · Son teslim',
          body: `${clipTitle(task.title)}: ${deadlineLabel(days)}.`,
          tab: 'tasks', ttl: 86400,
        });
      }
    }
  }

  return out;
}
