import { atTime, prayerAt } from './dates';
import { summaryGreeting, type DayPart } from './greeting';
import { isDone, isStopped, tasksForDate } from './recurrence';
import { PRAYER_LABELS, PRAYER_ORDER, type DayTimes, type PrayerName, type SentMap, type Settings, type Task } from './types';

export const STALE_MS = 5 * 60_000;
export const MISSED_MAX_MS = 6 * 3600_000;
export const SENT_KEEP_MS = 3 * 24 * 3600_000;

export interface Candidate {
  key: string;
  at: Date;
  title: string;
  body: string;
}

export const prayerKey = (date: string, name: PrayerName, offset: 0 | 10 | 30): string =>
  `prayer:${date}:${name}:${offset}`;
export const taskKey = (id: string, date: string, offset: number): string =>
  `task:${id}:${date}:${offset}`;
export const dailyKey = (date: string): string => `daily:${date}`;

/** Güne ait tüm olası bildirimler (henüz zamanı gelmemiş / gelmiş ayrımı yapmaz). */
export function buildCandidates(input: {
  date: string;
  times: DayTimes | undefined;
  tasks: Task[];
  settings: Settings;
}): Candidate[] {
  const { date, times, tasks, settings } = input;
  const out: Candidate[] = [];

  if (times) {
    for (const name of PRAYER_ORDER) {
      if (name === 'sunrise' && !settings.sunriseNotify) continue;
      const label = PRAYER_LABELS[name];
      const time = times[name];
      const at = prayerAt(date, time);
      if (settings.prayerBefore30 && name !== 'sunrise') {
        out.push({
          key: prayerKey(date, name, 10),
          at: new Date(at.getTime() - 10 * 60_000),
          title: 'Seyit',
          body: `${label} vaktine 10 dakika var, abdest tazeleyelim mi?`,
        });
      }
      if (settings.prayerBefore30) {
        out.push({
          key: prayerKey(date, name, 30),
          at: new Date(at.getTime() - 30 * 60_000),
          title: 'Seyit',
          body: `${label} vaktine 30 dakika kaldı (${time})`,
        });
      }
      if (settings.prayerAtTime) {
        out.push({
          key: prayerKey(date, name, 0),
          at,
          title: 'Seyit',
          body: name === 'sunrise' ? `Güneş vakti girdi (${time}).` : `${label} vakti girdi. Haydi namaza!`,
        });
      }
    }
  }

  for (const task of tasksForDate(tasks, date)) {
    if (!task.time || isDone(task, date) || isStopped(task, date)) continue;
    const base = atTime(date, task.time).getTime();
    for (const offset of task.remind) {
      out.push({
        key: taskKey(task.id, date, offset),
        at: new Date(base - offset * 60_000),
        title: 'Seyit',
        body: `Hatırlatma: ${task.title} (${task.time})`,
      });
    }
  }
  return out;
}

/** Zamanı gelmiş, daha önce gönderilmemiş ve 5 dk'dan eski olmayan bildirimler. */
export function dueCandidates(cands: Candidate[], now: Date, sent: SentMap, staleMs = STALE_MS): Candidate[] {
  const t = now.getTime();
  return cands
    .filter((c) => {
      const age = t - c.at.getTime();
      return age >= 0 && age <= staleMs && !(c.key in sent);
    })
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

export function pruneSent(sent: SentMap, now: Date, keepMs = SENT_KEEP_MS): SentMap {
  const out: SentMap = {};
  for (const [k, v] of Object.entries(sent)) if (now.getTime() - v <= keepMs) out[k] = v;
  return out;
}

/** Günaydın özeti metni. `nextLine` örn. "İkindi 15:12". */
export function dailySummaryText(tasksToday: Task[], nextLine?: string, part: DayPart = 'sabah', who?: string): string {
  const hello = summaryGreeting(part, who);
  const head =
    tasksToday.length === 0
      ? `${hello} Bugün için işiniz görünmüyor.`
      : `${hello} Bugün ${tasksToday.length} işiniz var: ${tasksToday.map((t) => t.title).join(', ')}.`;
  return nextLine ? `${head} Sıradaki vakit: ${nextLine}.` : head;
}

/** Uyku vb. sebeple son hatırlatması 5 dk'dan fazla, en çok 6 saat önce kaçırılmış bugünkü vazifeler. */
export function missedTasks(tasks: Task[], date: string, now: Date, sent: SentMap): Array<{ task: Task; keys: string[] }> {
  const t = now.getTime();
  const out: Array<{ task: Task; keys: string[] }> = [];
  for (const task of tasksForDate(tasks, date)) {
    if (!task.time || task.remind.length === 0 || isDone(task, date) || task.partial?.[date]) continue;
    const minOffset = Math.min(...task.remind);
    if (taskKey(task.id, date, minOffset) in sent) continue;
    const lastAt = atTime(date, task.time).getTime() - minOffset * 60_000;
    const age = t - lastAt;
    if (!(age > STALE_MS && age <= MISSED_MAX_MS)) continue; // bozuk saat (NaN) da elenir
    if ((task.updatedAt ?? 0) > lastAt) continue;
    out.push({ task, keys: task.remind.map((offset) => taskKey(task.id, date, offset)) });
  }
  return out;
}

/** Kaçan vazifeler için tek özet cümle (en çok 3 ad; saat noktalı). */
export function missedText(tasks: Task[]): string {
  if (tasks.length === 0) return '';
  const item = (t: Task): string => (t.time ? `${t.title} (${t.time.replace(':', '.')})` : t.title);
  if (tasks.length === 1) return `Siz yokken vakti geçti: ${item(tasks[0])}.`;
  const shown = tasks.slice(0, 3).map(item).join(', ');
  const extra = tasks.length - 3;
  const tail = extra > 0 ? ` ve ${extra} vazife daha` : '';
  return `Siz yokken ${tasks.length} vazifenin vakti geçti: ${shown}${tail}.`;
}
