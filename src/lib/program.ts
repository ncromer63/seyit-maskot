import type { Repeat, Task } from './types';

export interface ProgramItem {
  title: string;
  time?: string;
  endTime?: string;
  repeat: Repeat;
  category: string;
  note?: string;
}

/** Program öğelerinden görevler üretir (başlangıç günü `today`); saatlilerde varsayılan hatırlatma: saatinde. */
export function programToTasks(items: ProgramItem[], today: string, newId: () => string): Task[] {
  return items.map((it) => ({
    id: newId(),
    title: it.title,
    date: today,
    time: it.time,
    endTime: it.endTime,
    category: it.category,
    note: it.note,
    source: 'program' as const,
    repeat: it.repeat,
    remind: it.time ? [0] : [],
    done: {},
  }));
}
