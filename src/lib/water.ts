import { addDays } from './dates';
import { atTime } from './dates';
import type { Candidate } from './scheduler';

const toMin = (t: string): number => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
const toHHMM = (min: number): string => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** start..end arasına `count` hatırlatmayı eşit yayar (uçlar dahil): 07:30, 22:30, 10 -> 100 dk arayla. */
export function waterSchedule(start: string, end: string, count: number): string[] {
  if (count <= 0) return [];
  if (count === 1) return [start];
  const s = toMin(start);
  const step = (toMin(end) - s) / (count - 1);
  return Array.from({ length: count }, (_, i) => toHHMM(Math.round(s + step * i)));
}

export const waterKey = (date: string, i: number): string => `water:${date}:${i}`;

export const WATER_START = '07:30';
export const WATER_END = '22:30';

export function waterCandidates(date: string, count: number): Candidate[] {
  return waterSchedule(WATER_START, WATER_END, count).map((time, i) => ({
    key: waterKey(date, i),
    at: atTime(date, time),
    title: 'Seyit',
    body: `Su vakti! (${i + 1}/${count} bardak)`,
  }));
}

/** Haftalık su: Pazartesi'den bugüne içilen / (geçen gün sayısı x hedef). */
export function weekWater(water: Record<string, number>, weekStartDate: string, today: string, goal: number): { drunk: number; total: number } {
  let drunk = 0;
  let days = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(weekStartDate, i);
    if (d > today) break;
    days++;
    drunk += water[d] ?? 0;
  }
  return { drunk, total: days * goal };
}
