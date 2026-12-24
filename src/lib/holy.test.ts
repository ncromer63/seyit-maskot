import { describe, expect, it } from 'vitest';
import { holyDay, holyMessage } from './holy';

describe('dini günler', () => {
  it('kandil ve bayram cumadan önceliklidir', () => {
    expect(holyDay(new Date(2026, 11, 10))).toEqual({ kind: 'kandil', name: 'Regaib Kandili' }); // Perşembe
    expect(holyDay(new Date(2027, 2, 10))?.kind).toBe('bayram');
    expect(holyDay(new Date(2027, 4, 19))?.name).toBe('Kurban Bayramı');
    expect(holyDay(new Date(2027, 4, 20))).toBeNull();
  });
  it('cuma', () => {
    expect(holyDay(new Date(2026, 11, 18))).toEqual({ kind: 'cuma', name: 'Cuma' });
    expect(holyDay(new Date(2026, 11, 17))).toBeNull();
  });
  it('mesajlar', () => {
    expect(holyMessage({ kind: 'cuma', name: 'Cuma' })).toBe('Hayırlı cumalar, efendim!');
    expect(holyMessage({ kind: 'kandil', name: 'Kadir Gecesi' })).toBe("Kadir Geceniz mübarek olsun!");
    expect(holyMessage({ kind: 'kandil', name: 'Miraç Kandili' })).toBe("Miraç Kandiliniz mübarek olsun!");
    expect(holyMessage({ kind: 'bayram', name: 'Ramazan Bayramı' })).toBe('Ramazan Bayramınız mübarek olsun!');
    expect(holyMessage({ kind: 'bayram', name: 'Kurban Bayramı' })).toBe('Kurban Bayramınız mübarek olsun!');
  });
});
