import { describe, expect, it } from 'vitest';
import { answerCard, dueCards, focusByTask, parseCards, parseMoney, spends, books, daysToFinish, habits, patchDefter, readTo, removal, streak, validDefter, validDefterEntry, zikirTotal, type Defter } from './defter';

const T = '2026-12-22';
const d: Defter = {
  'h:a': { name: 'Yürüyüş', since: '2026-12-01' }, 'hd:a:2026-12-21': true, 'hd:a:2026-12-20': true, 'hd:a:2026-12-18': true,
  'b:k': { title: 'Kitap', total: 100, page: 30 }, 'bp:k:2026-12-21': 14, 'n:x': { text: 'not', at: 1 }, 'z:salavat:2026-12-22': 33,
};
describe('defter', () => {
  it('geçerli kayıtları kabul, bozukları reddeder', () => {
    expect(validDefter(d)).toBe(true);
    for (const [k, v] of [['h:a', { name: ' ', since: T }], ['hd:a:2026-13-40', true], ['hd:a:2026-12-22', false], ['b:k', { title: 'x', total: 10, page: 11 }],
      ['z:uydurma:2026-12-22', 1], ['z:salavat:2026-12-22', -1], ['n:x', { text: 'a'.repeat(2001), at: 1 }], ['__proto__', {}], ['başka', 1]] as const) expect(validDefterEntry(k, v)).toBe(false);
  });
  it('zincir bugün yapılmadan kopmaz, boş günde kopar', () => {
    expect(streak(d, 'a', T)).toBe(2);
    expect(streak(patchDefter(d, { [`hd:a:${T}`]: true }), 'a', T)).toBe(3);
    expect(streak(d, 'a', '2026-12-23')).toBe(0);
  });
  it('okuma: gün toplamı, sınır ve bitiş tahmini', () => {
    const b = books(d)[0];
    expect(daysToFinish(d, b, T)).toBe(35);
    const next = patchDefter(d, readTo(d, b, 40, T));
    expect(next[`bp:k:${T}`]).toBe(10);
    const back = patchDefter(next, readTo(next, books(next)[0], 30, T));
    expect(back[`bp:k:${T}`]).toBeUndefined();
    expect(books(patchDefter(d, readTo(d, b, 999, T)))[0].page).toBe(100);
  });
  it('silme bağlı günleri de siler, başkasına dokunmaz', () => {
    const out = patchDefter({ ...d, 'h:ab': { name: 'B', since: T }, 'hd:ab:2026-12-21': true }, removal(d, 'h', 'a'));
    expect(habits(out).map((h) => h.id)).toEqual(['ab']);
    expect(Object.keys(out).some((k) => k.startsWith('hd:a:'))).toBe(false);
    expect(out['hd:ab:2026-12-21']).toBe(true);
  });
  it('geçersiz yama yazılmaz; zikir toplamı', () => {
    expect(patchDefter(d, { 'z:salavat:2026-12-22': 1e9 })['z:salavat:2026-12-22']).toBe(33);
    expect(zikirTotal(d, T)).toBe(33);
  });
});

describe('kartlar, harcama, odak', () => {
  it('bilinen kart seyrekleşir, bilinmeyen başa döner', () => {
    const c = { id: 'x', q: 'apple', a: 'elma', box: 1, due: T };
    expect(answerCard(c, true, T)['c:x']).toMatchObject({ box: 2, due: '2026-12-26' });
    expect(answerCard({ ...c, box: 5 }, true, T)['c:x']).toMatchObject({ box: 5 });
    expect(answerCard(c, false, T)['c:x']).toMatchObject({ box: 0, due: '2026-12-23' });
    expect(dueCards({ 'c:x': c, 'c:y': { ...c, due: '2026-12-23' } }, T).map((x) => x.id)).toEqual(['x']);
  });
  it('kart listesi satır satır okunur', () => {
    expect(parseCards('apple = elma\nwell-known\tbilinen\nbook - kitap\nbozuk satır\n = x')).toEqual([{ q: 'apple', a: 'elma' }, { q: 'well-known', a: 'bilinen' }, { q: 'book', a: 'kitap' }]);
  });
  it.each([['45', 4500], ['45,5', 4550], ['1.250,75', 125075], ['1.250', 125000], ['12.50', 1250], ['45 TL', 4500], ['0', null], ['abc', null], ['-5', null], ['1,234', null]])('tutar %s', (s, n) => expect(parseMoney(s)).toBe(n));
  it('ay harcaması ve vazife odağı ayrılır', () => {
    const x: Defter = { 'm:1': { d: '2026-12-02', amt: 100, cat: 'Yemek' }, 'm:2': { d: '2026-11-30', amt: 5, cat: 'Diğer' }, 'ft:aaaaaaaa:prog:1:2026-12-21': 25, 'ft:bbbbbbbb:prog:1:2026-12-22': 10, 'ft:aaaaaaaa:b:2026-12-01': 5 };
    expect(validDefter(x)).toBe(true);
    expect(spends(x, '2026-12').map((s) => s.id)).toEqual(['1']);
    expect([...focusByTask(x, '2026-12-20')]).toEqual([['prog:1', 35]]);
  });
});
