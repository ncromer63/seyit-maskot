import { describe, expect, it } from 'vitest';
import { draftPatch, eveningDefaults, eveningReminder, setCompletion, validEvening } from './evening';
import type { Task } from './types';
const date = '2026-12-16';
const task: Task = { id: 'synthetic', title: 'Kitap', date, repeat: { kind: 'daily' }, done: {}, remind: [] };
describe('gün sonu', () => {
  it('keeps missing answers empty and accepts explicit zero', () => {
    expect(validEvening({})).toBe(true);
    expect(validEvening({ university: 0, prayers: 0, water: 0 })).toBe(true);
    expect(eveningDefaults(date, { [date + ':fajr']: true }, { [date]: 3 })).toEqual({ prayers: 1, water: 3 });
  });
  it.each([{ university: 3 }, { prayers: 6 }, { water: -1 }, { energy: null }, { bedtime: '25:00' }, { note: 'a'.repeat(2001) }, { unknown: 0 }, []])('rejects invalid answers %j', value => expect(validEvening(value)).toBe(false));
  it('accepts all optional fields and time values', () => expect(validEvening({ university: 2, cyber: 1, ai: 0, english: 2, projects: 4, sport: 4, book: 3, reels: 3, rested: 2, energy: 2, bedtime: '23:30', wakeTime: '07:00', note: 'Sentetik not.' })).toBe(true));
  it('reminds after 22:30 and isha only once until saved', () => {
    const isha = new Date(2026, 11, 16, 20);
    expect(eveningReminder(new Date(2026, 11, 16, 22, 29), isha, {}, {})).toBeNull();
    const now = new Date(2026, 11, 16, 22, 30);
    expect(eveningReminder(now, isha, {}, {})).toBe('evening:' + date);
    expect(eveningReminder(now, isha, {}, { ['evening:' + date]: 1 })).toBeNull();
    expect(eveningReminder(now, isha, { [date]: {} }, {})).toBeNull();
    expect(eveningReminder(now, undefined, {}, {})).toBeNull();
    expect(eveningReminder(now, new Date(2026, 11, 16, 23), {}, {})).toBeNull();
  });
  it('transitions partial → complete → undone without carrying to another day', () => {
    const partial = setCompletion(task, date, 'partial');
    expect(partial.partial?.[date]).toBe(date); expect(partial.done).toEqual({});
    const done = setCompletion(partial, date, 'done');
    expect(done.partial).toEqual({}); expect(done.done[date]).toBe(date);
    expect(setCompletion(done, date, 'none').done).toEqual({});
    expect(partial.partial?.['2026-12-17']).toBeUndefined(); expect(task.partial).toBeUndefined();
  });
});
describe('Kaydet taslağı', () => {
  it('starts clean, stages edits without changing persisted values and permits cancel', () => {
    const base = { district: '', waterGoal: 10 }, draft = { ...base };
    expect(draftPatch(base, draft)).toEqual({});
    draft.district = 'Sentetik'; draft.waterGoal = 8;
    expect(base).toEqual({ district: '', waterGoal: 10 });
    expect(draftPatch(base, draft)).toEqual(draft);
    expect(draftPatch(base, { ...base })).toEqual({});
  });
  it('saves only edited fields and preserves immediate checkbox / remote edits', () => {
    const base = { district: '', enabled: true, goal: { Book: 2 } };
    const draft = { ...base, district: 'Sentetik' };
    const latest = { ...base, enabled: false, goal: { Book: 3 } };
    expect({ ...latest, ...draftPatch(base, draft) }).toEqual({ ...latest, district: 'Sentetik' });
    expect(draftPatch(base, { ...base, goal: { Book: 4 } })).toEqual({ goal: { Book: 4 } });
  });
  it('represents clearing a saved optional answer as an explicit removal', () => {
    const base = { energy: 2, note: 'Sentetik.' };
    const patch = draftPatch<{ energy?: number; note?: string }>(base, { note: 'Sentetik.' });
    expect(Object.hasOwn(patch, 'energy')).toBe(true);
    expect(JSON.parse(JSON.stringify({ ...base, ...patch }))).toEqual({ note: 'Sentetik.' });
  });
});
