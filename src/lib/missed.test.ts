import { describe, expect, it } from 'vitest';
import {
  buildCandidates, dueCandidates, MISSED_MAX_MS, missedTasks, missedText, STALE_MS, taskKey,
} from './scheduler';
import { DEFAULT_SETTINGS, type Task } from './types';

const date = '2026-12-22';

const makeTask = (extra: Partial<Task> = {}): Task => ({
  id: 't1',
  title: 'Kitap',
  date,
  time: '14:00',
  repeat: { kind: 'none' },
  remind: [10, 0],
  done: {},
  ...extra,
});

describe('kaçan vazife hatırlatması', () => {
  it('STALE_MS ile MISSED_MAX_MS arasındaki kaçan vazifeyi tüm ofset anahtarlarıyla döndürür', () => {
    const t = makeTask({ remind: [30, 10, 0] });
    const at = new Date(2026, 11, 22, 14, 0).getTime();

    // Tam STALE_MS sınırında henüz kaçırılmış sayılmaz (dueCandidates kapsamındadır).
    expect(missedTasks([t], date, new Date(at + STALE_MS), {})).toEqual([]);
    const cands = buildCandidates({ date, times: undefined, tasks: [t], settings: DEFAULT_SETTINGS });
    expect(dueCandidates(cands, new Date(at + STALE_MS), {})).toHaveLength(1);

    // 1 ms sonrasında missedTasks yakalar; dueCandidates atar.
    const hit = missedTasks([t], date, new Date(at + STALE_MS + 1), {});
    expect(hit).toHaveLength(1);
    expect(hit[0].task.id).toBe('t1');
    expect(hit[0].keys).toEqual([taskKey('t1', date, 30), taskKey('t1', date, 10), taskKey('t1', date, 0)]);
    expect(dueCandidates(cands, new Date(at + STALE_MS + 1), {})).toEqual([]);

    // Tam MISSED_MAX_MS sınırında dahil, 1 ms sonrasında hariç.
    expect(missedTasks([t], date, new Date(at + MISSED_MAX_MS), {})).toHaveLength(1);
    expect(missedTasks([t], date, new Date(at + MISSED_MAX_MS + 1), {})).toEqual([]);
  });

  it('en küçük ofsete göre hesaplar ve gönderilmişse atlar', () => {
    const t = makeTask({ remind: [30, 10] }); // en son hatırlatma 13:50
    const now = new Date(2026, 11, 22, 13, 56);
    expect(missedTasks([t], date, now, {})).toHaveLength(1);

    // Önceki ofset (30) gönderilmiş ama en küçük ofset (10) gönderilmemişse yine yakalar.
    expect(missedTasks([t], date, now, { [taskKey('t1', date, 30)]: 1 })).toHaveLength(1);

    // En küçük ofset (10) gönderilmişse atlar.
    expect(missedTasks([t], date, now, { [taskKey('t1', date, 10)]: 1 })).toEqual([]);
  });

  it('saatsiz, hatırlatmasız, tamamlanmış, kısmi, silinmiş veya başka günün vazifelerini dışlar', () => {
    const now = new Date(2026, 11, 22, 14, 20);
    const list: Task[] = [
      makeTask({ id: 'no-time', time: undefined }),
      makeTask({ id: 'no-remind', remind: [] }),
      makeTask({ id: 'done', done: { [date]: date } }),
      makeTask({ id: 'partial', partial: { [date]: date } }),
      makeTask({ id: 'deleted', deleted: true }),
      makeTask({ id: 'other-day', date: '2026-12-23' }),
      makeTask({ id: 'daily-ok', date: '2026-12-01', repeat: { kind: 'daily' } }),
    ];
    expect(missedTasks(list, date, now, {}).map((m) => m.task.id)).toEqual(['daily-ok']);
  });

  it('hatırlatma anından sonra eklenmiş veya düzenlenmiş vazifeyi atlar', () => {
    const lastAt = new Date(2026, 11, 22, 14, 0).getTime();
    const now = new Date(2026, 11, 22, 14, 30);
    expect(missedTasks([makeTask({ updatedAt: lastAt + 1 })], date, now, {})).toEqual([]);
    expect(missedTasks([makeTask({ updatedAt: lastAt })], date, now, {})).toHaveLength(1);
    expect(missedTasks([makeTask({ updatedAt: undefined })], date, now, {})).toHaveLength(1);
  });

  it('tek ve çoklu özet metnini doğru biçimlendirir', () => {
    expect(missedText([])).toBe('');
    expect(missedText([makeTask({ title: 'Kitap', time: '14:00' })])).toBe('Siz yokken vakti geçti: Kitap (14.00).');
    expect(
      missedText([
        makeTask({ id: '1', title: 'A', time: '14:00' }),
        makeTask({ id: '2', title: 'B', time: '15:00' }),
      ]),
    ).toBe('Siz yokken 2 vazifenin vakti geçti: A (14.00), B (15.00).');
    expect(
      missedText([
        makeTask({ id: '1', title: 'A', time: '14:00' }),
        makeTask({ id: '2', title: 'B', time: '15:00' }),
        makeTask({ id: '3', title: 'C', time: '15:30' }),
        makeTask({ id: '4', title: 'D', time: '16:00' }),
        makeTask({ id: '5', title: 'E', time: '17:00' }),
      ]),
    ).toBe('Siz yokken 5 vazifenin vakti geçti: A (14.00), B (15.00), C (15.30) ve 2 vazife daha.');
  });
});
