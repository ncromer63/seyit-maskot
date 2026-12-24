import { describe, expect, it } from 'vitest';
import { hijriDateString, hijriParts, isRamadan } from './hijri';

describe('Hicrî takvim (umm al-qura)', () => {
  it('Ramazan 1447: 18 Şubat – 18 Mart 2026 arası ay 9', () => {
    expect(isRamadan(new Date(2026, 1, 17))).toBe(false);
    expect(isRamadan(new Date(2026, 1, 19))).toBe(true);
    expect(isRamadan(new Date(2026, 2, 19))).toBe(true);
    expect(isRamadan(new Date(2026, 2, 20))).toBe(false); // Şevval 1
  });
  it('gün, ay ve yıl ayrıştırılır', () => {
    expect(hijriParts(new Date(2026, 1, 20))).toEqual({ day: 3, month: 9, year: 1447 });
  });
  it('tarih metni Türkçe ay adıyla', () => {
    expect(hijriDateString(new Date(2026, 1, 20))).toBe('3 Ramazan 1447');
    expect(hijriDateString(new Date(2026, 11, 16))).toBe('7 Recep 1448');
  });
});
