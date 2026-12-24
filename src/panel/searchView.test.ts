import { describe, expect, it } from 'vitest';
import { search } from './searchView';

describe('arama', () => {
  const tasks = [{ id: '1', title: 'İngilizce ÇALIŞMA', date: '2026-12-22', repeat: { kind: 'none' as const }, remind: [], done: {}, note: 'ünite 3' }, { id: '2', title: 'Silinen çalışma', deleted: true, date: '2026-12-22', repeat: { kind: 'none' as const }, remind: [], done: {} }];
  const run = (q: string): string[] => search(q, tasks, { 'n:x': { text: 'Işık hızı', at: 1 }, 'c:y': { q: 'light', a: 'ışık', box: 0, due: '2026-12-22' } }, () => undefined, () => undefined).map((h) => h.kind);
  it('Türkçe harf ve büyük küçük fark etmez, silinen gelmez', () => {
    expect(run('ingilizce calisma')).toEqual(['Vazife']);
    expect(run('ISIK')).toEqual(['Not', 'Kart']);
    expect(run('unite çalışma')).toEqual(['Vazife']);
    expect(run('  ')).toEqual([]);
  });
});
