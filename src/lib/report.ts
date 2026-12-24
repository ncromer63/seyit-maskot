import { addDays, dayOfWeek } from './dates';
import { FARD, prayerDoneKey, type PrayerDone } from './prayerlog';
import { isDone, occursOn } from './recurrence';
import { weekScore, weekStart } from './score';
import type { Task } from './types';
import { weekWater } from './water';

const DAY_FULL = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
export const PRAYER_WEEK_TOTAL = FARD.length * 7;

export interface WeeklyReport {
  /** Haftalık puan (0-100); vazife yoksa null. */
  score: number | null;
  /** Vazife bitirme oranı (%); haftada hiç vazife yoksa null. */
  taskRate: number | null;
  tasksDone: number;
  tasksTotal: number;
  /** Haftada tiklenen vakit sayısı (35 üzerinden). */
  prayers: number;
  waterDrunk: number;
  waterTotal: number;
  /** En iyi gün (Pazartesi…Pazar); hiç iş yapılmadıysa null. */
  bestDay: string | null;
}

/** Günün puanı (0-1): vazife oranı (varsa), namaz tiki/5, su/hedef ortalaması. */
function dayPoints(tasks: Task[], date: string, done: PrayerDone, water: Record<string, number>, goal: number): number {
  const parts: number[] = [];
  const todays = tasks.filter((t) => occursOn(t, date));
  if (todays.length) parts.push(todays.filter((t) => isDone(t, date)).length / todays.length);
  parts.push(FARD.filter((n) => done[prayerDoneKey(date, n)]).length / FARD.length);
  if (goal > 0) parts.push(Math.min(water[date] ?? 0, goal) / goal);
  return parts.reduce((a, b) => a + b, 0) / parts.length;
}

/** Pazartesi'den `today`'e haftalık karne (hesap saftır; mevcut weekScore/weekWater kullanılır). */
export function weeklyReport(
  tasks: Task[], done: PrayerDone, water: Record<string, number>, goal: number, today: string,
): WeeklyReport {
  const ws = weekStart(today);
  let tasksDone = 0;
  let tasksTotal = 0;
  let prayers = 0;
  let best: { date: string; pts: number } | null = null;
  for (let i = 0; i < 7; i++) {
    const date = addDays(ws, i);
    prayers += FARD.filter((n) => done[prayerDoneKey(date, n)]).length;
    if (date > today) continue;
    for (const t of tasks) {
      if (!occursOn(t, date)) continue;
      tasksTotal++;
      if (isDone(t, date)) tasksDone++;
    }
    const pts = dayPoints(tasks, date, done, water, goal);
    if (pts > 0 && (!best || pts > best.pts)) best = { date, pts };
  }
  const w = weekWater(water, ws, today, goal);
  return {
    score: weekScore(tasks, ws, today),
    taskRate: tasksTotal ? Math.round((tasksDone / tasksTotal) * 100) : null,
    tasksDone, tasksTotal, prayers,
    waterDrunk: w.drunk, waterTotal: w.total,
    bestDay: best ? DAY_FULL[dayOfWeek(best.date)] : null,
  };
}

/** Puana göre hüküm; puan yoksa nötr söz. */
export function verdict(score: number | null, who = 'efendi'): string {
  if (score === null) return 'Bu hafta deftere pek bir şey yazılmamış.';
  if (score >= 85) return 'Tebrikler, maşallah!';
  if (score >= 60) return 'Fena değil, gayret!';
  return `Haftaya daha iyisi ${who}.`;
}

/** Balon ve bildirim metni. */
export function reportText(r: WeeklyReport, who = 'efendi'): string {
  const parts = [
    `Haftanın karnesi: ${r.score === null ? '—' : `${r.score}/100`}.`,
    r.taskRate === null ? null : `Vazife %${r.taskRate} (${r.tasksDone}/${r.tasksTotal}).`,
    `Namaz ${r.prayers}/${PRAYER_WEEK_TOTAL}.`,
    r.bestDay ? `En iyi gün: ${r.bestDay}.` : null,
    verdict(r.score, who),
  ];
  return parts.filter(Boolean).join(' ');
}

export const reportKey = (today: string): string => `karne:${weekStart(today)}`;

/** Pazar günü 19:00'dan sonra (haftada bir). */
export const karneDue = (now: Date): boolean => now.getDay() === 0 && now.getHours() >= 19;
