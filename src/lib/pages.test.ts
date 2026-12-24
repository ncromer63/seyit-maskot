import { describe, expect, it } from 'vitest';
import { paginate } from './pages';

describe('paginate', () => {
  it('kısa metin tek sayfa', () => expect(paginate('Selam efendi')).toEqual(['Selam efendi']));
  it('uzun metin sözcük sınırından bölünür, hiçbir sözcük kaybolmaz', () => {
    const t = 'Hoca komşusundan kazan ödünç almış, geri verirken içine küçük bir kazan koymuş. Sonra kazanı vermemiş: Kazan öldü. Komşu, Kazan ölür mü? deyince, Doğuran ölür de demiş.';
    const p = paginate(t, 60);
    expect(p.length).toBeGreaterThan(1);
    expect(p.every((s) => s.length <= 60)).toBe(true);
    expect(p.join(' ').replace(/\s+/g, ' ')).toBe(t);
  });
});
