import { describe, expect, it } from 'vitest';
import { DAY_TABS, dateForWeekday, groupByBand, groupWeekly, nextTabIndex, vakitBand } from './days';
import type { Task } from '../lib/types';

describe('dateForWeekday', () => {
  // 2026-12-16 Çarşamba; hafta 2026-12-14 (Pzt) ... 2026-12-20 (Pzr)
  it('haftanın günlerini Pazartesi başlangıçlı verir', () => {
    expect(dateForWeekday('2026-12-16', 1)).toBe('2026-12-14');
    expect(dateForWeekday('2026-12-16', 3)).toBe('2026-12-16');
    expect(dateForWeekday('2026-12-16', 6)).toBe('2026-12-19');
    expect(dateForWeekday('2026-12-16', 0)).toBe('2026-12-20');
  });
  it('Pazar günündeyken de aynı haftayı verir', () => {
    expect(dateForWeekday('2026-12-20', 1)).toBe('2026-12-14');
    expect(dateForWeekday('2026-12-20', 0)).toBe('2026-12-20');
  });
  it('ay/yıl sınırını aşar', () => {
    expect(dateForWeekday('2026-12-31', 0)).toBe('2027-01-03');
  });
});

describe('DAY_TABS', () => {
  it('Türkçe kısa adlar ve sıra', () => {
    expect(DAY_TABS.map((t) => t.label)).toEqual(['Bugün', 'Pzt', 'Salı', 'Çrş', 'Prş', 'Cuma', 'Cmt', 'Pzr', 'Haftalık']);
  });
});

describe('nextTabIndex', () => {
  it('ok tuşları çevrelenir', () => {
    expect(nextTabIndex(7, 'ArrowRight', 8)).toBe(0);
    expect(nextTabIndex(0, 'ArrowLeft', 8)).toBe(7);
    expect(nextTabIndex(2, 'ArrowRight', 8)).toBe(3);
  });
  it('Home/End ve diğer tuşlar', () => {
    expect(nextTabIndex(4, 'Home', 8)).toBe(0);
    expect(nextTabIndex(4, 'End', 8)).toBe(7);
    expect(nextTabIndex(4, 'a', 8)).toBeNull();
  });
});

describe('groupWeekly', () => {
  const mk = (id: string, repeat: Task['repeat'], time?: string, date = '2026-12-10'): Task => ({ id, title: id, date, time, repeat, remind: [], done: {} });
  const tasks = [
    mk('d2', { kind: 'daily' }, '20:00'), mk('d1', { kind: 'daily' }, '07:00'), mk('wk', { kind: 'weekdays' }, '09:00'),
    mk('w-mon-wed-b', { kind: 'weekly', days: [1, 3] }, '18:00'), mk('w-mon-a', { kind: 'weekly', days: [1] }, '08:00'), mk('w-sun', { kind: 'weekly', days: [0] }),
    mk('m25', { kind: 'monthly' }, '09:00', '2026-11-25'), mk('m05-b', { kind: 'monthly' }, '18:00', '2026-12-05'), mk('m05-a', { kind: 'monthly' }, '08:00', '2026-10-05'),
    mk('once-future', { kind: 'none' }, '10:00', '2026-12-20'), mk('once-past', { kind: 'none' }, '10:00', '2026-12-01'), mk('once-today', { kind: 'none' }, '09:00', '2026-12-16'),
  ];
  const g = groupWeekly(tasks, '2026-12-16');
  it('her gün grubu saate göre, hafta içi dahil', () => expect(g.daily.map((t) => t.id)).toEqual(['d1', 'wk', 'd2']));
  it('Pazartesi\'den Pazar\'a gruplar, çok günlü vazife her gruba girer', () => {
    expect(g.days.map((d) => d.dow)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(g.days[0].tasks.map((t) => t.id)).toEqual(['w-mon-a', 'w-mon-wed-b']);
    expect(g.days[2].tasks.map((t) => t.id)).toEqual(['w-mon-wed-b']);
    expect(g.days[1].tasks).toEqual([]);
    expect(g.days[6].tasks.map((t) => t.id)).toEqual(['w-sun']);
  });
  it('aylık vazifeler ayrı grupta ayın günü ve saate göre', () => expect(g.monthly.map((t) => t.id)).toEqual(['m05-a', 'm05-b', 'm25']));
  it('tek seferlik yalnız bugün ve sonrası, tarihe göre', () => expect(g.once.map((t) => t.id)).toEqual(['once-today', 'once-future']));
});

describe('vakitBand', () => {
  it('sınırlar', () => {
    expect(vakitBand('00:00')).toBe('sabah');
    expect(vakitBand('11:59')).toBe('sabah');
    expect(vakitBand('12:00')).toBe('ogle');
    expect(vakitBand('14:59')).toBe('ogle');
    expect(vakitBand('15:00')).toBe('ikindi');
    expect(vakitBand('17:59')).toBe('ikindi');
    expect(vakitBand('18:00')).toBe('aksam');
    expect(vakitBand('20:59')).toBe('aksam');
    expect(vakitBand('21:00')).toBe('gece');
    expect(vakitBand('23:59')).toBe('gece');
  });
  it('o günün ezan saatleri biliniyorsa sınır onlardır', () => {
    const kis = { fajr: '06:36', sunrise: '08:03', dhuhr: '13:02', asr: '15:29', maghrib: '17:50', isha: '19:12' };
    const at = (t: string): string => vakitBand(t, kis);
    expect(['12:30', '13:02', '15:10', '15:29', '17:49', '17:50', '19:11', '19:12'].map(at)).toEqual(['sabah', 'ogle', 'ogle', 'ikindi', 'ikindi', 'aksam', 'aksam', 'gece']);
    expect(at('9:00')).toBe('sabah');
  });
  it('saat yok ya da bozuksa Saatsiz', () => {
    expect(vakitBand(undefined)).toBe('saatsiz');
    expect(vakitBand('')).toBe('saatsiz');
    expect(vakitBand('öğlen')).toBe('saatsiz');
  });
});

describe('groupByBand', () => {
  it('bant sırası, boş bant atlanır, iç sıra korunur', () => {
    const items = [{ id: 'g', time: '22:00' }, { id: 'x' }, { id: 's2', time: '09:00' }, { id: 's1', time: '07:00' }, { id: 'i', time: '16:30' }];
    const g = groupByBand(items);
    expect(g.map((b) => b.label)).toEqual(['Sabah', 'İkindi', 'Yatsı', 'Saatsiz']);
    expect(g[0].items.map((t) => t.id)).toEqual(['s2', 's1']);
  });
  it('boş liste', () => expect(groupByBand([])).toEqual([]));
});
