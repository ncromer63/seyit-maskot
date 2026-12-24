import { addDays } from './dates';
import { taskEndTime } from './activity';
import { tasksForDate } from './recurrence';
import type { FocusLog } from './focus';
import type { Task } from './types';

export const DEFAULT_GOALS = { 'Üniversite': 540, 'Siber': 150, 'AI': 150, 'İngilizce': 150, 'Hacı': 210, 'Kariyer': 150, 'Ağırlık': 140, 'Yürüyüş': 140, 'Kitap': 140, 'Finans': 30, 'Planlama': 15 };
export type GoalArea = keyof typeof DEFAULT_GOALS;
export function validGoals(v: unknown): v is Record<string, number> {
  return !!v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).every(([k, n]) =>
    Object.hasOwn(DEFAULT_GOALS, k) && typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 10080);
}
export const goalTargets = (v?: Record<string, number>): Record<GoalArea, number> => ({ ...DEFAULT_GOALS, ...v });
export function goalArea(t: Task): GoalArea | undefined {
  const s = `${t.category ?? ''} ${t.title}`.toLocaleLowerCase('tr');
  return (Object.keys(DEFAULT_GOALS) as GoalArea[]).find(k => s.includes(k.toLocaleLowerCase('tr')) ||
    (k === 'Ağırlık' && /ağırlık|kuvvet/.test(s)) || (k === 'AI' && /\bai\b|yapay zek/.test(s)));
}
export function taskMinutes(t: Task, day: Task[]): number {
  const mins = (s: string): number => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
  const end = taskEndTime(t, day);
  if (t.time && end) return Math.max(0, mins(end) - mins(t.time));
  return Number(/(\d{1,3})\s*dk/i.exec(t.note ?? '')?.[1] ?? 0);
}
/** `custom`: kendi hedefi olan alanlar (ad -> dk). Bütün vazifeleri kapanan alanın hedefi düşer. */
export function weeklyGoals(tasks: Task[], focus: FocusLog, start: string, targets?: Record<string, number>, custom: Record<string, number> = {}) {
  const rowOf = (t: Task): string | undefined => {
    const name = (t.category ?? '').trim();
    return Object.hasOwn(custom, name) ? name : goalArea(t);
  };
  const actual: Record<string, number> = {};
  let focusMinutes = 0;
  for (let i = 0; i < 7; i++) {
    const date = addDays(start, i), day = tasksForDate(tasks, date);
    focusMinutes += focus[date] ?? 0;
    for (const t of day) {
      const area = rowOf(t);
      if (area) actual[area] = (actual[area] ?? 0) + taskMinutes(t, day) * (t.done[date] ? 1 : t.partial?.[date] ? 0.5 : 0);
    }
  }
  const end = addDays(start, 6);
  const over = (t: Task): boolean => (!!t.until && t.until < end) || !!t.off?.some(p => !p.to && p.from <= end);
  const live = tasks.filter(t => !t.deleted);
  const ended = (own: Task[], area: string): boolean => own.length > 0 && own.every(t => over(t) || rowOf(t) !== area);
  const planned: Record<string, number> = { ...goalTargets(targets), ...custom };
  const rows = Object.keys(planned).map(area => {
    const own = live.filter(t => Object.hasOwn(custom, area) ? rowOf(t) === area : goalArea(t) === area);
    return { area, planned: ended(own, area) ? 0 : planned[area], actual: actual[area] ?? 0 };
  });
  return { rows: rows.filter(r => r.planned > 0 || r.actual > 0), focusMinutes };
}
export function goalTrend(current: ReturnType<typeof weeklyGoals>, previous: ReturnType<typeof weeklyGoals>): string {
  const improved = current.rows.filter(r => r.actual > (previous.rows.find(p => p.area === r.area)?.actual ?? 0)).map(r => r.area);
  const bottleneck = current.rows.filter(r => r.planned > 0).sort((a, b) => a.actual / a.planned - b.actual / b.planned)[0];
  return `${improved.length ? `${improved.join(', ')} alanında ilerleme var` : 'Haftalık kayıtlar birikiyor'}${bottleneck ? `; hedefe göre en az süre ${bottleneck.area} alanında` : ''}.`;
}
