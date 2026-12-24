import { addDays } from '../lib/dates';
import { isEnded } from '../lib/areas';
import { compareTasks, isClosed } from '../lib/recurrence';
import { weekStart } from '../lib/score';
import type { DayTimes, Task } from '../lib/types';

/** Gün sekmeleri: 'all' = "Bugün" (yalnız bugünün vazifeleri), 1..6 ve 0 = hafta günü, 'week' = haftalık plan. */
export type DayTab = 'all' | 'week' | 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** Pazartesi'den Pazar'a; etiketler kullanıcı isteğine göre. */
export const DAY_TABS: ReadonlyArray<{ id: DayTab; label: string }> = [
  { id: 'all', label: 'Bugün' },
  { id: 1, label: 'Pzt' },
  { id: 2, label: 'Salı' },
  { id: 3, label: 'Çrş' },
  { id: 4, label: 'Prş' },
  { id: 5, label: 'Cuma' },
  { id: 6, label: 'Cmt' },
  { id: 0, label: 'Pzr' },
  { id: 'week', label: 'Haftalık' },
];

/** Bu haftadaki (Pzt başlangıçlı) hafta gününün tarihi. `dow`: 0 = Pazar ... 6 = Cumartesi. */
export function dateForWeekday(today: string, dow: number): string {
  return addDays(weekStart(today), (dow + 6) % 7);
}

/** Sekme klavye gezintisi: ok tuşları, Home/End; çevrel. Geçersiz tuşta null. */
export function nextTabIndex(index: number, key: string, count: number): number | null {
  if (key === 'ArrowRight') return (index + 1) % count;
  if (key === 'ArrowLeft') return (index - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

export interface WeeklyPlan {
  /** Her gün + hafta içi (tür `weekdays`) olanlar, saate göre. */
  daily: Task[];
  /** Pazartesi'den Pazar'a; her grupta o günün haftalık vazifeleri, saate göre. */
  days: Array<{ dow: number; tasks: Task[] }>;
  /** Aylık tekrarlı vazifeler; ayın gününe, sonra saate göre. */
  monthly: Task[];
  /** Tekrarsız, bugün ve sonrası; tarihe sonra saate göre. */
  once: Task[];
}

/** Haftalık planı gruplar. Birden çok güne yayılan haftalık vazife her günün grubunda görünür. */
export function groupWeekly(all: Task[], today: string): WeeklyPlan {
  const tasks = all.filter((t) => !isClosed(t) && !isEnded(t, today));
  const daily = tasks.filter((t) => t.repeat.kind === 'daily' || t.repeat.kind === 'weekdays').sort(compareTasks);
  const days = [1, 2, 3, 4, 5, 6, 0].map((dow) => ({
    dow,
    tasks: tasks.filter((t) => t.repeat.kind === 'weekly' && t.repeat.days.includes(dow)).sort(compareTasks),
  }));
  const monthly = tasks
    .filter((t) => t.repeat.kind === 'monthly')
    .sort((a, b) => Number(a.date.slice(8, 10)) - Number(b.date.slice(8, 10)) || compareTasks(a, b));
  const once = tasks
    .filter((t) => t.repeat.kind === 'none' && t.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || compareTasks(a, b));
  return { daily, days, monthly, once };
}

/** Vakit bantları: Bugün listesi saate göre bu başlıklar altında gruplanır. */
export type BandId = 'sabah' | 'ogle' | 'ikindi' | 'aksam' | 'gece' | 'saatsiz';

export const BANDS: ReadonlyArray<{ id: BandId; label: string }> = [
  { id: 'sabah', label: 'Sabah' },
  { id: 'ogle', label: 'Öğle' },
  { id: 'ikindi', label: 'İkindi' },
  { id: 'aksam', label: 'Akşam' },
  { id: 'gece', label: 'Yatsı' },
  { id: 'saatsiz', label: 'Saatsiz' },
];

/** Vakitler bilinmiyorken kullanılan yaklaşık sınırlar. */
const DEFAULT_LIMITS: Pick<DayTimes, 'dhuhr' | 'asr' | 'maghrib' | 'isha'> = { dhuhr: '12:00', asr: '15:00', maghrib: '18:00', isha: '21:00' };

/** "HH:MM" -> o günün ezan saatlerine göre bant; saat yok/geçersizse Saatsiz. */
export function vakitBand(time: string | undefined, times: Pick<DayTimes, 'dhuhr' | 'asr' | 'maghrib' | 'isha'> = DEFAULT_LIMITS): BandId {
  const m = time ? /^(\d{1,2}):(\d{2})$/.exec(time) : null;
  if (!m) return 'saatsiz';
  const t = `${m[1].padStart(2, '0')}:${m[2]}`;
  if (t < times.dhuhr) return 'sabah';
  if (t < times.asr) return 'ogle';
  if (t < times.maghrib) return 'ikindi';
  if (t < times.isha) return 'aksam';
  return 'gece';
}

/** Vazifeleri bantlara ayırır; boş bantlar atlanır, bant içi sıra girişteki sıradır. */
export function groupByBand<T extends { time?: string }>(items: T[], times?: DayTimes): Array<{ id: BandId; label: string; items: T[] }> {
  return BANDS.map((b) => ({ ...b, items: items.filter((t) => vakitBand(t.time, times) === b.id) })).filter((g) => g.items.length > 0);
}
