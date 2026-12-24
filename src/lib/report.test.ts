import { describe, expect, it } from 'vitest';
import { karneDue, reportKey, reportText, verdict, weeklyReport } from './report';
import type { Task } from './types';

// 2026-12-14 Pazartesi … 2026-12-20 Pazar
const task = (id: string, done: Record<string, string>): Task => ({ id, title: id, date: '2026-12-14', repeat: { kind: 'daily' }, remind: [], done });
const DAYS = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'];

describe('haftalık karne', () => {
  it('hiç veri yoksa sıfırlar', () => {
    const r = weeklyReport([], {}, {}, 10, '2026-12-20');
    expect(r).toMatchObject({ score: null, taskRate: null, prayers: 0, waterDrunk: 0, waterTotal: 70, bestDay: null });
    expect(reportText(r)).toContain('Bu hafta deftere pek bir şey yazılmamış.');
  });
  it('puan, oran, namaz /35, su ve en iyi gün', () => {
    const t = task('a', Object.fromEntries(DAYS.slice(0, 6).map((d) => [d, d])));
    const done: Record<string, true> = {};
    for (const n of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']) done[`2026-12-16:${n}`] = true; // Çarşamba tam
    done['2026-12-14:fajr'] = true;
    const water = { '2026-12-14': 4, '2026-12-16': 10, '2026-12-17': 3 };
    const r = weeklyReport([t], done, water, 10, '2026-12-20');
    expect(r.score).toBe(100); // 6 gün gününde bitti; bugün (Pazar) yapılmadı ama sayılmaz
    expect(r.taskRate).toBe(86); // 6/7
    expect(r.prayers).toBe(6);
    expect(r.waterDrunk).toBe(17);
    expect(r.waterTotal).toBe(70);
    expect(r.bestDay).toBe('Çarşamba');
    const text = reportText(r, 'Ömer Efendi');
    expect(text).toContain('Haftanın karnesi: 100/100.');
    expect(text).toContain('Tebrikler, maşallah!');
    expect(text).toContain('Namaz 6/35.');
    expect(text).not.toContain('bardak'); // su karnede gösterilmez (kullanıcı kararı)
    expect(text).toContain('En iyi gün: Çarşamba.');
  });
  it('hüküm eşikleri', () => {
    expect(verdict(85)).toBe('Tebrikler, maşallah!');
    expect(verdict(84)).toBe('Fena değil, gayret!');
    expect(verdict(60)).toBe('Fena değil, gayret!');
    expect(verdict(59)).toBe('Haftaya daha iyisi efendi.');
    expect(verdict(10, 'Ömer Efendi')).toBe('Haftaya daha iyisi Ömer Efendi.');
  });
  it('anahtar haftaya bağlı, yalnız Pazar 19:00 sonrası', () => {
    expect(reportKey('2026-12-20')).toBe('karne:2026-12-14');
    expect(reportKey('2026-12-14')).toBe('karne:2026-12-14');
    expect(karneDue(new Date(2026, 11, 20, 18, 59))).toBe(false);
    expect(karneDue(new Date(2026, 11, 20, 19, 0))).toBe(true);
    expect(karneDue(new Date(2026, 11, 19, 20, 0))).toBe(false);
  });
});
