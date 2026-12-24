import { addDays, dayOfWeek } from './dates';
import { isDone, occursOn } from './recurrence';
import type { Task } from './types';

export type Mood = 'happy' | 'normal' | 'sad';

/** Verilen günün haftasının Pazartesi'si. */
export function weekStart(date: string): string {
  return addDays(date, -((dayOfWeek(date) + 6) % 7));
}

/**
 * Hafta puanı (0-100) ya da kalem yoksa null.
 * Kalem = haftanın her görev-günü. Günü içinde tamamlanan 1, geç tamamlanan 0,5,
 * günü geçmiş yapılmamış 0. Bugün ve sonrası yapılmamışlar hesaba girmez.
 */
export function weekScore(tasks: Task[], weekStartDate: string, today: string): number | null {
  let total = 0;
  let count = 0;
  for (let i = 0; i < 7; i++) {
    const date = addDays(weekStartDate, i);
    for (const task of tasks) {
      if (!occursOn(task, date)) continue;
      if (isDone(task, date)) {
        total += task.done[date] <= date ? 1 : 0.5;
        count++;
      } else if (date < today) {
        count++;
      }
    }
  }
  return count === 0 ? null : Math.round((total / count) * 100);
}

export function moodFromScore(score: number | null): Mood {
  if (score === null) return 'normal';
  if (score >= 80) return 'happy';
  if (score >= 50) return 'normal';
  return 'sad';
}

/** Geçen haftaya göre fark metni: "+7", "-3", "0". */
export function scoreDelta(current: number | null, previous: number | null): string | null {
  if (current === null || previous === null) return null;
  const d = current - previous;
  return d > 0 ? `+${d}` : String(d);
}
