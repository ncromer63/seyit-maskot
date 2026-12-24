import { isValidDateStr, toDateStr } from './dates';
import { isClosed } from './recurrence';
import type { SentMap, Task } from './types';

/** Takvim günü farkı: yaz saati geçişlerinde de 24 saat varsayılmaz. */
export function daysLeft(date: string, today: string): number {
  const utc = (s: string): number => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((utc(date) - utc(today)) / 86400000);
}
export function deadlineLabel(days: number): string {
  return days < 0 ? `${-days} gün geçti` : days === 0 ? 'Bugün son gün' : days === 1 ? 'Yarın' : `${days} gün kaldı`;
}
export const pendingDeadlines = (tasks: Task[]): Task[] => tasks.filter(t =>
  !t.deleted && !isClosed(t) && t.deadline === true && t.repeat.kind === 'none' && isValidDateStr(t.date) && !t.done[t.date])
  .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'tr'));

/** 08.00–22.00 (22.00 hariç) arasında ilk uygun turda, her eşik için bir kez. */
export function dueReminders(tasks: Task[], now: Date, sent: SentMap): Array<{ key: string; body: string }> {
  if (now.getHours() < 8 || now.getHours() >= 22) return [];
  const today = toDateStr(now);
  return pendingDeadlines(tasks).flatMap(t => {
    const days = daysLeft(t.date, today), key = `deadline:${t.id}:${t.date}:${days}`;
    return [7, 3, 1, 0].includes(days) && !(key in sent) ? [{ key, body: `${t.title}: ${deadlineLabel(days)}.` }] : [];
  });
}
