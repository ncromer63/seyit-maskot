import { dayName, dayOfWeek } from './dates';
import type { Repeat } from './types';

export function repeatLabel(r: Repeat): string {
  switch (r.kind) {
    case 'none':
      return '';
    case 'daily':
      return 'her gün';
    case 'weekdays':
      return 'hafta içi';
    case 'weekly':
      return [...r.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(dayName).join(' ');
    case 'monthly':
      return 'her ay';
  }
}

/** "2026-12-15" -> "15.12 Sal" */
export function shortDate(date: string): string {
  const [, m, d] = date.split('-');
  return `${d}.${m} ${dayName(dayOfWeek(date))}`;
}
