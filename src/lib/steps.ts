import { addDays } from './dates';
import type { Task } from './types';

type Step = NonNullable<Task['steps']>[number];
/** Silinen adım işaretiyle durur; böylece öbür cihazdan geri gelmez. */
export const liveSteps = (t: Task): Step[] => (t.steps ?? []).filter((s) => !s.del);
export const stepIsDone = (t: Task, date: string, id: string): boolean => (t.stepDone?.[`${date}:${id}`] ?? 0) > 0;
/** İşaret, zamanıyla saklanır: artı yapıldı, eksi geri alındı. */
export function setStep(t: Task, date: string, id: string, done: boolean, now = Date.now()): Task {
  const key = `${date}:${id}`, old = addDays(date, -90);
  const at = Math.max(now, Math.abs(t.stepDone?.[key] ?? 0) + 1);
  const kept = Object.fromEntries(Object.entries(t.stepDone ?? {}).filter(([k]) => k.slice(0, 10) >= old));
  return { ...t, stepDone: { ...kept, [key]: done ? at : -at } };
}
export const removeStep = (t: Task, id: string): Task => ({ ...t, steps: t.steps?.map((s) => (s.id === id ? { ...s, del: true as const } : s)) });

/** İki cihazın adımları birleşir: eklenenler korunur, silinen silinmiş kalır, her işarette en yenisi geçer. */
export function mergeSteps(winner: Task, other: Task): Pick<Task, 'steps' | 'stepDone'> {
  const out: Pick<Task, 'steps' | 'stepDone'> = {};
  if (winner.steps || other.steps) {
    const byId = new Map<string, Step>();
    for (const s of [...(winner.steps ?? []), ...(other.steps ?? [])]) {
      const prev = byId.get(s.id);
      byId.set(s.id, prev ? (s.del ? { ...prev, del: true } : prev) : s);
    }
    out.steps = [...byId.values()];
  }
  if (winner.stepDone || other.stepDone) {
    const marks: Record<string, number> = { ...winner.stepDone };
    for (const [k, v] of Object.entries(other.stepDone ?? {})) {
      const a = marks[k];
      if (a === undefined || Math.abs(v) > Math.abs(a) || (Math.abs(v) === Math.abs(a) && v > a)) marks[k] = v;
    }
    out.stepDone = marks;
  }
  return out;
}
