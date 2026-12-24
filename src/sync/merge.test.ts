import { describe, expect, it } from 'vitest';
import { editTasks, taskEdits, mergeMaps, mergeTasks, stampValue, unstamp, validValue, PORTABLE, SYNC_KEYS } from './merge';
import { setCompletion } from '../lib/evening';
import { DEFAULT_SETTINGS, type Task } from '../lib/types';
const day = '2026-12-16';
const task = (p: Partial<Task> = {}): Task => ({ id: 'synthetic', title: 'Kitap', date: day, repeat: { kind: 'daily' }, remind: [], done: {}, ...p });

describe('task reconciliation', () => {
  it('migrates old timestamps to zero without changing content', () => {
    expect(mergeTasks([task()], [])[0]).toEqual({ ...task(), updatedAt: 0 });
    expect(editTasks([task()], [{ ...task(), updatedAt: 0 }], 99)[0].updatedAt).toBe(0);
  });
  it('merges edits by id, keeping the newer edit and other tasks', () => {
    const a = task({ title: 'Eski', updatedAt: 1 }), b = task({ title: 'Yeni', updatedAt: 2 });
    expect(mergeTasks([a], [b, task({ id: 'other' })]).map(t => t.title)).toContain('Yeni');
    expect(mergeTasks([a], [b])).toEqual(mergeTasks([b], [a]));
  });
  it('unions legacy completion dates', () => {
    const merged = mergeTasks([task({ done: { [day]: day } })], [task({ done: { '2026-12-15': day } })]);
    expect(merged[0].done).toEqual({ [day]: day, '2026-12-15': day });
  });
  it('a later untick wins while another day remains checked', () => {
    const a = task({ updatedAt: 2, done: { [day]: day, '2026-12-15': day }, doneAt: { [day]: 2 } });
    const b = task({ updatedAt: 3, doneAt: { [day]: 3 } });
    expect(mergeTasks([a], [b])[0].done).toEqual({ '2026-12-15': day });
  });
  it('stamps creation, editing, completion and unticking', () => {
    const a = editTasks([], [task()], 10)[0];
    expect(a.updatedAt).toBe(10);
    const b = editTasks([a], [{ ...a, done: { [day]: day } }], 20)[0];
    expect(b.doneAt?.[day]).toBe(20);
    const c = editTasks([b], [{ ...b, done: {} }], 30)[0];
    expect(c.doneAt?.[day]).toBe(30);
    expect(mergeTasks([b], [c])[0].done).toEqual({});
  });
  it('retains deletion across stale edits and expires after 30 days', () => {
    const now = 40 * 86400000, a = task({ updatedAt: now - 1 });
    const deleted = editTasks([a], taskEdits([a], []), now)[0];
    expect(deleted.deleted).toBe(true);
    expect(mergeTasks([a], [deleted], now)[0].deleted).toBe(true);
    expect(mergeTasks([deleted], [], now + 30 * 86400000 + 1)).toEqual([]);
  });
  it('converges on identical timestamps and is idempotent', () => {
    const a = task({ title: 'A', updatedAt: 7 }), b = task({ title: 'B', updatedAt: 7 });
    const merged = mergeTasks([a], [b]);
    expect(merged).toEqual(mergeTasks([b], [a]));
    expect(mergeTasks(merged, merged)).toEqual(merged);
  });
});
describe('stamped portable records', () => {
  it('does not turn untouched default debt counters into newer edits', () => {
    const initial = stampValue('kaza', {});
    const edited = stampValue('kaza', { fajr: 1 }, initial, 20);
    expect(edited.fajr).toEqual({ v: 1, t: 20 });
    expect(edited.dhuhr).toEqual({ v: 0, t: 0 });
    expect(mergeMaps(edited, { dhuhr: { v: 4, t: 10 } }).dhuhr.v).toBe(4);
  });
  it('merges separate dates and later reset/untick records', () => {
    const a = { [day]: { v: 3, t: 10 } }, b = { [day]: { v: 0, t: 20 }, '2026-12-15': { v: 5, t: 5 } };
    expect(mergeMaps(a, b)).toEqual(b);
    expect(mergeMaps(b, a)).toEqual(b);
    expect(unstamp('prayerDone', { [day + ':fajr']: { v: null, t: 20 } })).toEqual({});
  });
  it('stamps only changed keys and preserves tombstones on repeat writes', () => {
    const a = stampValue('water', { [day]: 1, '2026-12-15': 2 }, {}, 10);
    const b = stampValue('water', { [day]: 1 }, a, 20);
    expect(b[day].t).toBe(10);
    expect(b['2026-12-15']).toEqual({ v: null, t: 20 });
    expect(stampValue('water', { [day]: 1 }, b, 30)).toEqual(b);
  });
  it('never exports local settings, history, positions or tokens', () => {
    const wire = stampValue('settings', { ...DEFAULT_SETTINGS, autostart: true, secret: 'synthetic' });
    expect(Object.keys(wire)).toHaveLength(PORTABLE.length);
    expect(wire).not.toHaveProperty('autostart');
    expect(wire).not.toHaveProperty('secret');
    expect(validValue('settings', wire)).toBe(true);
  });
  it('merges special days by id including removals', () => {
    const s = { id: 'a', name: 'Sentetik', month: 2, day: 29, kind: 'dogum' };
    const a = stampValue('specialDays', [s], {}, 10);
    const b = stampValue('specialDays', [], a, 20);
    expect(unstamp('specialDays', mergeMaps(a, b))).toEqual([]);
  });
  it.each([
    ['tasks', [task({ updatedAt: -1 })]], ['tasks', [{ ...task(), repeat: { kind: 'unsafe' } }]],
    ['tasks', [{ ...task(), doneAt: { invalid: 2 } }]], ['tasks', [task(), task()]],
    ['settings', { autostart: { v: true, t: 1 } }], ['settings', { waterGoal: { v: 0, t: 1 } }],
    ['water', { [day]: { v: 'many', t: 1 } }], ['focusLog', { [day]: { v: 1441, t: 1 } }],
    ['kaza', { sunrise: { v: 1, t: 1 } }], ['prayerDone', { [day + ':fajr']: { v: false, t: 1 } }],
    ['kazaLogged', { [day + ':asr']: { v: true, t: -1 } }],
  ] as const)('rejects invalid %s payload', (key, value) => expect(validValue(key, value)).toBe(false));
});

describe('deadline, evening and partial sync', () => {
  it('accepts optional deadlines only for one-off tasks', () => {
    expect(validValue('tasks', [task({ deadline: true, repeat: { kind: 'none' } })])).toBe(true);
    expect(validValue('tasks', [task({ deadline: true })])).toBe(false);
    expect(validValue('tasks', [{ ...task(), deadline: false }])).toBe(false);
  });
  it('accepts monthly repeat and valid skip; rejects malformed skip', () => {
    expect(validValue('tasks', [task({ repeat: { kind: 'monthly' } })])).toBe(true);
    expect(validValue('tasks', [task({ repeat: { kind: 'monthly' }, deadline: true })])).toBe(false);
    expect(validValue('tasks', [task({ skip: { [day]: true } })])).toBe(true);
    expect(validValue('tasks', [task({ skip: {} })])).toBe(true);
    expect(validValue('tasks', [{ ...task(), skip: { '2026-13-40': true } }])).toBe(false);
    expect(validValue('tasks', [{ ...task(), skip: { invalid: true } }])).toBe(false);
    expect(validValue('tasks', [{ ...task(), skip: { [day]: false } }])).toBe(false);
    expect(validValue('tasks', [{ ...task(), skip: { [day]: 1 } }])).toBe(false);
    expect(validValue('tasks', [{ ...task(), skip: [] }])).toBe(false);
    expect(validValue('tasks', [{ ...task(), skip: null }])).toBe(false);
  });
  it('validates and round-trips evening records with per-date stamps and removal', () => {
    expect(SYNC_KEYS).toContain('evening');
    const a = stampValue('evening', { [day]: { energy: 2, note: 'Sentetik.' } }, {}, 10);
    const b = stampValue('evening', { '2026-12-15': { prayers: 3 } }, {}, 20);
    const merged = mergeMaps(a, b);
    expect(validValue('evening', merged)).toBe(true);
    expect(unstamp('evening', merged)).toEqual({ [day]: { energy: 2, note: 'Sentetik.' }, '2026-12-15': { prayers: 3 } });
    expect(validValue('evening', { [day]: { v: { energy: 3 }, t: 1 } })).toBe(false);
    expect(validValue('evening', { invalid: { v: {}, t: 1 } })).toBe(false);
    expect(unstamp('evening', stampValue('evening', {}, a, 30))).toEqual({});
  });
  it('exports weekly goals inside settings, excluding device-only choices', () => {
    const wire = stampValue('settings', { ...DEFAULT_SETTINGS, weeklyGoals: { Kitap: 200 } }, {}, 10);
    expect(validValue('settings', wire)).toBe(true);
    expect(wire.weeklyGoals.v).toEqual({ Kitap: 200 });
    expect(validValue('settings', { weeklyGoals: { v: { Kitap: -1 }, t: 1 } })).toBe(false);
  });
  it('converges for partial → done → undone and preserves another day', () => {
    const initial = task({ partial: { '2026-12-15': '2026-12-15' } });
    const partial = editTasks([initial], [setCompletion(initial, day, 'partial')], 10)[0];
    const done = editTasks([partial], [setCompletion(partial, day, 'done')], 20)[0];
    const undone = editTasks([done], [setCompletion(done, day, 'none')], 30)[0];
    expect(partial.doneAt?.[day]).toBe(10);
    for (const [a, b] of [[partial, done], [done, partial]]) {
      const merged = mergeTasks([a], [b])[0];
      expect(merged.done[day]).toBe(day);
      expect(merged.partial).toEqual({ '2026-12-15': '2026-12-15' });
    }
    expect(mergeTasks([partial, done], [undone])[0]).toEqual(mergeTasks([undone], [done, partial])[0]);
    expect(mergeTasks([partial], [undone])[0].partial).toEqual({ '2026-12-15': '2026-12-15' });
    expect(validValue('tasks', [partial])).toBe(true);
    expect(validValue('tasks', [{ ...partial, partial: { invalid: day } }])).toBe(false);
  });
});


describe('clock skew bounds', () => {
  it('keeps future task stamps stable; a later logical edit keeps winning as time passes', () => {
    const now = 1000000, future = now + 86400000;
    const merged = mergeTasks([], [task({ updatedAt: future, done: { [day]: day }, doneAt: { [day]: future } })], now)[0];
    expect(merged.updatedAt).toBe(future);
    const edit = editTasks([merged], [{ ...merged, title: 'A' }], future + 1);
    for (const later of [now, now + 1000, now + 3600000]) expect(mergeTasks(edit, [task({ title: 'Z', updatedAt: future })], later)[0].title).toBe('A');
  });
  it('keeps future map stamps stable; a corrected-clock edit after them converges', () => {
    const now = 1000000;
    const merged = mergeMaps({}, { [day]: { v: 1, t: now + 86400000 } }, now);
    expect(merged[day].t).toBe(now + 86400000);
    const edit = { [day]: { v: 2, t: merged[day].t + 1 } };
    for (const later of [now + 1, now + 1000, now + 3600000]) expect(mergeMaps(edit, merged, later)[day].v).toBe(2);
  });
  it('preserves untouched task identities and explicit removals only', () => {
    const before = [task(), task({ id: 'fresh', updatedAt: 5 })];
    const edited = editTasks(before, [{ ...task(), title: 'edit' }], 10);
    expect(edited.find(t => t.id === 'fresh')).toEqual(before[1]);
    expect(edited.find(t => t.id === 'synthetic')!.updatedAt).toBe(10);
  });
});

describe('defter eşitlemesi', () => {
  it('iki cihazın ayrı kayıtları birleşir, silme geri gelmez', () => {
    const phone = stampValue('defter', { 'hd:a:2026-12-22': true, 'n:x': { text: 'a', at: 1 } }, {}, 10);
    const desk = stampValue('defter', { 'z:salavat:2026-12-22': 5 }, stampValue('defter', { 'n:x': { text: 'a', at: 1 } }, {}, 10), 20);
    const merged = mergeMaps(phone, desk);
    expect(validValue('defter', merged)).toBe(true);
    expect(unstamp('defter', merged)).toEqual({ 'hd:a:2026-12-22': true, 'z:salavat:2026-12-22': 5 });
    expect(validValue('defter', { başka: { v: 1, t: 1 } })).toBe(false);
  });
});
