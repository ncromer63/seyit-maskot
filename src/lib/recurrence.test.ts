import { describe, expect, it } from 'vitest';
import { repeatLabel } from './format';
import { occursOn, tasksForDate } from './recurrence';
import type { Task } from './types';

const makeTask = (extra: Partial<Task> = {}): Task => ({
  id: 't1',
  title: 'Fatura',
  date: '2026-01-31',
  repeat: { kind: 'monthly' },
  remind: [],
  done: {},
  ...extra,
});

describe('aylık tekrar (monthly)', () => {
  it('normal günde her ay aynı günde görünür', () => {
    const t = makeTask({ date: '2026-01-15' });
    expect(occursOn(t, '2026-01-15')).toBe(true);
    expect(occursOn(t, '2026-02-15')).toBe(true);
    expect(occursOn(t, '2026-02-14')).toBe(false);
    expect(occursOn(t, '2026-02-28')).toBe(false);
    expect(occursOn(t, '2026-03-15')).toBe(true);
  });

  it('kısa aylarda ayın son gününe kısaltır (31 Ocak -> 28 Şubat, 30 Nisan)', () => {
    const t31 = makeTask({ date: '2026-01-31' });
    expect(occursOn(t31, '2026-01-31')).toBe(true);
    expect(occursOn(t31, '2026-02-27')).toBe(false);
    expect(occursOn(t31, '2026-02-28')).toBe(true);
    expect(occursOn(t31, '2026-03-30')).toBe(false);
    expect(occursOn(t31, '2026-03-31')).toBe(true);
    expect(occursOn(t31, '2026-04-29')).toBe(false);
    expect(occursOn(t31, '2026-04-30')).toBe(true);

    const t30 = makeTask({ date: '2026-01-30' });
    expect(occursOn(t30, '2026-02-28')).toBe(true);
    expect(occursOn(t30, '2026-03-30')).toBe(true);
    expect(occursOn(t30, '2026-04-30')).toBe(true);
  });

  it('artık yılda 29 Şubat’ı doğru hesaplar (2028-02-29)', () => {
    const t31 = makeTask({ date: '2028-01-31' });
    expect(occursOn(t31, '2028-02-28')).toBe(false);
    expect(occursOn(t31, '2028-02-29')).toBe(true);
    expect(occursOn(t31, '2028-03-31')).toBe(true);

    const t29 = makeTask({ date: '2028-02-29' });
    expect(occursOn(t29, '2028-02-29')).toBe(true);
    expect(occursOn(t29, '2028-03-29')).toBe(true);
    expect(occursOn(t29, '2029-02-27')).toBe(false);
    expect(occursOn(t29, '2029-02-28')).toBe(true);
  });

  it('başlangıç tarihinden önce görünmez', () => {
    const t = makeTask({ date: '2026-03-15' });
    expect(occursOn(t, '2026-02-15')).toBe(false);
    expect(occursOn(t, '2026-03-14')).toBe(false);
    expect(occursOn(t, '2026-03-15')).toBe(true);
  });

  it('tekrar etiketi "her ay"', () => {
    expect(repeatLabel({ kind: 'monthly' })).toBe('her ay');
  });
});

describe('atlanan günler (skip)', () => {
  it('atlanan günde false, diğer günlerde true döner', () => {
    const daily = makeTask({ date: '2026-12-10', repeat: { kind: 'daily' }, skip: { '2026-12-16': true } });
    expect(occursOn(daily, '2026-12-16')).toBe(false);
    expect(occursOn(daily, '2026-12-17')).toBe(true);

    const weekly = makeTask({ date: '2026-12-10', repeat: { kind: 'weekly', days: [3] }, skip: { '2026-12-16': true } });
    expect(occursOn(weekly, '2026-12-16')).toBe(false);
    expect(occursOn(weekly, '2026-12-23')).toBe(true);

    const monthly = makeTask({ date: '2026-01-31', repeat: { kind: 'monthly' }, skip: { '2026-02-28': true } });
    expect(occursOn(monthly, '2026-02-28')).toBe(false);
    expect(occursOn(monthly, '2026-03-31')).toBe(true);
  });

  it('tasksForDate atlanan vazifeyi o gün listeden çıkarır', () => {
    const a = makeTask({ id: 'a', date: '2026-12-10', repeat: { kind: 'daily' }, skip: { '2026-12-16': true } });
    const b = makeTask({ id: 'b', date: '2026-12-10', repeat: { kind: 'daily' } });
    expect(tasksForDate([a, b], '2026-12-16').map((t) => t.id)).toEqual(['b']);
    expect(tasksForDate([a, b], '2026-12-17').map((t) => t.id)).toEqual(['a', 'b']);
  });
});
