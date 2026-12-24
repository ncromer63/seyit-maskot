import { mergeSteps } from '../lib/steps';
import { validEvening } from '../lib/evening';
import { validGoals } from '../lib/goals';
import { validAreaEntry } from '../lib/areas';
import { isValidDateStr, isValidTime, validPeriods } from '../lib/dates';
import { ACT_CHOICES } from '../lib/activity';
import { validSpecialDay } from '../lib/special';
import { DEFAULT_SETTINGS, HONORIFICS, RAMADAN_MODES, type Task } from '../lib/types';
import { validFocusMin } from '../lib/focus';
import { EMPTY_KAZA } from '../lib/kaza';
import { validDefterEntry } from '../lib/defter';

export const SYNC_KEYS = ['evening', 'tasks', 'prayerDone', 'water', 'focusLog', 'focusLogPhone', 'kaza', 'kazaAsked', 'kazaLogged', 'specialDays', 'weekScores', 'settings', 'defter', 'areas'] as const;
export type SyncKey = typeof SYNC_KEYS[number];
export const PORTABLE = ['weeklyGoals', 'userName', 'honorific', 'waterGoal', 'waterMl', 'focusMin', 'breakMin', 'longBreakMin', 'ramadanMode', 'province', 'district'] as const;
export interface Stamp { v: unknown; t: number }
export type StampedMap = Record<string, Stamp>;
export type SyncValue = Task[] | StampedMap;
export const obj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const safeKey = (k: string): boolean => !['__proto__', 'constructor', 'prototype'].includes(k);
const time = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
const dateKey = (k: string): boolean => isValidDateStr(k);
const prayerKey = (k: string): boolean => /^\d{4}-\d{2}-\d{2}:(fajr|dhuhr|asr|maghrib|isha)$/.test(k) && dateKey(k.slice(0, 10));
const numeric = (x: unknown, hi: number): boolean => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= hi;
const text = (x: unknown, max: number): x is string => typeof x === 'string' && x.length <= max;

export function validTask(x: unknown): x is Task {
  if (!obj(x) || !text(x.id, 160) || !x.id || !text(x.title, 500) || !dateKey(String(x.date)) || !obj(x.repeat) || !obj(x.done)) return false;
  const r = x.repeat;
  if (!['none', 'daily', 'weekdays', 'weekly', 'monthly'].includes(String(r.kind)) || (r.kind === 'weekly' && (!Array.isArray(r.days) || !r.days.every(d => Number.isInteger(d) && d >= 0 && d <= 6)))) return false;
  return (x.deadline === undefined || (x.deadline === true && r.kind === 'none')) &&
    (x.partial === undefined || (obj(x.partial) && Object.entries(x.partial).every(([k, v]) => dateKey(k) && typeof v === 'string' && dateKey(v)))) &&
    validPeriods(x.until, x.off) && (x.untilAt === undefined || time(x.untilAt)) && (x.offAt === undefined || time(x.offAt)) &&
    (x.important === undefined || x.important === true) &&
    (x.steps === undefined || (Array.isArray(x.steps) && x.steps.length <= 200 && x.steps.every(s => obj(s) && text(s.id, 40) && !!s.id && text(s.t, 200) && (s.del === undefined || s.del === true)))) &&
    (x.stepDone === undefined || (obj(x.stepDone) && Object.entries(x.stepDone).every(([k, v]) => dateKey(k.slice(0, 10)) && k[10] === ':' && k.length <= 60 && Number.isSafeInteger(v) && v !== 0))) &&
    (x.skip === undefined || (obj(x.skip) && Object.entries(x.skip).every(([k, v]) => dateKey(k) && v === true))) &&
    Array.isArray(x.remind) && x.remind.every(n => [0, 10, 30].includes(n)) &&
    Object.entries(x.done).every(([k, v]) => dateKey(k) && typeof v === 'string' && dateKey(v)) &&
    (x.doneAt === undefined || (obj(x.doneAt) && Object.entries(x.doneAt).every(([k, v]) => dateKey(k) && time(v)))) &&
    (x.updatedAt === undefined || time(x.updatedAt)) && (x.deleted === undefined || typeof x.deleted === 'boolean') &&
    [x.time, x.endTime].every(v => v === undefined || (typeof v === 'string' && isValidTime(v))) &&
    [x.note, x.category].every(v => v === undefined || text(v, 4000)) &&
    (x.act === undefined || ACT_CHOICES.some(c => c.id === x.act)) && (x.source === undefined || x.source === 'program');
}
function validSetting(k: string, v: unknown): boolean {
  if (!(PORTABLE as readonly string[]).includes(k)) return false;
  if (k === 'weeklyGoals') return validGoals(v);
  if (k === 'province') return v === null || (typeof v === 'string' && /^(0[1-9]|[1-7]\d|8[01])$/.test(v));
  if (k === 'honorific') return HONORIFICS.includes(v as never);
  if (k === 'ramadanMode') return RAMADAN_MODES.includes(v as never);
  if (k === 'waterGoal') return Number.isInteger(v) && numeric(v, 20) && (v as number) >= 1;
  if (k === 'waterMl') return Number.isInteger(v) && numeric(v, 500) && (v as number) >= 100;
  if (k === 'focusMin' || k === 'breakMin' || k === 'longBreakMin') return validFocusMin(k, v);
  return text(v, k === 'userName' ? 30 : 60);
}
export function validValue(key: SyncKey, value: unknown): value is SyncValue {
  if (key === 'tasks') return Array.isArray(value) && value.length <= 10000 && value.every(validTask) && new Set(value.map(t => t.id)).size === value.length;
  if (!obj(value) || Object.keys(value).length > 50000) return false;
  return Object.entries(value).every(([k, s]) => {
    if (!safeKey(k) || !obj(s) || !time(s.t) || !('v' in s)) return false;
    const v = s.v;
    if (key === 'defter') return validDefterEntry(k, v) || v === null;
    if (key === 'areas') return v === null || validAreaEntry(k, v);
    if (key === 'evening') return dateKey(k) && (v === null || validEvening(v));
    if (key === 'settings') return validSetting(k, v);
    if (key === 'specialDays') return v === null || (validSpecialDay(v) && v.id === k && text(v.name, 40));
    if (key === 'kaza') return (k === 'model' && v === 1) || (/^(fajr|dhuhr|asr|maghrib|isha)$/.test(k) && typeof v === 'number' && Number.isInteger(v) && Math.abs(v) <= 199998) || (/^payment:[A-Za-z0-9-]{1,160}$/.test(k) && typeof v === 'string' && Object.hasOwn(EMPTY_KAZA, v));
    if (key === 'kazaAsked') return dateKey(k) && (v === true || v === null);
    if (key === 'prayerDone' || key === 'kazaLogged') return prayerKey(k) && (v === true || v === null);
    return dateKey(k) && (v === null || numeric(v, key === 'focusLog' || key === 'focusLogPhone' ? 1440 : key === 'weekScores' ? 100 : 1000));
  });
}
// Deterministic tie-break: both devices converge even at identical millisecond timestamps.
function newer<T>(a: T, b: T, ta: number, tb: number): T {
  return ta > tb || (ta === tb && JSON.stringify(a) >= JSON.stringify(b)) ? a : b;
}
export function mergeTasks(local: Task[], remote: Task[], now = Date.now()): Task[] {
  const all = new Map<string, Task>();
  // İleri tarihli uzak damgalar kırpılmaz (hareketli sınır eski kaydı yeniden kazandırıyordu);
  // yerel mantıksal saat gözlenen en büyük damgayı aştığı için sonraki yerel düzenleme her zaman yenidir.
  void now;
  const boundedRemote = remote;
  for (const task of [...local, ...boundedRemote]) {
    const b = { ...task, updatedAt: task.updatedAt ?? 0 };
    const a = all.get(b.id);
    if (!a) { all.set(b.id, b); continue; }
    const winner = newer(a, b, a.updatedAt ?? 0, b.updatedAt ?? 0);
    const done: Record<string, string> = {};
    const partial: Record<string, string> = {};
    const doneAt: Record<string, number> = {};
    for (const d of new Set([...Object.keys(a.done), ...Object.keys(b.done), ...Object.keys(a.partial ?? {}), ...Object.keys(b.partial ?? {}), ...Object.keys(a.doneAt ?? {}), ...Object.keys(b.doneAt ?? {})])) {
      const ta = a.doneAt?.[d] ?? 0, tb = b.doneAt?.[d] ?? 0;
      const status = (t: Task): string | null => t.done[d] ? 'd:' + t.done[d] : t.partial?.[d] ? 'p:' + t.partial[d] : null;
      const v = ta === 0 && tb === 0 ? status(a) ?? status(b) : newer(status(a), status(b), ta, tb);
      doneAt[d] = Math.max(ta, tb);
      if (v?.startsWith('d:')) done[d] = v.slice(2);
      if (v?.startsWith('p:')) partial[d] = v.slice(2);
    }
    const merged: Task = { ...winner, ...mergeSteps(winner, winner === a ? b : a), done, doneAt, ...(Object.keys(partial).length || a.partial || b.partial ? { partial } : {}) };
    for (const k of ['until', 'off'] as const) {
      const at = `${k}At` as const, ta = a[at] ?? 0, tb = b[at] ?? 0;
      const v = newer({ v: a[k] ?? '' }, { v: b[k] ?? '' }, ta, tb).v;
      if (v === '') delete merged[k]; else Object.assign(merged, { [k]: v });
      if (ta || tb) merged[at] = Math.max(ta, tb);
    }
    all.set(b.id, merged);
  }
  return [...all.values()].filter(t => !t.deleted || now - (t.updatedAt ?? 0) <= 30 * 86400000).sort((a, b) => a.id.localeCompare(b.id));
}
export function mergeMaps(a: StampedMap, b: StampedMap, _now = Date.now()): StampedMap {
  const cap = (m: StampedMap): StampedMap => m; // bkz. mergeTasks: kırpma yok, mantıksal saat yeter
  const out: StampedMap = { ...a };
  for (const [k, s] of Object.entries(cap(b))) if (safeKey(k)) out[k] = out[k] ? newer(out[k], s, out[k].t, s.t) : s;
  return out;
}
export const mergeValue = (key: SyncKey, a: SyncValue, b: SyncValue): SyncValue => key === 'tasks'
  ? mergeTasks(a as Task[], b as Task[]) : mergeMaps(a as StampedMap, b as StampedMap);

/** Persist false as a stamped absence, keeping legacy domain data unchanged. */
export function stampValue(key: SyncKey, value: unknown, before: StampedMap = {}, now = 0): StampedMap {
  let record = obj(value) ? value : {};
  if (key === 'kaza') record = { ...EMPTY_KAZA, ...record };
  if (key === 'settings') record = Object.fromEntries(PORTABLE.map(k => [k, record[k] ?? (k === 'weeklyGoals' ? {} : DEFAULT_SETTINGS[k])]));
  if (key === 'specialDays') record = Object.fromEntries((value as Array<{ id: string }>).map(d => [d.id, d]));
  const out = { ...before };
  for (const k of new Set([...Object.keys(before), ...Object.keys(record)])) {
    if (!safeKey(k)) continue;
    const v = record[k] ?? null;
    if (!out[k] || JSON.stringify(out[k].v) !== JSON.stringify(v)) out[k] = { v, t: now };
  }
  return out;
}
export function unstamp(key: SyncKey, value: StampedMap): unknown {
  const entries = Object.entries(value).filter(([, s]) => s.v !== null).map(([k, s]) => [k, s.v]);
  return key === 'specialDays' ? entries.map(([, v]) => v) : Object.fromEntries(entries);
}

/** Every actual edit is stamped centrally, including edits made by the mascot. */
export function editTasks(before: Task[], next: Task[], now: number): Task[] {
  const old = new Map(before.map(t => [t.id, t]));
  const out: Task[] = next.map(t => {
    const prev = old.get(t.id);
    old.delete(t.id);
    if (prev && JSON.stringify({ ...prev, updatedAt: prev.updatedAt ?? 0 }) === JSON.stringify({ ...t, updatedAt: t.updatedAt ?? 0 })) return { ...t, updatedAt: t.updatedAt ?? 0 };
    const doneAt = { ...prev?.doneAt, ...t.doneAt };
    for (const d of new Set([...Object.keys(prev?.done ?? {}), ...Object.keys(t.done), ...Object.keys(prev?.partial ?? {}), ...Object.keys(t.partial ?? {})])) if (prev?.done[d] !== t.done[d] || prev?.partial?.[d] !== t.partial?.[d]) doneAt[d] = now;
    const untilAt = prev?.until !== t.until ? now : prev?.untilAt ?? t.untilAt;
    const offAt = JSON.stringify(prev?.off) !== JSON.stringify(t.off) ? now : prev?.offAt ?? t.offAt;
    return { ...t, updatedAt: now, doneAt, ...(untilAt === undefined ? {} : { untilAt }), ...(offAt === undefined ? {} : { offAt }) };
  });
  for (const t of old.values()) out.push(t);
  return mergeTasks(out, [], now);
}

/** Carry only identities changed by this UI operation, including explicit removals. */
export function taskEdits(before: Task[], next: Task[]): Task[] {
  const old = new Map(before.map(t => [t.id, t]));
  const ids = new Set(next.map(t => t.id));
  return [...next.filter(t => JSON.stringify(old.get(t.id)) !== JSON.stringify(t)),
    ...before.filter(t => !ids.has(t.id)).map(t => ({ ...t, deleted: true }))];
}

/** Ekrandaki değişikliği (base -> next) kayıtlı en son hâlin üstüne yalnız değişen alanlarla işler; arada gelen işaret ya da ad kaybolmaz. */
const PER_KEY = ['done', 'partial', 'skip', 'stepDone'], STAMPS = ['updatedAt', 'doneAt', 'untilAt', 'offAt'];
export function rebaseTasks(latest: Task[], base: Task[], next: Task[]): Task[] {
  const now = new Map(latest.map(t => [t.id, t])), old = new Map(base.map(t => [t.id, t]));
  const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
  const patch = (to: Record<string, unknown>, a: Record<string, unknown>, b: Record<string, unknown>, deep: boolean): Record<string, unknown> => {
    const out = { ...to };
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (same(a[k], b[k]) || (deep && STAMPS.includes(k))) continue;
      if (deep && PER_KEY.includes(k)) out[k] = patch((to[k] ?? {}) as Record<string, unknown>, (a[k] ?? {}) as Record<string, unknown>, (b[k] ?? {}) as Record<string, unknown>, false);
      else if (b[k] === undefined) delete out[k];
      else out[k] = b[k];
    }
    return out;
  };
  return next.map(t => {
    const cur = now.get(t.id), was = old.get(t.id);
    if (cur?.deleted && !was && !t.deleted) { const back = { ...cur }; delete back.deleted; return back; } // "Geri al": silinene kadar gelen işaretler durur
    if (!cur || !was) return t;
    const out = patch(cur as never, was as never, t as never, true) as unknown as Task;
    // Yapıldı ve kısmen, günün tek durumudur: biri değişince öbürü de ekrandaki hâlini alır
    for (const d of new Set([was.done, t.done, was.partial ?? {}, t.partial ?? {}].flatMap(x => Object.keys(x)))) {
      if (was.done[d] === t.done[d] && was.partial?.[d] === t.partial?.[d]) continue;
      for (const k of ['done', 'partial'] as const) {
        const days = { ...out[k] };
        if (t[k]?.[d]) days[d] = t[k]![d]; else delete days[d];
        if (out[k] || Object.keys(days).length) out[k] = days;
      }
    }
    return out;
  });
}

/** LWW starting balances, date/prayer misses, and immutable payment events. */
export function debtCounts(balance: StampedMap, logged: StampedMap): typeof EMPTY_KAZA {
  const out = { ...EMPTY_KAZA };
  for (const name of Object.keys(out) as Array<keyof typeof out>) out[name] = Number(balance[name]?.v ?? 0);
  for (const [key, s] of Object.entries(logged)) if (s.v === true) out[key.split(':')[1] as keyof typeof out]++;
  for (const [key, s] of Object.entries(balance)) if (key.startsWith('payment:') && typeof s.v === 'string' && Object.hasOwn(out, s.v)) out[s.v as keyof typeof out]--;
  for (const name of Object.keys(out) as Array<keyof typeof out>) out[name] = Math.max(0, out[name]);
  return out;
}

/** Subtract existing misses once so migration preserves even an already-paid count. */
export function migrateDebt(balance: StampedMap, logged: StampedMap): StampedMap {
  if (balance.model?.v === 1) return balance;
  const out: StampedMap = { ...balance, model: { v: 1, t: 0 } };
  for (const name of Object.keys(EMPTY_KAZA)) {
    const misses = Object.entries(logged).filter(([k, s]) => k.endsWith(':' + name) && s.v === true).length;
    out[name] = { v: Number(balance[name]?.v ?? 0) - misses, t: balance[name]?.t ?? 0 };
  }
  return out;
}
