import { describe, expect, it } from 'vitest';
import { DEFAULT_GOALS, goalTargets, goalTrend, validGoals, weeklyGoals, taskMinutes } from './goals';
import type { Task } from './types';
const date = '2026-12-14';
const task = (extra: Partial<Task> = {}): Task => ({ id: 'synthetic', title: 'Üniversite', date, time: '10:00', endTime: '11:00', repeat: { kind: 'daily' }, done: {}, remind: [], ...extra });
describe('haftalık hedefler', () => {
  it('uses document defaults and user overrides, including zero', () => {
    expect(DEFAULT_GOALS['Üniversite']).toBe(540); expect(DEFAULT_GOALS['Ağırlık']).toBe(140);
    expect(goalTargets({ Kitap: 0 }).Kitap).toBe(0);
    expect(validGoals({ Kitap: 20 })).toBe(true);
  });
  it.each([{ Other: 1 }, { Kitap: -1 }, { Kitap: Infinity }, { Kitap: 1.5 }, { Kitap: 10081 }, []])('rejects invalid goals %j', x => expect(validGoals(x)).toBe(false));
  it('counts complete and partial durations once and leaves unfilled days empty', () => {
    const t = task({ done: { [date]: date }, partial: { '2026-12-15': '2026-12-15' } });
    const result = weeklyGoals([t, task({ id: 'deleted', deleted: true, done: { [date]: date } })], {}, date);
    expect(result.rows.find(r => r.area === 'Üniversite')?.actual).toBe(90);
    expect(result.rows.find(r => r.area === 'Kitap')?.actual).toBe(0);
  });
  it('includes both device focus logs as unallocated time without double counting task duration', () => {
    const result = weeklyGoals([task({ done: { [date]: date } })], { [date]: 50, '2026-12-21': 90 }, date);
    expect(result.focusMinutes).toBe(50);
    expect(result.rows.find(r => r.area === 'Üniversite')?.actual).toBe(60);
  });
  it('uses explicit end, next start and note durations; never assumes untimed work', () => {
    expect(taskMinutes(task(), [])).toBe(60);
    const t = task({ endTime: undefined });
    expect(taskMinutes(t, [t, task({ id: 'next', time: '10:45' })])).toBe(45);
    expect(taskMinutes(task({ time: undefined, endTime: undefined, note: '20 dk.' }), [])).toBe(20);
    expect(taskMinutes(task({ time: undefined, endTime: undefined }), [])).toBe(0);
  });
  it('reports improvement and bottleneck without suggesting plan changes', () => {
    const current = weeklyGoals([task({ done: { [date]: date } })], {}, date);
    const previous = weeklyGoals([], {}, '2026-12-07');
    expect(goalTrend(current, previous)).toContain('Üniversite alanında ilerleme var');
    expect(goalTrend(current, previous)).toContain('en az süre');
  });
});
