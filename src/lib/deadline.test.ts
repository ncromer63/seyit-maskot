import { describe, expect, it } from 'vitest';
import { daysLeft, deadlineLabel, dueReminders, pendingDeadlines } from './deadline';
import type { Task } from './types';
const task = (extra: Partial<Task> = {}): Task => ({ id: 'synthetic', title: 'Proje raporu', date: '2026-12-23', repeat: { kind: 'none' }, remind: [], done: {}, deadline: true, ...extra });
describe('son teslim', () => {
  it.each([[5, '5 gün kaldı'], [1, 'Yarın'], [0, 'Bugün son gün'], [-2, '2 gün geçti']])('labels %s', (n, label) => expect(deadlineLabel(n as number)).toBe(label));
  it.each([['2027-01-01', '2026-12-31', 1], ['2028-03-01', '2028-02-28', 2], ['2026-10-26', '2026-10-25', 1], ['2026-12-14', '2026-12-16', -2]])('calendar difference %s', (date, today, n) => expect(daysLeft(date as string, today as string)).toBe(n));
  it('orders pending dates and excludes done, deleted and repeating tasks', () => {
    expect(pendingDeadlines([task(), task({ id: 'first', date: '2026-12-18' }), task({ id: 'done', done: { '2026-12-23': '2026-12-16' } }), task({ deleted: true }), task({ repeat: { kind: 'daily' } })]).map(t => t.id)).toEqual(['first', 'synthetic']);
  });
  it.each([7, 3, 1, 0])('reminds once at %s days', n => {
    const now = new Date(2026, 11, 23 - n, 9);
    const due = dueReminders([task()], now, {});
    expect(due).toHaveLength(1);
    expect(dueReminders([task()], now, { [due[0].key]: now.getTime() })).toEqual([]);
  });
  it('reminds through 21:59 and skips other days, early morning and 22:00+', () => {
    expect(dueReminders([task()], new Date(2026, 11, 16, 12, 0), {})).toHaveLength(1);
    expect(dueReminders([task()], new Date(2026, 11, 16, 21, 59), {})).toHaveLength(1);
    for (const now of [new Date(2026, 11, 18, 9), new Date(2026, 11, 16, 7, 59), new Date(2026, 11, 16, 22, 0)]) expect(dueReminders([task()], now, {})).toEqual([]);
  });
});
