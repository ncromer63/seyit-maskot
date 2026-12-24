import { describe, expect, it } from 'vitest';
import { adjustKaza, askText, EMPTY_KAZA, joinNames, kazaAskTarget, kazaTotal, missedPrayers, normalizeKaza, pruneFlags, setKazaCount } from './kaza';
import type { DayTimes } from './types';

const T: DayTimes = { fajr: '06:00', sunrise: '07:30', dhuhr: '12:30', asr: '15:00', maghrib: '17:30', isha: '19:00' };
const getTimes = (): DayTimes => T;
// Türkiye saati (UTC+3): prayerAt ile aynı mutlak an
const tr = (date: string, hhmm: string): Date => {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(Date.UTC(y, mo - 1, d, h - 3, m));
};
const TODAY = '2026-12-16';

describe('kaza sayaçları', () => {
  it('asla negatif olmaz, bozuk veri 0 olur', () => {
    expect(adjustKaza(EMPTY_KAZA, 'asr', -1).asr).toBe(0);
    expect(adjustKaza({ ...EMPTY_KAZA, asr: 2 }, 'asr', -1).asr).toBe(1);
    expect(adjustKaza(EMPTY_KAZA, 'isha', 1).isha).toBe(1);
    expect(setKazaCount(EMPTY_KAZA, 'fajr', -5).fajr).toBe(0);
    expect(normalizeKaza({ fajr: 'x', dhuhr: -3, asr: 2.6 })).toEqual({ fajr: 0, dhuhr: 0, asr: 3, maghrib: 0, isha: 0 });
    expect(normalizeKaza(undefined)).toEqual(EMPTY_KAZA);
  });
  it('toplam', () => {
    expect(kazaTotal({ fajr: 1, dhuhr: 2, asr: 3, maghrib: 4, isha: 5 })).toBe(15);
  });
});

describe('tiklenmemiş vakitler', () => {
  it('bugün yatsı + 60 dk dolmadan listelenmez, sonra tüm tiklenmemişler listelenir', () => {
    const done = { [`${TODAY}:fajr`]: true, [`${TODAY}:dhuhr`]: true, [`${TODAY}:maghrib`]: true } as const;
    expect(missedPrayers(TODAY, tr(TODAY, '19:59'), getTimes, done, {}, 1)).toEqual([]);
    const m = missedPrayers(TODAY, tr(TODAY, '20:00'), getTimes, done, {}, 1);
    expect(m.map((x) => x.name)).toEqual(['asr', 'isha']);
  });
  it('geçmiş günler vakti girmişse hemen, kazaya yazılanlar hariç; 7 gün sınırı', () => {
    const logged = { '2026-12-15:asr': true } as const;
    const m = missedPrayers(TODAY, tr(TODAY, '10:00'), getTimes, {}, logged, 7);
    expect(m).toHaveLength(6 * 5 - 1); // 6 geçmiş gün x 5 - 1 kayıtlı; bugün henüz değil
    expect(m[0]).toEqual({ date: '2026-12-15', name: 'fajr' });
    expect(m.some((x) => x.date === '2026-12-15' && x.name === 'asr')).toBe(false);
    expect(m.some((x) => x.date === '2026-12-09')).toBe(false);
  });
  it('hiçbir şey kendiliğinden kazaya sayılmaz: fonksiyon yalnız listeler', () => {
    const before = { ...EMPTY_KAZA };
    missedPrayers(TODAY, tr(TODAY, '23:00'), getTimes, {}, {});
    expect(before).toEqual(EMPTY_KAZA);
  });
});

describe('soru zamanı', () => {
  it('yatsı + 60 dk sonra bugün, bir kez', () => {
    expect(kazaAskTarget(TODAY, tr(TODAY, '19:59'), getTimes, {})).toBeNull(); // ilk kurulum: dün sorulmaz
    expect(kazaAskTarget(TODAY, tr(TODAY, '20:00'), getTimes, {})).toBe(TODAY);
    expect(kazaAskTarget(TODAY, tr(TODAY, '21:00'), getTimes, { [TODAY]: true })).toBeNull();
  });
  it('kaçırılırsa ertesi sabah dün sorulur (özellik daha önce çalışmışsa)', () => {
    expect(kazaAskTarget(TODAY, tr(TODAY, '08:00'), getTimes, { '2026-12-14': true })).toBe('2026-12-15');
    expect(kazaAskTarget(TODAY, tr(TODAY, '08:00'), getTimes, { '2026-12-15': true })).toBeNull();
  });
  it('vakit bilgisi yoksa sormaz', () => {
    expect(kazaAskTarget(TODAY, tr(TODAY, '21:00'), () => undefined, {})).toBeNull();
  });
});

describe('metin', () => {
  it('isim birleştirme ve soru balonu', () => {
    expect(joinNames(['İkindi'])).toBe('İkindi');
    expect(joinNames(['İkindi', 'Yatsı'])).toBe('İkindi ve Yatsı');
    expect(joinNames(['Öğle', 'İkindi', 'Yatsı'])).toBe('Öğle, İkindi ve Yatsı');
    expect(askText('Bugün', ['asr', 'isha'])).toContain('Bugün İkindi ve Yatsı işaretlenmemiş. Kıldınız mı?');
  });
  it('eski kayıtlar atılır', () => {
    expect(pruneFlags({ '2026-10-01': true, '2026-12-15': true, '2026-12-15:asr': true }, TODAY)).toEqual({ '2026-12-15': true, '2026-12-15:asr': true });
  });
});
