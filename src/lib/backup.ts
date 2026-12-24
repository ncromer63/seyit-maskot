import { ACT_CHOICES } from './activity';
import { isValidDateStr, isValidTime, validPeriods } from './dates';
import { validAreas, type Areas } from './areas';
import { validDefter, type Defter } from './defter';
import { validEvening, type EveningLog } from './evening';
import { validFocusMin } from './focus';
import { KAZA_MAX, type FlagMap, type Kaza } from './kaza';
import { validSpecialDay, SPECIAL_MAX, type SpecialDay } from './special';
import { DEFAULT_SETTINGS, HONORIFICS, RAMADAN_MODES, type Settings, type Task } from './types';

export const BACKUP_APP = 'seyit';
export const BACKUP_VERSION = 1;

/** Yedeğe giren veri (state.ts anahtarları). Takvim önbelleği ve pencere konumu dahil değildir. */
export interface BackupData {
  tasks?: Task[];
  settings?: Settings;
  weekScores?: Record<string, number>;
  prayerDone?: Record<string, true>;
  water?: Record<string, number>;
  wordHistory?: Record<string, string>;
  mottoHistory?: Record<string, string>;
  sent?: Record<string, number>;
  lastWord?: unknown;
  kaza?: Kaza;
  kazaAsked?: FlagMap;
  kazaLogged?: FlagMap;
  specialDays?: SpecialDay[];
  /** Gün -> odak dakikası. */
  focusLog?: Record<string, number>;
  focusLogPhone?: Record<string, number>;
  evening?: EveningLog;
  defter?: Defter;
  areas?: Areas;
}

export interface BackupFile {
  app: typeof BACKUP_APP;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  data: BackupData;
}

export type BackupResult = { ok: true; data: BackupData } | { ok: false; error: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isRecordOf = (v: unknown, test: (x: unknown) => boolean): boolean => isObj(v) && Object.values(v).every(test);
const isNum = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): boolean => typeof v === 'string';
const REPEATS = ['none', 'daily', 'weekdays', 'weekly', 'monthly'];

function validTask(t: unknown): boolean {
  if (!isObj(t)) return false;
  const r = t.repeat;
  return (
    isStr(t.id) && (t.id as string).length > 0 && isStr(t.title) && isStr(t.date) && isValidDateStr(t.date as string) &&
    isObj(r) && REPEATS.includes(r.kind as string) && (r.kind !== 'weekly' || (Array.isArray(r.days) && r.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6))) &&
    validPeriods(t.until, t.off) && Array.isArray(t.remind) && t.remind.every((x) => x === 0 || x === 10 || x === 30) &&
    isRecordOf(t.done, isStr) && (t.skip === undefined || (isObj(t.skip) && Object.entries(t.skip).every(([k, v]) => isValidDateStr(k) && v === true))) &&
    (t.act === undefined || ACT_CHOICES.some((c) => c.id === t.act)) && [t.time, t.endTime].every((v) => v === undefined || (isStr(v) && isValidTime(v as string)))
  );
}

function validSettings(s: unknown): boolean {
  if (!isObj(s)) return false;
  for (const [k, def] of Object.entries(DEFAULT_SETTINGS)) {
    if (!(k in s)) continue; // eksik alanlar varsayılanla tamamlanır
    const v = s[k];
    if (k === 'province') {
      if (v !== null && !isStr(v)) return false;
    } else if (k === 'mascotSize') {
      if (v !== 80 && v !== 120 && v !== 180) return false;
    } else if (k === 'ramadanMode') {
      if (!RAMADAN_MODES.includes(v as never)) return false;
    } else if (k === 'focusMin' || k === 'breakMin' || k === 'longBreakMin') {
      if (!validFocusMin(k, v)) return false;
    } else if (k === 'honorific') {
      if (!HONORIFICS.includes(v as never)) return false;
    } else if (typeof v !== typeof def) return false;
  }
  return true;
}

/** Yedek dosyasının içeriğini doğrular; yalnız bilinen alanları döndürür (bilinmeyenler atılır). */
export function validateBackup(json: unknown): BackupResult {
  if (!isObj(json) || json.app !== BACKUP_APP) return { ok: false, error: 'Bu bir Seyit yedeği değil.' };
  if (json.version !== BACKUP_VERSION) return { ok: false, error: 'Yedek sürümü desteklenmiyor.' };
  const d = json.data;
  if (!isObj(d)) return { ok: false, error: 'Yedekte veri yok.' };
  const out: BackupData = {};
  if ('tasks' in d) {
    if (!Array.isArray(d.tasks) || !d.tasks.every(validTask)) return { ok: false, error: 'Vazife listesi bozuk.' };
    out.tasks = d.tasks as Task[];
  }
  if ('settings' in d) {
    if (!validSettings(d.settings)) return { ok: false, error: 'Tercihler bozuk.' };
    out.settings = { ...DEFAULT_SETTINGS, ...(d.settings as Partial<Settings>) };
  }
  const validFocusVal = (x: unknown): boolean => isNum(x) && (x as number) >= 0 && (x as number) <= 1440;
  const records: Array<[keyof BackupData, (x: unknown) => boolean]> = [
    ['weekScores', isNum], ['water', isNum], ['sent', isNum], ['wordHistory', isStr], ['mottoHistory', isStr], ['prayerDone', (x) => x === true],
    ['kazaAsked', (x) => x === true], ['kazaLogged', (x) => x === true],
    ['focusLog', validFocusVal], ['focusLogPhone', validFocusVal],
  ];
  for (const [k, test] of records) {
    if (!(k in d)) continue;
    const dated = k === 'focusLog' || k === 'focusLogPhone';
    if (!isRecordOf(d[k], test) || (dated && !Object.keys(d[k] as object).every(isValidDateStr))) return { ok: false, error: `Yedekte "${k}" bozuk.` };
    (out as Record<string, unknown>)[k] = d[k];
  }
  if ('defter' in d) {
    if (!validDefter(d.defter)) return { ok: false, error: 'Defter kayıtları bozuk.' };
    out.defter = d.defter;
  }
  if ('areas' in d) {
    if (!validAreas(d.areas)) return { ok: false, error: 'Alan kayıtları bozuk.' };
    out.areas = d.areas;
  }
  if ('evening' in d) {
    const e = d.evening;
    if (!isObj(e) || !Object.entries(e).every(([k, v]) => isValidDateStr(k) && validEvening(v))) {
      return { ok: false, error: 'Gün sonu kayıtları bozuk.' };
    }
    out.evening = e as EveningLog;
  }
  if ('kaza' in d) {
    const k = d.kaza;
    const names = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
    if (!isObj(k) || !names.every((n) => Number.isInteger(k[n]) && (k[n] as number) >= 0 && (k[n] as number) <= KAZA_MAX)) return { ok: false, error: 'Kaza sayaçları bozuk.' };
    out.kaza = Object.fromEntries(names.map((n) => [n, k[n]])) as Kaza;
  }
  if ('specialDays' in d) {
    if (!Array.isArray(d.specialDays) || d.specialDays.length > SPECIAL_MAX || !d.specialDays.every(validSpecialDay)) return { ok: false, error: 'Özel günler bozuk.' };
    out.specialDays = d.specialDays.map(({ id, name, month, day, kind }) => ({ id, name, month, day, kind }));
  }
  if ('lastWord' in d) {
    const w = d.lastWord;
    if (w !== null && !(isObj(w) && ['kind', 'title', 'text', 'source', 'date'].every((k) => isStr(w[k])))) return { ok: false, error: 'Günün sözü bozuk.' };
    out.lastWord = w;
  }
  if (Object.keys(out).length === 0) return { ok: false, error: 'Yedek boş.' };
  return { ok: true, data: out };
}

export const buildBackup = (data: BackupData, now: Date): BackupFile => ({
  app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: now.toISOString(), data,
});

/** Dosya adı için "YYYYMMDD" (yerel tarih). */
export const backupStamp = (d: Date): string =>
  `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

/** Yedek kimliğini ("oto:20261222" / "elle:20261222") okunur etikete çevirir. */
export function backupLabel(id: string): string {
  const sep = id.indexOf(':');
  const kind = sep > 0 ? id.slice(0, sep) : '';
  const stamp = sep > 0 ? id.slice(sep + 1) : '';
  if (!/^\d{8}$/.test(stamp) || (kind !== 'oto' && kind !== 'elle')) return id;
  return `${stamp.slice(6, 8)}.${stamp.slice(4, 6)}.${stamp.slice(0, 4)} · ${kind === 'oto' ? 'otomatik' : 'elle'}`;
}
