import { describe, expect, it } from 'vitest';
import { newPet, petMove, petReset, PET_COOLDOWN_MS } from './petting';

/** x konumlarını 100 ms arayla besler; tetiklenen indeksleri döndürür. */
function feed(xs: number[], start = 0, step = 100, s = newPet()): { hits: number[]; s: ReturnType<typeof newPet> } {
  const hits: number[] = [];
  xs.forEach((x, i) => { if (petMove(s, x, start + i * step)) hits.push(i); });
  return { hits, s };
}

describe('sevme algılayıcı', () => {
  it('2 sn içinde ileri-geri 3 yön değişimi tetikler', () => {
    expect(feed([0, 30, 0, 30, 0]).hits).toEqual([4]);
  });
  it('yavaş gezinti (2 sn dışı) tetiklemez', () => {
    expect(feed([0, 30, 0, 30, 0], 0, 1500).hits).toEqual([]);
  });
  it('tek yönlü hareket ve küçük titreme tetiklemez', () => {
    expect(feed([0, 10, 20, 30, 40, 50]).hits).toEqual([]);
    expect(feed([0, 3, 0, 3, 0, 3, 0]).hits).toEqual([]);
  });
  it('1 dk bekleme süresi', () => {
    const a = feed([0, 30, 0, 30, 0]);
    expect(a.hits).toEqual([4]);
    expect(feed([0, 30, 0, 30, 0], 1000, 100, a.s).hits).toEqual([]);
    expect(feed([0, 30, 0, 30, 0], PET_COOLDOWN_MS + 1000, 100, a.s).hits).toHaveLength(1);
  });
  it('sıfırlama yön izini temizler', () => {
    const s = newPet();
    petMove(s, 0, 0); petMove(s, 30, 100); petMove(s, 0, 200);
    petReset(s);
    expect(s.flips).toEqual([]);
    expect(feed([0, 30, 0], 300, 100, s).hits).toEqual([]);
  });
});
