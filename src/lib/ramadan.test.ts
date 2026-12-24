import { describe, expect, it } from 'vitest';
import { ramadanActive, ramadanCandidates, ramadanCountdown } from './ramadan';
import type { DayTimes } from './types';

// Türkiye saati (UTC+3) ile; test makinesi saat diliminden bağımsız olsun diye mutlak anlar kullanılır.
const T: DayTimes = { fajr: '05:30', sunrise: '07:00', dhuhr: '12:30', asr: '15:30', maghrib: '17:00', isha: '18:30' };
const times = (date: string): DayTimes | undefined => (['2026-02-20', '2026-02-21'].includes(date) ? T : undefined);
const on = (): boolean => true;
// prayerAt TR saatidir; yerel saat farkını gidermek için dakikaları Date.UTC ile kur.
const tr = (date: string, hhmm: string): Date => {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(Date.UTC(y, mo - 1, d, h - 3, m));
};

describe('Ramazan modu', () => {
  it('on/off/auto', () => {
    expect(ramadanActive('on', new Date(2026, 5, 1))).toBe(true);
    expect(ramadanActive('off', new Date(2026, 1, 20))).toBe(false);
    expect(ramadanActive('auto', new Date(2026, 1, 20))).toBe(true);
    expect(ramadanActive('auto', new Date(2026, 5, 1))).toBe(false);
  });
  it('imsaktan önce sahura, imsak-akşam arası iftara kalan süre', () => {
    const before = ramadanCountdown(tr('2026-02-20', '04:00'), times, on);
    expect(before?.kind).toBe('sahur');
    expect(before?.text).toBe('Sahura 1 sa 30 dk kaldı');
    const day = ramadanCountdown(tr('2026-02-20', '14:46'), times, on);
    expect(day?.kind).toBe('iftar');
    expect(day?.text).toBe('İftara 2 sa 14 dk kaldı');
  });
  it('iftardan sonra ertesi imsağa (Ramazan sürüyorsa)', () => {
    const night = ramadanCountdown(tr('2026-02-20', '22:00'), times, on);
    expect(night?.kind).toBe('sahur');
    expect(night?.text).toBe('Sahura 7 sa 30 dk kaldı');
  });
  it('Ramazan\'ın son günü iftardan sonra ve Ramazan dışında null', () => {
    const lastDay = (d: Date): boolean => d.getDate() === 20; // yalnız 20 Şubat Ramazan
    expect(ramadanCountdown(tr('2026-02-20', '22:00'), times, lastDay)).toBeNull();
    expect(ramadanCountdown(tr('2026-02-20', '14:00'), times, () => false)).toBeNull();
    expect(ramadanCountdown(tr('2026-02-20', '14:00'), () => undefined, on)).toBeNull();
  });
  it('bildirim adayları: imsaktan 45 dk önce sahur, akşam vaktinde iftar', () => {
    const [sahur, iftar] = ramadanCandidates('2026-02-20', T, 'Ömer Efendi');
    expect(sahur.key).toBe('ramadan:sahur:2026-02-20');
    expect(sahur.at.getTime()).toBe(tr('2026-02-20', '04:45').getTime());
    expect(sahur.body).toBe('Sahur vakti yaklaşıyor, Ömer Efendi.');
    expect(iftar.at.getTime()).toBe(tr('2026-02-20', '17:00').getTime());
    expect(iftar.body).toBe('İftar vakti! Afiyet olsun.');
    expect(ramadanCandidates('2026-02-20', undefined, 'efendi')).toEqual([]);
  });
});
