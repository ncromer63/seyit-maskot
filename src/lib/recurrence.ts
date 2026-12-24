import { addDays, atTime, dayOfWeek } from './dates';
import type { Repeat, Task } from './types';

/** Alanı kapatıldığı için şu an durdurulmuş mu? */
export const isClosed = (task: Task): boolean => !!task.off?.some((p) => !p.to);
/** Bu gün için artık hatırlatılmaz: alanı kapalı ya da bitiş günü geçmiş (o güne konmuş işaret görünür kalsa da). */
export const isStopped = (task: Task, date: string): boolean => isClosed(task) || (!!task.until && date > task.until);
const inOff = (task: Task, date: string): boolean => !!task.off?.some((p) => date >= p.from && (!p.to || date < p.to));

/** Görev bu günde görünür mü? */
export function occursOn(task: Task, date: string): boolean {
  if (task.deleted) return false;
  if (date < task.date) return false;
  if (task.skip?.[date]) return false;
  const marked = date in task.done || !!task.partial?.[date]; // işaretli gün, vazife sonra bitse ya da kapansa da geçmişte kalır
  if (!marked && ((!!task.until && date > task.until) || inOff(task, date))) return false;
  const r: Repeat = task.repeat;
  switch (r.kind) {
    case 'none':
      return date === task.date;
    case 'daily':
      return true;
    case 'weekdays': {
      const d = dayOfWeek(date);
      return d >= 1 && d <= 5;
    }
    case 'weekly':
      return r.days.includes(dayOfWeek(date));
    case 'monthly': {
      const targetDay = Number(task.date.slice(8, 10));
      const [y, m, d] = date.split('-').map(Number);
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
      return d === Math.min(targetDay, lastDay);
    }
  }
}

export const isDone = (task: Task, date: string): boolean => date in task.done;

/** O gün için tamamlanma durumunu ayarlar (yeni nesne döner). `completedOn`: tamamlandığı gün. */
export function setDone(task: Task, date: string, done: boolean, completedOn: string = date): Task {
  const rest = { ...task.done };
  if (done) rest[date] = completedOn;
  else delete rest[date];
  return { ...task, done: rest };
}

/** Saatli görevler önce (saate göre), saatsizler sonra (başlığa göre). */
export function compareTasks(a: Task, b: Task): number {
  if (a.time && b.time) return a.time.localeCompare(b.time) || a.title.localeCompare(b.title, 'tr');
  if (a.time) return -1;
  if (b.time) return 1;
  return a.title.localeCompare(b.title, 'tr');
}

export function tasksForDate(tasks: Task[], date: string): Task[] {
  return tasks.filter((t) => occursOn(t, date)).sort(compareTasks);
}

/** Tekrarsız, günü geçmiş ve yapılmamış görevler. */
export function overdueTasks(tasks: Task[], today: string): Task[] {
  return tasks
    .filter((t) => !t.deleted && !isClosed(t) && t.repeat.kind === 'none' && t.date < today && !isDone(t, t.date))
    .sort((a, b) => a.date.localeCompare(b.date) || compareTasks(a, b));
}

export interface UpcomingItem {
  date: string;
  task: Task;
}

/** Bugünden sonraki `days` gün (yarın ... +days). */
export function upcoming(tasks: Task[], today: string, days = 7): UpcomingItem[] {
  const out: UpcomingItem[] = [];
  for (let i = 1; i <= days; i++) {
    const date = addDays(today, i);
    for (const task of tasksForDate(tasks, date)) out.push({ date, task });
  }
  return out;
}

/** En yakın bekleyen bugünkü görevler: saati geçmemiş saatliler, sonra saatsizler. */
export function nearestTasks(tasks: Task[], today: string, now: Date, limit = 3): Task[] {
  const pending = tasksForDate(tasks, today).filter((t) => !isDone(t, today) && !isStopped(t, today));
  const timed = pending.filter((t) => t.time && atTime(today, t.time) >= now);
  return [...timed, ...pending.filter((t) => !t.time)].slice(0, limit);
}

/** Balon için: en yakın bekleyen görev. */
export function nextTaskToday(tasks: Task[], today: string, now: Date): Task | undefined {
  return nearestTasks(tasks, today, now, 1)[0];
}
