import { addDays, isValidDateStr } from './dates';
import { goalArea, type GoalArea } from './goals';
import { isClosed } from './recurrence';
import type { Task } from './types';

/**
 * Alanlar (vazife kategorileri) ve gizlenen bölümler. İki cihazda eşitlenir.
 * "a:<ad>" -> alanın durumu, "g:<ad>" -> haftalık hedefi (dk), "hide:<bölüm>" -> true.
 */
export type AreaState = 'on' | 'paused' | 'done';
export interface AreaEntry {
  s: AreaState;
  /** Kapandığı gün. */
  from?: string;
  /** Önceki kapalı aralıklar ([from, to)); geçmiş haftanın hedefi bunlara göre bulunur. */
  past?: Array<{ from: string; to: string }>;
  /** Alanın yeni adı; eski kayıt yalnız yönlendirme olarak kalır. */
  to?: string;
}
export type Areas = Record<string, AreaEntry | number | true>;

export const SECTIONS = ['prayers', 'defter', 'focus', 'water', 'evening', 'karne'] as const;
export type Section = typeof SECTIONS[number];
export const AREA_NAME_MAX = 40;

const areaKey = (name: string): string => `a:${name}`;
const goalKey = (name: string): string => `g:${name}`;
const lower = (s: string): string => s.trim().toLocaleLowerCase('tr');
export const sameName = (a: string, b: string): boolean => lower(a) === lower(b);

export function validAreaEntry(k: string, v: unknown): boolean {
  if (k.startsWith('hide:')) return (SECTIONS as readonly string[]).includes(k.slice(5)) && v === true;
  if (k.startsWith('g:')) return k.length > 2 && k.length <= 4002 && Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 10080;
  if (!k.startsWith('a:') || k.length < 3 || k.length > 4002 || !v || typeof v !== 'object' || Array.isArray(v)) return false;
  const e = v as Record<string, unknown>;
  return ['on', 'paused', 'done'].includes(String(e.s)) &&
    (e.from === undefined || (typeof e.from === 'string' && isValidDateStr(e.from))) &&
    (e.past === undefined || (Array.isArray(e.past) && e.past.length <= 50 && e.past.every((p) => !!p && typeof p.from === 'string' && typeof p.to === 'string' && isValidDateStr(p.from) && isValidDateStr(p.to) && p.from < p.to))) &&
    (e.to === undefined || (typeof e.to === 'string' && e.to.length > 0 && e.to.length <= 4000));
}
export const validAreas = (v: unknown): v is Areas =>
  !!v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).every(([k, x]) => validAreaEntry(k, x));

export const isHidden = (areas: Areas, section: Section): boolean => areas[`hide:${section}`] === true;
export function setHidden(areas: Areas, section: Section, hidden: boolean): Areas {
  const next = { ...areas };
  if (hidden) next[`hide:${section}`] = true;
  else delete next[`hide:${section}`];
  return next;
}
/** Su bölümü kapalıysa hedef 0 sayılır: puan, rapor ve hatırlatma suyu atlar. */
export const activeWaterGoal = (areas: Areas, goal: number): number => (isHidden(areas, 'water') ? 0 : goal);

export function entryOf(areas: Areas, name: string): AreaEntry | undefined {
  const e = areas[areaKey(name.trim())];
  return typeof e === 'object' ? e : undefined;
}
/** Alanın kendi haftalık hedefi; hazır hedefi kullanıyorsa undefined. */
export function ownGoal(areas: Areas, name: string): number | undefined {
  const g = areas[goalKey(name.trim())];
  return typeof g === 'number' ? g : undefined;
}
export const stateOf = (areas: Areas, name: string): AreaState => entryOf(areas, name)?.s ?? 'on';
export const areaOf = (t: Task): string => (t.category ?? '').trim();
const inArea = (t: Task, name: string): boolean => !t.deleted && areaOf(t) === name;

export interface AreaRow { name: string; state: AreaState; from?: string; count: number }
export function listAreas(tasks: Task[], areas: Areas): AreaRow[] {
  const counts = new Map<string, number>();
  for (const t of tasks) if (!t.deleted && areaOf(t)) counts.set(areaOf(t), (counts.get(areaOf(t)) ?? 0) + 1);
  for (const [k, e] of Object.entries(areas)) if (k.startsWith('a:') && typeof e === 'object' && !e.to && !counts.has(k.slice(2))) counts.set(k.slice(2), 0);
  return [...counts].map(([name, count]) => ({ name, count, state: stateOf(areas, name), from: entryOf(areas, name)?.from }))
    .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
}

const closeTask = (t: Task, today: string): Task => (isClosed(t) ? t : { ...t, off: [...(t.off ?? []), { from: today }] });
export function openTask(t: Task, today: string): Task {
  if (!isClosed(t)) return t;
  const off = (t.off ?? []).flatMap((p) => (p.to ? [p] : p.from >= today ? [] : [{ from: p.from, to: today }]));
  const next = { ...t, off };
  if (!off.length) delete (next as Partial<Task>).off;
  return next;
}

/** Alanı açar ya da kapatır. Geçmiş işaretlere dokunmaz; kapalı günler sonradan da "kaçmış" sayılmaz. */
export function setAreaState(tasks: Task[], areas: Areas, name: string, state: AreaState, today: string): { tasks: Task[]; areas: Areas } {
  const old = entryOf(areas, name);
  const entry: AreaEntry = { ...old, s: state, from: state === 'on' ? undefined : old && old.s !== 'on' ? old.from : today };
  if (!entry.from) delete entry.from;
  if (state === 'on' && old && old.s !== 'on' && old.from && old.from < today) entry.past = [...(old.past ?? []), { from: old.from, to: today }].slice(-50);
  delete entry.to;
  return {
    tasks: tasks.map((t) => (inArea(t, name) ? (state === 'on' ? openTask(t, today) : closeTask(t, today)) : t)),
    areas: { ...areas, [areaKey(name)]: entry },
  };
}

/** Kendi hedefi olan alanlar (haftanın son günü `end`); o haftadan sonra kapanan alanın hedefi geçmiş haftada durur. */
export function customGoals(areas: Areas, end: string): Record<string, number> {
  return Object.fromEntries(Object.entries(areas).flatMap(([k, goal]) => {
    if (typeof goal !== 'number') return [];
    const name = k.slice(2), e = entryOf(areas, name);
    return e?.to ? [] : [[name, !e || (!e.past?.some((p) => p.from <= end && end < p.to) && (e.s === 'on' || (!!e.from && e.from > end))) ? goal : 0]];
  }));
}

/** Alan adının uyduğu hazır haftalık hedef (ör. "Siber Güvenlik" -> "Siber"). */
export const standardGoal = (name: string): GoalArea | undefined => goalArea({ title: '', category: name } as Task);

export function areaGoal(areas: Areas, goals: Record<string, number>, name: string): number {
  const custom = ownGoal(areas, name);
  const std = standardGoal(name);
  return custom ?? (std ? goals[std] ?? 0 : 0);
}
export function setAreaGoal(areas: Areas, name: string, goal: number): Areas {
  return { ...areas, [goalKey(name)]: goal };
}

export type RenameError = 'empty' | 'exists';
/** Adı değiştirir; vazifeler, durum ve haftalık hedef yeni ada geçer. */
export function renameArea(tasks: Task[], areas: Areas, goals: Record<string, number>, from: string, rawTo: string): RenameError | { tasks: Task[]; areas: Areas; goals: Record<string, number> } {
  const to = rawTo.trim().slice(0, AREA_NAME_MAX);
  if (!to) return 'empty';
  if (listAreas(tasks, areas).some((a) => a.name !== from && sameName(a.name, to))) return 'exists';
  if (to === from) return { tasks, areas, goals };
  const entry: AreaEntry = { ...(entryOf(areas, from) ?? { s: 'on' }) };
  delete entry.to;
  const nextTasks = tasks.map((t) => (inArea(t, from) ? { ...t, category: to } : t));
  const nextGoals = { ...goals };
  const std = standardGoal(from);
  let goal = ownGoal(areas, from);
  if (goal === undefined && std && standardGoal(to) !== std) {
    goal = goals[std] ?? 0;
    if (!nextTasks.some((t) => !t.deleted && goalArea(t) === std)) nextGoals[std] = 0;
  }
  const nextAreas: Areas = { ...areas, [areaKey(to)]: entry, [areaKey(from)]: { s: 'on', to } };
  delete nextAreas[goalKey(from)];
  delete nextAreas[goalKey(to)];
  if (goal !== undefined) nextAreas[goalKey(to)] = goal;
  return { tasks: nextTasks, goals: nextGoals, areas: nextAreas };
}

export function addArea(tasks: Task[], areas: Areas, raw: string): RenameError | Areas {
  const name = raw.trim().slice(0, AREA_NAME_MAX);
  if (!name) return 'empty';
  if (listAreas(tasks, areas).some((a) => sameName(a.name, name))) return 'exists';
  return { ...areas, [areaKey(name)]: { s: 'on' } };
}
export function removeArea(areas: Areas, name: string): Areas {
  const next = { ...areas };
  delete next[areaKey(name)];
  delete next[goalKey(name)];
  return next;
}

/** Programdan yeni gelen vazifeler: yeni adlara taşınır, kapalı alandakiler kapalı gelir. */
export function applyAreas(tasks: Task[], areas: Areas, today: string): Task[] {
  return tasks.map((t) => {
    let name = areaOf(t);
    const seen = new Set<string>();
    for (let e = entryOf(areas, name); e?.to && !seen.has(name); e = entryOf(areas, name)) { seen.add(name); name = e.to; }
    const moved = name === areaOf(t) ? t : { ...t, category: name };
    return name && stateOf(areas, name) !== 'on' ? closeTask(moved, today) : moved;
  });
}

/** İşaretli tekrarlı vazifeyi silmek yerine bitirir; geçmişte işaret yoksa null (silinebilir). */
export function retire(task: Task, today: string): Task | null {
  if (task.repeat.kind === 'none') return null;
  const marks = [...Object.keys(task.done), ...Object.keys(task.partial ?? {})];
  if (!marks.length) return null;
  const last = marks.includes(today) ? today : addDays(today, -1);
  return { ...task, until: task.until && task.until < last ? task.until : last };
}
/** Program yenilenirken eski vazife dün bitmiş sayılır; geçmişi yoksa null. `moved`: bugünkü işaret yeni vazifeye geçti. */
export function endBefore(task: Task, today: string, moved: boolean): Task | null {
  const yesterday = addDays(today, -1);
  if (task.date > yesterday) return !moved && (today in task.done || task.partial?.[today]) ? { ...task, until: today } : null; // karşılığı bulunamayan bugünkü işaret silinmez
  const out: Task = { ...task, until: task.until && task.until < yesterday ? task.until : yesterday };
  if (moved) {
    out.done = { ...task.done };
    delete out.done[today];
    if (task.partial) { out.partial = { ...task.partial }; delete out.partial[today]; }
  }
  return out;
}
/** İki alan kaydı arasında değişen anahtarlar; silinen anahtar null olur. */
export type AreasPatch = Record<string, AreaEntry | number | true | null>;
export function diffAreas(before: Areas, next: Areas): AreasPatch {
  return Object.fromEntries([...new Set([...Object.keys(before), ...Object.keys(next)])]
    .filter((k) => JSON.stringify(before[k]) !== JSON.stringify(next[k])).map((k) => [k, next[k] ?? null]));
}
export function patchAreas(areas: Areas, patch: AreasPatch): Areas {
  return Object.fromEntries(Object.entries({ ...areas, ...patch }).filter(([, v]) => v !== null)) as Areas;
}
/** Bitmiş vazife listelerde görünmez, yalnız geçmişte ve aramada kalır. */
export const isEnded = (t: Task, today: string): boolean => !!t.until && t.until < today;
