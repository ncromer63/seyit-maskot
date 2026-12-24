import { matchActivity } from './activityWords';
import { atTime } from './dates';
import { isDone, tasksForDate } from './recurrence';
import type { Task } from './types';

export type Activity = 'sleep' | 'water' | 'stir' | 'chores' | 'walk' | 'dumbbell' | 'laptop' | 'book' | 'rest' | 'pray' | 'busy';

/** Görev başlığından etkinlik türü (anahtar kelime tablosu: activityWords.ts); eşleşme yoksa null. */
export function activityForTitle(title: string): Activity | null {
  return matchActivity(title);
}

/** Elle seçilebilen etkinlikler ("Seyit ne yapsın?"); 'auto' = başlıktan bul. */
export const ACT_CHOICES: ReadonlyArray<{ id: Task['act'] & string; label: string }> = [
  { id: 'auto', label: 'Otomatik' },
  { id: 'book', label: 'Kitap / ders' },
  { id: 'laptop', label: 'Bilgisayar' },
  { id: 'dumbbell', label: 'Spor' },
  { id: 'walk', label: 'Yürüyüş / koşu' },
  { id: 'stir', label: 'Yemek' },
  { id: 'chores', label: 'Ev işi' },
  { id: 'rest', label: 'Dinlenme' },
  { id: 'water', label: 'Su' },
  { id: 'pray', label: 'İbadet' },
  { id: 'busy', label: 'Sakin dur' },
];

/** Vazifenin etkinliği: elle seçim önce, sonra başlık tablosu, yoksa 'busy'. */
export const activityOf = (task: Task): Activity =>
  task.act && task.act !== 'auto' ? task.act : activityForTitle(task.title) ?? 'busy';

export interface CurrentActivity {
  task: Task;
  activity: Activity;
  /** Bitiş "HH:MM" (sonraki vazifenin başlangıcı ya da süre). */
  end: string;
}

export const DEFAULT_TASK_MIN = 60;

const toMin = (t: string): number => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

/**
 * Görevin bitiş saati ("HH:MM", aynı gün; gece yarısını aşarsa 23:59'a kısaltılır): önce endTime,
 * yoksa aynı günün bir sonraki saatli vazifesinin başlangıcı (dayTasks verilirse),
 * yoksa not içindeki süre ("Esnek · 45 dk"), yoksa 60 dk. Başlangıç saati yoksa null.
 */
export function taskEndTime(task: Task, dayTasks?: Task[]): string | null {
  if (!task.time) return null;
  if (task.endTime) return task.endTime;
  if (dayTasks) {
    const next = dayTasks
      .filter((t) => t !== task && t.id !== task.id && t.time && t.time > (task.time as string))
      .map((t) => t.time as string)
      .sort()[0];
    if (next) return next;
  }
  const m = /(\d{1,3})\s*dk/i.exec(task.note ?? '');
  const mins = m && Number(m[1]) > 0 ? Number(m[1]) : DEFAULT_TASK_MIN;
  const end = Math.min(toMin(task.time) + mins, 23 * 60 + 59);
  return `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
}

/** Şimdi saat aralığı süren (başlangıç <= şimdi < bitiş) ilk yapılmamış görev ve etkinliği. */
export function currentActivity(tasks: Task[], today: string, now: Date): CurrentActivity | null {
  const day = tasksForDate(tasks, today);
  for (const task of day) {
    const end = taskEndTime(task, day);
    if (!task.time || !end || isDone(task, today)) continue;
    if (atTime(today, task.time) <= now && now < atTime(today, end)) {
      // Tanınmayan saatli vazife de meşguliyettir: boşta hareket (esneme vb.) olmaz, sakin durur.
      return { task, activity: activityOf(task), end };
    }
  }
  return null;
}

/** "Şimdi: Siber güvenlik (16.00–16.50)" */
export const activityBalloon = (t: Task, end?: string): string =>
  `Şimdi: ${t.title} (${(t.time ?? '').replace(':', '.')}–${(end ?? taskEndTime(t) ?? '').replace(':', '.')})`;
