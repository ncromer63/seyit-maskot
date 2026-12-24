import { describe, expect, it } from 'vitest';
import { parseOpenMeteo, weatherKind } from './weather';

describe('hava', () => {
  it('WMO kodları', () => {
    expect(weatherKind(61, 10)).toBe('yagmur');
    expect(weatherKind(81, 35)).toBe('yagmur');
    expect(weatherKind(95, 10)).toBe('yagmur');
    expect(weatherKind(73, 0)).toBe('kar');
    expect(weatherKind(86, 10)).toBe('kar');
    expect(weatherKind(0, 30)).toBe('sicak');
    expect(weatherKind(1, 5)).toBe('soguk');
    expect(weatherKind(3, 18)).toBe('normal');
    expect(weatherKind(68, 18)).toBe('normal');
  });
  it('yanıt doğrulama', () => {
    expect(parseOpenMeteo({ current: { temperature_2m: 12.3, weather_code: 3 } })).toEqual({ code: 3, temp: 12.3 });
    expect(parseOpenMeteo({ current: { temperature_2m: '12', weather_code: 3 } })).toBeNull();
    expect(parseOpenMeteo({})).toBeNull();
    expect(parseOpenMeteo(null)).toBeNull();
  });
});
