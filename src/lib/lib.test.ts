import { describe, expect, it } from 'vitest';
import { addDays, atTime, formatRemaining, toDateStr } from './dates';
import { compareTasks, nextTaskToday, occursOn, overdueTasks, setDone, tasksForDate, upcoming } from './recurrence';
import { buildCandidates, dailySummaryText, dueCandidates, prayerKey, pruneSent, taskKey } from './scheduler';
import { computeOffline, nextPrayer, parseAladhanCalendar } from './prayer';
import { moodFromScore, scoreDelta, weekScore, weekStart } from './score';
import { PROVINCES, findProvince } from './provinces';
import { DEFAULT_SETTINGS, type DayTimes, type Task } from './types';

const mk = (p: Partial<Task> & { id: string }): Task => ({
  title: p.id, date: '2026-12-14', repeat: { kind: 'none' }, remind: [], done: {}, ...p,
});

// 2026-12-14 Pazartesi
describe('dates', () => {
  it('gün ekleme ay/yıl sınırını geçer', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('toDateStr yerel tarih verir', () => {
    expect(toDateStr(new Date(2026, 11, 15, 23, 59))).toBe('2026-12-15');
  });
  it('formatRemaining', () => {
    expect(formatRemaining(42)).toBe('42 dk');
    expect(formatRemaining(65)).toBe('1 sa 5 dk');
    expect(formatRemaining(120)).toBe('2 sa');
  });
});

describe('tekrar kuralları', () => {
  it('tek seferlik yalnız kendi gününde', () => {
    const t = mk({ id: 'a' });
    expect(occursOn(t, '2026-12-14')).toBe(true);
    expect(occursOn(t, '2026-12-15')).toBe(false);
    expect(occursOn(t, '2026-12-13')).toBe(false);
  });
  it('her gün başlangıçtan önce görünmez', () => {
    const t = mk({ id: 'a', repeat: { kind: 'daily' } });
    expect(occursOn(t, '2026-12-13')).toBe(false);
    expect(occursOn(t, '2027-01-01')).toBe(true);
  });
  it('hafta içi cumartesi/pazar yok', () => {
    const t = mk({ id: 'a', repeat: { kind: 'weekdays' } });
    expect(occursOn(t, '2026-12-18')).toBe(true); // Cuma
    expect(occursOn(t, '2026-12-19')).toBe(false); // Cmt
    expect(occursOn(t, '2026-12-20')).toBe(false); // Paz
  });
  it('haftalık seçili günler', () => {
    const t = mk({ id: 'a', repeat: { kind: 'weekly', days: [2, 4] } });
    expect(occursOn(t, '2026-12-15')).toBe(true); // Sal
    expect(occursOn(t, '2026-12-16')).toBe(false);
    expect(occursOn(t, '2026-12-17')).toBe(true); // Per
  });
  it('tekrarlıda tamamlanma güne göre tutulur', () => {
    let t = mk({ id: 'a', repeat: { kind: 'daily' } });
    t = setDone(t, '2026-12-14', true);
    expect(t.done['2026-12-14']).toBe('2026-12-14');
    expect('2026-12-15' in t.done).toBe(false);
    expect(setDone(t, '2026-12-14', false).done).toEqual({});
  });
  it('sıralama: saatliler önce', () => {
    const list = [mk({ id: 'b' }), mk({ id: 'a', time: '14:00' }), mk({ id: 'c', time: '09:00' })];
    expect(list.sort(compareTasks).map((t) => t.id)).toEqual(['c', 'a', 'b']);
  });
  it('geciken: geçmiş, yapılmamış, tek seferlik', () => {
    const tasks = [
      mk({ id: 'old', date: '2026-12-10' }),
      mk({ id: 'oldDone', date: '2026-12-10', done: { '2026-12-10': '2026-12-11' } }),
      mk({ id: 'daily', date: '2026-12-10', repeat: { kind: 'daily' } }),
      mk({ id: 'today', date: '2026-12-14' }),
    ];
    expect(overdueTasks(tasks, '2026-12-14').map((t) => t.id)).toEqual(['old']);
    expect(tasksForDate(tasks, '2026-12-14').map((t) => t.id)).not.toContain('old');
  });
  it('yaklaşanlar: yarından 7 gün', () => {
    const tasks = [mk({ id: 'x', date: '2026-12-21' }), mk({ id: 'y', date: '2026-12-22' }), mk({ id: 'z', date: '2026-12-14' })];
    expect(upcoming(tasks, '2026-12-14').map((u) => u.task.id)).toEqual(['x']);
  });
  it('balon için sıradaki görev', () => {
    const tasks = [mk({ id: 'a', time: '09:00' }), mk({ id: 'b', time: '15:00' })];
    expect(nextTaskToday(tasks, '2026-12-14', new Date(2026, 11, 14, 10, 0))?.id).toBe('b');
    expect(nextTaskToday(tasks, '2026-12-14', new Date(2026, 11, 14, 16, 0))).toBeUndefined();
  });
});

const TIMES: DayTimes = { fajr: '06:00', sunrise: '07:30', dhuhr: '12:00', asr: '14:30', maghrib: '17:00', isha: '18:30' };

describe('sıradaki vakit', () => {
  const get = (d: string) => (d === '2026-12-14' || d === '2026-12-15' ? TIMES : undefined);
  it('gün içinde', () => {
    const n = nextPrayer(get, new Date(2026, 11, 14, 13, 48, 30))!;
    expect(n.name).toBe('asr');
    expect(n.minutes).toBe(42);
    expect(n.time).toBe('14:30');
  });
  it('tam vakit anında bir sonrakine geçer', () => {
    expect(nextPrayer(get, new Date(2026, 11, 14, 12, 0, 0))!.name).toBe('asr');
  });
  it('yatsıdan sonra yarının imsakı', () => {
    const n = nextPrayer(get, new Date(2026, 11, 14, 22, 0))!;
    expect(n.name).toBe('fajr');
    expect(toDateStr(n.at)).toBe('2026-12-15');
  });
  it('veri yoksa undefined', () => {
    expect(nextPrayer(() => undefined, new Date())).toBeUndefined();
  });
});

describe('zamanlayıcı ve bildirim anahtarları', () => {
  const settings = { ...DEFAULT_SETTINGS, province: '34' };
  const base = { date: '2026-12-14', times: TIMES, tasks: [] as Task[], settings };
  it('anahtar biçimi', () => {
    expect(prayerKey('2026-12-15', 'asr', 30)).toBe('prayer:2026-12-15:asr:30');
    expect(taskKey('abc', '2026-12-15', 10)).toBe('task:abc:2026-12-15:10');
  });
  it('güneş varsayılan kapalı, 5 vakit x 3 (30 dk, abdest 10 dk, vakit) = 15 aday', () => {
    const c = buildCandidates(base);
    expect(c).toHaveLength(15);
    expect(c.some((x) => x.key.includes(':sunrise:'))).toBe(false);
    expect(buildCandidates({ ...base, settings: { ...settings, sunriseNotify: true } })).toHaveLength(17);
  });
  it('metinler', () => {
    const c = buildCandidates(base);
    expect(c.find((x) => x.key === 'prayer:2026-12-14:asr:30')!.body).toBe('İkindi vaktine 30 dakika kaldı (14:30)');
    expect(c.find((x) => x.key === 'prayer:2026-12-14:asr:0')!.body).toBe('İkindi vakti girdi. Haydi namaza!');
  });
  it('vakit anında due, sonra gönderildi işaretiyle tekrar gelmez', () => {
    const c = buildCandidates(base);
    const now = new Date(2026, 11, 14, 14, 30, 10);
    const due = dueCandidates(c, now, {});
    expect(due.map((x) => x.key)).toEqual(['prayer:2026-12-14:asr:0']);
    const sent = { [due[0].key]: now.getTime() };
    expect(dueCandidates(c, new Date(2026, 11, 14, 14, 30, 40), sent)).toEqual([]);
  });
  it("5 dk'dan eski bildirimler atılır (uykudan dönüş)", () => {
    const c = buildCandidates(base);
    expect(dueCandidates(c, new Date(2026, 11, 14, 14, 36), {}).map((x) => x.key)).toEqual([]);
    expect(dueCandidates(c, new Date(2026, 11, 14, 14, 34), {}).map((x) => x.key)).toEqual(['prayer:2026-12-14:asr:0']);
  });
  it('görev: 10 dk önce + saatinde, tamamlanınca yok', () => {
    const t = mk({ id: 't1', title: 'Rapor', time: '14:00', remind: [10, 0] });
    const c = buildCandidates({ ...base, times: undefined, tasks: [t] });
    expect(c.map((x) => x.key)).toEqual(['task:t1:2026-12-14:10', 'task:t1:2026-12-14:0']);
    expect(c[1].body).toBe('Hatırlatma: Rapor (14:00)');
    expect(c[0].at.getTime()).toBe(atTime('2026-12-14', '13:50').getTime());
    expect(buildCandidates({ ...base, times: undefined, tasks: [setDone(t, '2026-12-14', true)] })).toEqual([]);
  });
  it('gün değişimi: aynı tekrarlı görev yeni gün yeni anahtar', () => {
    const t = mk({ id: 't2', time: '08:00', remind: [0], repeat: { kind: 'daily' } });
    const a = buildCandidates({ ...base, times: undefined, tasks: [t] })[0].key;
    const b = buildCandidates({ ...base, date: '2026-12-15', times: undefined, tasks: [t] })[0].key;
    expect(a).not.toBe(b);
  });
  it('pruneSent eskileri siler', () => {
    const now = new Date(2026, 11, 14);
    const out = pruneSent({ a: now.getTime() - 10 * 86400_000, b: now.getTime() - 1000 }, now);
    expect(Object.keys(out)).toEqual(['b']);
  });
  it('günaydın özeti', () => {
    expect(dailySummaryText([mk({ id: 'a', title: 'Süt al' }), mk({ id: 'b', title: 'Ara' })], 'İkindi 15:12')).toBe(
      'Hayırlı sabahlar! Bugün 2 işiniz var: Süt al, Ara. Sıradaki vakit: İkindi 15:12.',
    );
    expect(dailySummaryText([])).toContain('işiniz görünmüyor');
  });
});

describe('haftalık puantaj', () => {
  it('haftanın başı Pazartesi', () => {
    expect(weekStart('2026-12-20')).toBe('2026-12-14'); // Pazar
    expect(weekStart('2026-12-14')).toBe('2026-12-14');
    expect(weekStart('2026-12-17')).toBe('2026-12-14');
  });
  it('kalem yoksa null', () => {
    expect(weekScore([], '2026-12-14', '2026-12-17')).toBeNull();
  });
  it('1 / 0,5 / 0 ve bugünün bitmemişi düşürmez', () => {
    const tasks = [
      mk({ id: 'a', date: '2026-12-14', done: { '2026-12-14': '2026-12-14' } }), // 1
      mk({ id: 'b', date: '2026-12-15', done: { '2026-12-15': '2026-12-16' } }), // 0.5
      mk({ id: 'c', date: '2026-12-15' }), // 0
      mk({ id: 'd', date: '2026-12-17' }), // bugün, bitmemiş: sayılmaz
      mk({ id: 'e', date: '2026-12-18' }), // gelecek: sayılmaz
    ];
    expect(weekScore(tasks, '2026-12-14', '2026-12-17')).toBe(50); // 1.5/3
  });
  it('bugün tamamlanan bugünkü görev 1 puan', () => {
    const t = mk({ id: 'd', date: '2026-12-17', done: { '2026-12-17': '2026-12-17' } });
    expect(weekScore([t], '2026-12-14', '2026-12-17')).toBe(100);
  });
  it('tekrarlı görev her gün ayrı kalem', () => {
    const t = mk({ id: 'r', date: '2026-12-14', repeat: { kind: 'daily' }, done: { '2026-12-14': '2026-12-14' } });
    expect(weekScore([t], '2026-12-14', '2026-12-17')).toBe(33); // 1 / 3 (14,15,16 geçmiş)
  });
  it('ruh hali eşikleri', () => {
    expect(moodFromScore(null)).toBe('normal');
    expect(moodFromScore(80)).toBe('happy');
    expect(moodFromScore(79)).toBe('normal');
    expect(moodFromScore(50)).toBe('normal');
    expect(moodFromScore(49)).toBe('sad');
  });
  it('fark metni', () => {
    expect(scoreDelta(82, 75)).toBe('+7');
    expect(scoreDelta(60, 63)).toBe('-3');
    expect(scoreDelta(60, null)).toBeNull();
  });
});

describe('namaz verisi', () => {
  it('81 il, benzersiz plaka, geçerli koordinat', () => {
    expect(PROVINCES).toHaveLength(81);
    expect(new Set(PROVINCES.map((p) => p.id)).size).toBe(81);
    expect(findProvince('34')!.name).toBe('İstanbul');
    expect(findProvince('17')!.name).toBe('Çanakkale');
    expect(findProvince('81')!.name).toBe('Düzce');
    for (const p of PROVINCES) {
      expect(p.lat).toBeGreaterThan(35.5);
      expect(p.lat).toBeLessThan(42.5);
      expect(p.lon).toBeGreaterThan(25.5);
      expect(p.lon).toBeLessThan(45);
    }
  });
  it('çevrimdışı hesap makul ve sıralı', async () => {
    const t = await computeOffline(41.01, 28.98, '2026-06-21');
    const order = [t.fajr, t.sunrise, t.dhuhr, t.asr, t.maghrib, t.isha];
    for (const v of order) expect(v).toMatch(/^\d\d:\d\d$/);
    expect([...order].sort()).toEqual(order);
  });
  it('Aladhan takvimi ayrıştırılır', () => {
    const json = {
      data: [{
        timings: { Fajr: '05:12 (+03)', Sunrise: '06:40 (+03)', Dhuhr: '12:05 (+03)', Asr: '15:12 (+03)', Maghrib: '17:30 (+03)', Isha: '18:55 (+03)', Imsak: '05:02 (+03)' },
        date: { gregorian: { date: '15-12-2026' } },
      }],
    };
    expect(parseAladhanCalendar(json)['2026-12-15']).toEqual({ fajr: '05:12', sunrise: '06:40', dhuhr: '12:05', asr: '15:12', maghrib: '17:30', isha: '18:55' });
    expect(() => parseAladhanCalendar({ data: [] })).toThrow();
    expect(() => parseAladhanCalendar({ data: [{ timings: { Fajr: 'x' }, date: { gregorian: { date: '15-12-2026' } } }] })).toThrow();
  });
});
