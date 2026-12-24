import { currentPrayer } from './prayer';
import { describe, expect, it } from 'vitest';
import { dayPart, greeting, holyHourOk, summaryGreeting } from './greeting';

const at = (h: number, m = 0): Date => new Date(2026, 11, 16, h, m);

describe('selam saatleri', () => {
  it.each([
    [4, 59, 'Hayırlı geceler, efendim.'], [5, 0, 'Sabah-ı şerifleriniz hayrolsun!'], [8, 59, 'Sabah-ı şerifleriniz hayrolsun!'],
    [9, 0, 'Hayırlı günler, efendim.'], [16, 59, 'Hayırlı günler, efendim.'], [17, 0, 'Akşam-ı şerifleriniz hayrolsun!'],
    [21, 59, 'Akşam-ı şerifleriniz hayrolsun!'], [22, 0, 'Hayırlı geceler, efendim.'], [0, 0, 'Hayırlı geceler, efendim.'],
  ])('%i:%i', (h, m, want) => expect(greeting(at(h, m))).toBe(want));
  it('günlük özet "sabahlar" yalnız 05-08', () => {
    const say = (h: number): string => summaryGreeting(dayPart(at(h)));
    expect(say(8)).toBe('Hayırlı sabahlar!');
    expect(say(9)).toBe('Hayırlı günler!');
    expect(say(17)).toBe('Hayırlı akşamlar!');
    expect(say(4)).toBe('Hayırlı geceler!');
  });
  const kis = { fajr: '06:36', sunrise: '08:03', dhuhr: '13:02', asr: '15:29', maghrib: '17:50', isha: '19:12' };
  const yaz = { ...kis, asr: '17:10', maghrib: '20:45', isha: '22:30' };
  it('akşam selamı ezanla başlar: kışın erken, yazın geç', () => {
    expect([dayPart(at(17, 49), kis), dayPart(at(17, 50), kis), dayPart(at(22), kis)]).toEqual(['gun', 'aksam', 'gece']);
    expect([dayPart(at(18), yaz), dayPart(at(20, 45), yaz), dayPart(at(22, 10), yaz), dayPart(at(22, 30), yaz)]).toEqual(['gun', 'aksam', 'aksam', 'gece']);
    expect(holyHourOk({ kind: 'kandil', name: 'x' }, at(18), yaz)).toBe(false);
  });
  it('içinde bulunulan vakit', () => {
    expect([at(3), at(7), at(9), at(13, 2), at(17, 49), at(17, 50), at(19, 12)].map((d) => currentPrayer(kis, d))).toEqual(['isha', 'fajr', undefined, 'dhuhr', 'asr', 'maghrib', 'isha']);
    expect(currentPrayer(undefined, at(12))).toBeUndefined();
  });
  it('kandil mesajı akşamdan sonra, cuma gün boyu', () => {
    expect(holyHourOk({ kind: 'kandil', name: 'x' }, at(16))).toBe(false);
    expect(holyHourOk({ kind: 'kandil', name: 'x' }, at(17))).toBe(true);
    expect(holyHourOk({ kind: 'cuma', name: 'Cuma' }, at(8))).toBe(true);
  });
});
