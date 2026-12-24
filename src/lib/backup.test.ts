import { describe, expect, it } from 'vitest';
import { backupLabel, backupStamp, buildBackup, validateBackup } from './backup';
import { DEFAULT_SETTINGS, type Task } from './types';

const task: Task = { id: 'a', title: 'Kitap', date: '2026-12-14', repeat: { kind: 'weekly', days: [1, 3] }, remind: [10, 0], done: { '2026-12-14': '2026-12-14' } };

describe('yedek doğrulama', () => {
  it('kendi ürettiği yedeği kabul eder', () => {
    const file = buildBackup({ tasks: [task], settings: { ...DEFAULT_SETTINGS, province: '34' }, water: { '2026-12-14': 3 }, prayerDone: { '2026-12-14:fajr': true } }, new Date(2026, 11, 14));
    const r = validateBackup(JSON.parse(JSON.stringify(file)));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.tasks).toEqual([task]);
  });
  it('eksik ayar alanları varsayılanla tamamlanır, bilinmeyen anahtarlar atılır', () => {
    const r = validateBackup({ app: 'seyit', version: 1, data: { settings: { province: '06' }, junk: 1 } });
    expect(r.ok && r.data.settings).toEqual({ ...DEFAULT_SETTINGS, province: '06' });
    expect(r.ok && 'junk' in r.data).toBe(false);
  });
  it('yabancı, eski sürüm ve boş dosyaları reddeder', () => {
    expect(validateBackup(null).ok).toBe(false);
    expect(validateBackup({ app: 'baska', version: 1, data: {} }).ok).toBe(false);
    expect(validateBackup({ app: 'seyit', version: 2, data: {} }).ok).toBe(false);
    expect(validateBackup({ app: 'seyit', version: 1, data: {} }).ok).toBe(false);
    expect(validateBackup({ app: 'seyit', version: 1 }).ok).toBe(false);
  });
  it('bozuk vazife, ayar ve kayıt alanlarını reddeder', () => {
    const wrap = (data: unknown) => validateBackup({ app: 'seyit', version: 1, data });
    expect(wrap({ tasks: [{ ...task, date: '2026-13-40' }] }).ok).toBe(false);
    expect(wrap({ tasks: [{ ...task, repeat: { kind: 'yearly' } }] }).ok).toBe(false);
    expect(wrap({ tasks: [{ ...task, remind: [5] }] }).ok).toBe(false);
    expect(wrap({ tasks: 'x' }).ok).toBe(false);
    expect(wrap({ tasks: [{ ...task, act: 'dumbbell' }] }).ok).toBe(true);
    expect(wrap({ tasks: [{ ...task, act: 'ucmak' }] }).ok).toBe(false);
    expect(wrap({ settings: { ...DEFAULT_SETTINGS, mascotSize: 999 } }).ok).toBe(false);
    expect(wrap({ settings: { ...DEFAULT_SETTINGS, roam: 'evet' } }).ok).toBe(false);
    expect(wrap({ water: { a: 'x' } }).ok).toBe(false);
    expect(wrap({ prayerDone: { a: false } }).ok).toBe(false);
    expect(wrap({ lastWord: { kind: 'ayet' } }).ok).toBe(false);
    expect(wrap({ lastWord: null }).ok).toBe(true);
  });
  it('yeni anahtarlar (kaza, özel günler, hitap, ramazan) gidiş-dönüş', () => {
    const data = {
      kaza: { fajr: 1, dhuhr: 0, asr: 2, maghrib: 0, isha: 3 },
      kazaAsked: { '2026-12-15': true as const }, kazaLogged: { '2026-12-15:asr': true as const },
      specialDays: [{ id: 's1', name: 'Ahmet', month: 2, day: 29, kind: 'dogum' as const }],
      settings: { ...DEFAULT_SETTINGS, ramadanMode: 'on' as const, userName: 'Ömer', honorific: 'Bey' as const },
    };
    const r = validateBackup(JSON.parse(JSON.stringify(buildBackup(data, new Date(2026, 11, 16)))));
    expect(r.ok && r.data).toEqual(data);
  });
  it('varsayılanlar ve bozuk yeni alanlar', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({ ramadanMode: 'auto', userName: '', honorific: 'Efendi' });
    const wrap = (d: unknown) => validateBackup({ app: 'seyit', version: 1, data: d });
    expect(wrap({ settings: { ramadanMode: 'belki' } }).ok).toBe(false);
    expect(wrap({ settings: { honorific: 'Kral' } }).ok).toBe(false);
    expect(wrap({ settings: { userName: 5 } }).ok).toBe(false);
    expect(wrap({ kaza: { fajr: -1, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 } }).ok).toBe(false);
    expect(wrap({ kaza: { fajr: 1 } }).ok).toBe(false);
    expect(wrap({ kazaAsked: { a: false } }).ok).toBe(false);
    expect(wrap({ specialDays: [{ id: 'x', name: 'A', month: 13, day: 1, kind: 'dogum' }] }).ok).toBe(false);
    expect(wrap({ specialDays: [{ id: 'x', name: 'A', month: 2, day: 30, kind: 'dogum' }] }).ok).toBe(false);
    expect(wrap({ specialDays: 'x' }).ok).toBe(false);
  });
  it('odak defteri ve odak süreleri gidiş-dönüş; bozuk değer reddedilir', () => {
    const wrap = (data: unknown) => validateBackup({ app: 'seyit', version: 1, data });
    const ok = wrap({ focusLog: { '2026-12-16': 135 }, settings: { focusMin: 45, breakMin: 10, longBreakMin: 20 } });
    expect(ok.ok && ok.data.focusLog).toEqual({ '2026-12-16': 135 });
    expect(ok.ok && ok.data.settings?.focusMin).toBe(45);
    expect(wrap({ focusLog: { '2026-12-16': -5 } }).ok).toBe(false);
    expect(wrap({ focusLogPhone: { bozuk: 25 } }).ok).toBe(false);
    expect(wrap({ tasks: [{ ...task, time: 'abc' }] }).ok).toBe(false);
    expect(wrap({ focusLog: { '2026-12-16': 2000 } }).ok).toBe(false);
    expect(wrap({ focusLog: { '2026-12-16': '30' } }).ok).toBe(false);
    expect(wrap({ settings: { focusMin: 0 } }).ok).toBe(false);
    expect(wrap({ settings: { breakMin: 61 } }).ok).toBe(false);
    expect(wrap({ settings: { longBreakMin: 7.5 } }).ok).toBe(false);
  });
  it('aylık tekrar ve geçerli skip kabul edilir; bozuk skip reddedilir', () => {
    const wrap = (data: unknown) => validateBackup({ app: 'seyit', version: 1, data });
    expect(wrap({ tasks: [{ ...task, repeat: { kind: 'monthly' } }] }).ok).toBe(true);
    expect(wrap({ tasks: [{ ...task, skip: { '2026-12-15': true } }] }).ok).toBe(true);
    expect(wrap({ tasks: [{ ...task, skip: {} }] }).ok).toBe(true);
    expect(wrap({ tasks: [{ ...task, skip: { '2026-13-40': true } }] }).ok).toBe(false);
    expect(wrap({ tasks: [{ ...task, skip: { bad: true } }] }).ok).toBe(false);
    expect(wrap({ tasks: [{ ...task, skip: { '2026-12-15': false } }] }).ok).toBe(false);
    expect(wrap({ tasks: [{ ...task, skip: { '2026-12-15': 'evet' } }] }).ok).toBe(false);
    expect(wrap({ tasks: [{ ...task, skip: [] }] }).ok).toBe(false);
    expect(wrap({ tasks: [{ ...task, skip: null }] }).ok).toBe(false);
  });
  it('dosya adı damgası YYYYMMDD ve yedek etiketi', () => {
    expect(backupStamp(new Date(2026, 0, 5))).toBe('20260105');
    expect(backupLabel('oto:20261222')).toBe('22.12.2026 · otomatik');
    expect(backupLabel('elle:20260105')).toBe('05.01.2026 · elle');
  });
  it('evening, focusLogPhone ve mottoHistory gidiş-dönüş; bozuk değerler reddedilir', () => {
    const data = {
      evening: { '2026-12-22': { prayers: 5, water: 8, book: 2, bedtime: '23:30', note: 'Sentetik not.' } },
      focusLogPhone: { '2026-12-22': 50 },
      mottoHistory: { m1: '2026-12-22' },
    };
    const r = validateBackup(JSON.parse(JSON.stringify(buildBackup(data, new Date(2026, 11, 22)))));
    expect(r.ok && r.data).toEqual(data);

    const wrap = (d: unknown) => validateBackup({ app: 'seyit', version: 1, data: d });
    expect(wrap({ evening: { '2026-13-40': { prayers: 3 } } }).ok).toBe(false);
    expect(wrap({ evening: { '2026-12-22': { prayers: 6 } } }).ok).toBe(false);
    expect(wrap({ evening: { '2026-12-22': { bedtime: '25:99' } } }).ok).toBe(false);
    expect(wrap({ evening: 'bozuk' }).ok).toBe(false);
    expect(wrap({ focusLogPhone: { '2026-12-22': -1 } }).ok).toBe(false);
    expect(wrap({ focusLogPhone: { '2026-12-22': 1441 } }).ok).toBe(false);
    expect(wrap({ focusLogPhone: { '2026-12-22': '25' } }).ok).toBe(false);
    expect(wrap({ mottoHistory: { m1: 123 } }).ok).toBe(false);
    expect(wrap({ mottoHistory: [] }).ok).toBe(false);
  });
});
