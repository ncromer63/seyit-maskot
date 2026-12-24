import { platform, emit } from './platform';
import type { StorageAdapter } from './platform/types';
import { installSync, writeLocal, writeLocalBatch } from './sync/client';
import type { Areas, AreasPatch } from './lib/areas';
import type { EveningLog } from './lib/evening';
import { normalizeKaza, type FlagMap, type Kaza } from './lib/kaza';
import { normalizeFocus, type FocusLog, type FocusState } from './lib/focus';
import type { PrayerDone } from './lib/prayerlog';
import type { Defter, DefterPatch } from './lib/defter';
import type { SpecialDay } from './lib/special';
import type { WordKind } from './lib/words';
import { DEFAULT_SETTINGS, type DayTimes, type SentMap, type Settings, type Task } from './lib/types';

/** Mascot ve panel penceresi aynı Rust tarafı store'u paylaşır; değişince bu olay yayılır. */
export const STATE_EVENT = 'state-changed';

export interface WindowPos {
  x: number;
  y: number;
}

/** Son gösterilen ayet/hadis (panelde "Günün sözü" kartı). */
export interface LastWord {
  kind: WordKind;
  title: string;
  text: string;
  source: string;
  date: string;
}

export type CalendarCache = Record<string, Record<string, DayTimes>>;

let storePromise: Promise<StorageAdapter> | null = null;
const getStore = (): Promise<StorageAdapter> => (storePromise ??= platform.store().then(async s => {
  await installSync(s, platform);
  return s;
}));

async function read<T>(key: string, fallback: T): Promise<T> {
  const v = await (await getStore()).get<T>(key);
  return v ?? fallback;
}

async function write(key: string, value: unknown): Promise<void> {
  const s = await getStore();
  if (await writeLocal(s, key, value)) await emit('sync-local');
}

export const getTasks = async (): Promise<Task[]> => (await read<Task[]>('tasks', [])).filter(t => !t.deleted).map(t => ({ ...t, updatedAt: t.updatedAt ?? 0 }));
export const getSettings = async (): Promise<Settings> => ({ ...DEFAULT_SETTINGS, ...(await read<Partial<Settings>>('settings', {})) });
export const getSent = (): Promise<SentMap> => read<SentMap>('sent', {});
export const getPos = (): Promise<WindowPos | null> => read<WindowPos | null>('pos', null);
export const getCalendars = (): Promise<CalendarCache> => read<CalendarCache>('calendars', {});
export const getWeekScores = (): Promise<Record<string, number>> => read<Record<string, number>>('weekScores', {});
export const getInitialized = (): Promise<boolean> => read<boolean>('initialized', false);

export const getPrayerDone = (): Promise<PrayerDone> => read<PrayerDone>('prayerDone', {});
export const getLastWord = (): Promise<LastWord | null> => read<LastWord | null>('lastWord', null);
export const getWordHistory = (): Promise<Record<string, string>> => read<Record<string, string>>('wordHistory', {});
export const getMottoHistory = (): Promise<Record<string, string>> => read<Record<string, string>>('mottoHistory', {});
export const setMottoHistory = (h: Record<string, string>): Promise<void> => write('mottoHistory', h);
export const setLastWord = (w: LastWord | null): Promise<void> => write('lastWord', w);
export const setWordHistory = (h: Record<string, string>): Promise<void> => write('wordHistory', h);
export async function setPrayerDone(d: PrayerDone): Promise<void> {
  await write('prayerDone', d);
  await emit(STATE_EVENT);
}

export async function setPrayerRecords(records: { prayerDone: PrayerDone; kaza: Kaza; kazaLogged: FlagMap }): Promise<void> {
  if (await writeLocalBatch(await getStore(), records)) await emit('sync-local');
  await emit(STATE_EVENT);
}

/** Panelden maskota tepki olayı: "prayer" (namaz tiki) ya da "task" (görev tiki). */
export const REACT_EVENT = 'mascot-react';

export const setPos = (p: WindowPos): Promise<void> => write('pos', p);
export const setSent = (s: SentMap): Promise<void> => write('sent', s);
export const setCalendars = (c: CalendarCache): Promise<void> => write('calendars', c);
export const setWeekScores = (s: Record<string, number>): Promise<void> => write('weekScores', s);
export const setInitialized = (): Promise<void> => write('initialized', true);

export async function setTasks(tasks: Task[]): Promise<void> {
  await write('tasks', tasks);
  await emit(STATE_EVENT);
}

/** Ekrandan gelen değişiklik: kilit altında, en son kaydın yalnız değişen alanlarına işlenir. */
export async function editTasks(next: Task[], base: Task[]): Promise<void> {
  if (await writeLocalBatch(await getStore(), { taskEdit: { base, next } })) await emit('sync-local');
  await emit(STATE_EVENT);
}

export async function setSettings(settings: Settings): Promise<void> {
  await write('settings', settings);
  await emit(STATE_EVENT);
}

/** Son otomatik yedeğin günü; yedeğe girmez, geri yükleme bunu değiştirmez. */
export const getAutoBackupDay = (): Promise<string> => read<string>('autoBackupDay', '');
export const setAutoBackupDay = (d: string): Promise<void> => write('autoBackupDay', d);

export const getProgramSeeded = (): Promise<boolean> => read<boolean>('programSeeded', false);
export const setProgramSeeded = (): Promise<void> => write('programSeeded', true);

export const getAreas = (): Promise<Areas> => read<Areas>('areas', {});
export async function setAreas(a: Areas): Promise<void> {
  await write('areas', a);
  await emit(STATE_EVENT);
}
/** Yalnız değişen alan ve bölüm kayıtlarını yazar. */
export async function editAreas(patch: AreasPatch): Promise<void> {
  if (await writeLocalBatch(await getStore(), { areasEdit: patch })) await emit('sync-local');
  await emit(STATE_EVENT);
}

export const getWater = (): Promise<Record<string, number>> => read<Record<string, number>>('water', {});
export async function setWater(w: Record<string, number>): Promise<void> {
  await write('water', w);
  await emit(STATE_EVENT);
}

/** Defter (alışkanlık, okuma, zikir, not): yalnız değişen kayıtlar kilit altında yazılır. */
export const getDefter = (): Promise<Defter> => read<Defter>('defter', {});
export async function editDefter(patch: DefterPatch): Promise<void> {
  if (await writeLocalBatch(await getStore(), { defterEdit: patch })) await emit('sync-local');
  await emit(STATE_EVENT);
}
export async function setDefter(d: Defter): Promise<void> {
  await write('defter', d);
  await emit(STATE_EVENT);
}

/** Üzerinde odaklanılan vazife (yalnız bu cihazda). Dakikalar deftere vazife ve gün olarak yazılır. */
export interface FocusTask { id: string; title: string }
export const getFocusTask = (): Promise<FocusTask | null> => read<FocusTask | null>('focusTask', null);
export const setFocusTask = (t: FocusTask | null): Promise<void> => write('focusTask', t);
/** Odak dakikasını seçili vazifeye işler; oturum bittiyse seçimi kaldırır. */
export async function logFocusTask(minutes: number, date: string, ended: boolean): Promise<void> {
  const t = await getFocusTask();
  if (!t) return;
  if (minutes >= 1) {
    // Her cihaz kendi sayacını yazar; eşlemede dakikalar birbirini ezmez, okurken toplanır.
    let device = await read<string>('deviceId', '');
    if (!/^[a-z0-9]{8}$/.test(device)) await write('deviceId', device = crypto.randomUUID().slice(0, 8));
    const key = `ft:${device}:${t.id}:${date}`;
    await editDefter({ [key]: Math.min(1440, Number((await getDefter())[key] ?? 0) + Math.floor(minutes)) });
  }
  if (ended) await setFocusTask(null);
}

export const getEvening = (): Promise<EveningLog> => read<EveningLog>('evening', {});
export async function setEvening(e: EveningLog): Promise<void> {
  await write('evening', e);
  await emit(STATE_EVENT);
}

/** Kaza namazı sayaçları; sorulan günler; "kılamadım" denip kazaya yazılan gün:vakit kayıtları. */
export const getKaza = async (): Promise<Kaza> => normalizeKaza(await read<Partial<Kaza>>('kaza', {}));
export async function setKaza(k: Kaza): Promise<void> {
  await write('kaza', normalizeKaza(k));
  await emit(STATE_EVENT);
}
export const getKazaAsked = (): Promise<FlagMap> => read<FlagMap>('kazaAsked', {});
export const setKazaAsked = (m: FlagMap): Promise<void> => write('kazaAsked', m);
export const getKazaLogged = (): Promise<FlagMap> => read<FlagMap>('kazaLogged', {});
export async function setKazaLogged(m: FlagMap): Promise<void> {
  await write('kazaLogged', m);
  await emit(STATE_EVENT);
}

export const getSpecialDays = (): Promise<SpecialDay[]> => read<SpecialDay[]>('specialDays', []);
export async function setSpecialDays(d: SpecialDay[]): Promise<void> {
  await write('specialDays', d);
  await emit(STATE_EVENT);
}

/** Odak oturumu: tek sahibi maskottur; panel komutu FOCUS_CMD_EVENT ile yollar, maskot durumu yazıp FOCUS_EVENT yayar. */
export const FOCUS_CMD_EVENT = 'focus-cmd';
export const FOCUS_EVENT = 'focus-changed';
export type FocusCmd = 'start' | 'pause' | 'resume' | 'stop';
export const getFocusSession = async (): Promise<FocusState | null> => normalizeFocus(await read<unknown>('focusSession', null));
export const setFocusSession = (s: FocusState | null): Promise<void> => write('focusSession', s);
/** Gün -> odak dakikası. */
export const getFocusLog = (): Promise<FocusLog> => read<FocusLog>('focusLog', {});
export const setFocusLog = (l: FocusLog): Promise<void> => write('focusLog', l);
/** Telefonun kendi odak defteri: iki cihaz aynı güne yazınca dakikalar ezilmesin diye ayrı anahtar; ekranda toplanır. */
export const getFocusLogPhone = (): Promise<FocusLog> => read<FocusLog>('focusLogPhone', {});
export const setFocusLogPhone = (l: FocusLog): Promise<void> => write('focusLogPhone', l);
/** Bilgisayar + telefon odak defteri, gün gün toplanmış. */
export async function getFocusLogAll(): Promise<FocusLog> {
  const [a, b] = await Promise.all([getFocusLog(), getFocusLogPhone()]);
  const out: FocusLog = { ...a };
  for (const [d, m] of Object.entries(b)) out[d] = (out[d] ?? 0) + m;
  return out;
}
