import { describe, expect, it } from 'vitest';
import { mergeTasks, validValue } from '../sync/merge';
import { liveSteps, removeStep, setStep, stepIsDone } from './steps';
import type { Task } from './types';

const D = '2026-12-22';
const base: Task = { id: 'a', title: 'Ödev', date: D, repeat: { kind: 'none' }, remind: [], done: {}, updatedAt: 1, steps: [{ id: 'x', t: 'X' }, { id: 'y', t: 'Y' }] };
describe('alt adımların eşlenmesi', () => {
  it('iki cihazda ayrı işaretlenen adımların ikisi de kalır', () => {
    const pc = { ...setStep(base, D, 'x', true, 100), updatedAt: 100 }, phone = { ...setStep(base, D, 'y', true, 200), updatedAt: 200 };
    const m = mergeTasks([pc], [phone])[0];
    expect([stepIsDone(m, D, 'x'), stepIsDone(m, D, 'y')]).toEqual([true, true]);
    expect(mergeTasks([phone], [pc])[0]).toEqual(m);
    expect(validValue('tasks', [m])).toBe(true);
  });
  it('sonra geri alınan işaret geri gelmez', () => {
    const on = setStep(base, D, 'x', true, 100), off = setStep(on, D, 'x', false, 50); // saat geride olsa da sıra korunur
    expect(stepIsDone(mergeTasks([{ ...on, updatedAt: 300 }], [off])[0], D, 'x')).toBe(false);
  });
  it('eklenen adım korunur, silinen geri gelmez', () => {
    const added = { ...base, updatedAt: 5, steps: [...base.steps!, { id: 'z', t: 'Z' }] }, removed = { ...removeStep(base, 'x'), updatedAt: 9 };
    expect(liveSteps(mergeTasks([added], [removed])[0]).map((s) => s.id)).toEqual(['y', 'z']);
  });
});
