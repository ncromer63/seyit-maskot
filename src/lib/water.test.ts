import { describe, expect, it } from 'vitest';
import { sleepPhase } from './sleep';
import { waterCandidates, waterSchedule, weekWater } from './water';

describe('su', () => {
  it('07:30-22:30 arası 10 hatırlatma, 100 dk arayla', () => {
    const s = waterSchedule('07:30', '22:30', 10);
    expect(s).toHaveLength(10);
    expect(s[0]).toBe('07:30');
    expect(s[1]).toBe('09:10');
    expect(s[9]).toBe('22:30');
    expect(waterSchedule('07:30', '22:30', 1)).toEqual(['07:30']);
    expect(waterSchedule('07:30', '22:30', 0)).toEqual([]);
  });
  it('bildirim metni ve anahtarı', () => {
    const c = waterCandidates('2026-12-15', 10);
    expect(c[2].body).toBe('Su vakti! (3/10 bardak)');
    expect(c[2].key).toBe('water:2026-12-15:2');
  });
  it('haftalık su toplamı geçen güne göre', () => {
    expect(weekWater({ '2026-12-14': 10, '2026-12-15': 8 }, '2026-12-14', '2026-12-15', 10)).toEqual({ drunk: 18, total: 20 });
  });
});

describe('uyku penceresi 23:30-07:00', () => {
  const at = (h: number, m: number) => new Date(2026, 11, 15, h, m);
  it('fazlar', () => {
    expect(sleepPhase(at(23, 29), '23:30', '07:00')).toBeNull();
    expect(sleepPhase(at(23, 30), '23:30', '07:00')).toBe('drowsy');
    expect(sleepPhase(at(23, 59), '23:30', '07:00')).toBe('drowsy');
    expect(sleepPhase(at(0, 0), '23:30', '07:00')).toBe('deep');
    expect(sleepPhase(at(6, 59), '23:30', '07:00')).toBe('deep');
    expect(sleepPhase(at(7, 0), '23:30', '07:00')).toBeNull();
    expect(sleepPhase(at(12, 0), '23:30', '07:00')).toBeNull();
  });
});
