import { describe, expect, it } from 'vitest';
import { activityBalloon, activityForTitle, currentActivity, taskEndTime } from './activity';
import { poseForTask } from './poseForTask';
import { programToTasks, type ProgramItem } from './program';
import type { Task } from './types';
import program from '../data/program.json';

describe('program başlıkları -> etkinlik', () => {
  it.each([
    ['Yemek ve dinlenme', 'stir'], ['Sabah rutini ve kahvaltı', 'stir'], ['Birinci ana öğün', 'stir'],
    ['Üniversite', 'laptop'], ['Siber güvenlik', 'laptop'], ['Yapay zekâ', 'laptop'], ['İngilizce', 'laptop'], ['Kariyer ve staj', 'laptop'],
    ['Hacı projesi', 'laptop'], ['Haftalık finans kontrolü', 'laptop'], ['Blockchain', 'laptop'], ['Gelecek haftanın planı', 'laptop'],
    ['Ağırlık antrenmanı', 'dumbbell'], ['Yürüyüş', 'walk'], ['Kitap okuma', 'book'],
    ['Serbest zaman', 'rest'], ['Mola', 'rest'], ['Dinlenme', 'rest'], ['Yemek ve kişisel zaman', 'stir'],
    ['Ev işleri ve serbest zaman', 'chores'], ['Bulaşık ve mutfak düzeni', 'chores'],
    ['Uyku hazırlığı', 'sleep'], ['Uyku', 'sleep'], ['Su tüketimi', 'water'],
  ])('%s -> %s', (title, act) => expect(activityForTitle(title)).toBe(act));
  it('eşleşmeyen null', () => expect(activityForTitle('Uyanma')).toBeNull());
  it.each([['Ders çalışma', 'book'], ['Ödev', 'book'], ['Sınav hazırlığı', 'book']])('%s -> %s', (title, act) =>
    expect(activityForTitle(title)).toBe(act));
  it('tanınmayan saatli vazife sürerken busy (esneme yok)', () => {
    const t = { id: 'x', title: 'Berber', date: '2026-12-14', time: '10:00', repeat: { kind: 'none' }, remind: [], done: {} } as unknown as Task;
    expect(currentActivity([t], '2026-12-14', new Date(2026, 11, 14, 10, 30))?.activity).toBe('busy');
    expect(currentActivity([t], '2026-12-14', new Date(2026, 11, 14, 11, 0))).toBeNull();
  });
  it('poseForTask program başlıklarında çalışır', () => {
    expect(poseForTask('Kitap okuma')).toBe('book');
    expect(poseForTask('Yürüyüş')).toBe('walk');
    expect(poseForTask('Siber güvenlik')).toBe('read');
  });
});

const task = (p: Partial<Task>): Task => ({ id: 'x', title: 'Siber güvenlik', date: '2026-12-14', repeat: { kind: 'none' }, remind: [], done: {}, ...p });

describe('şimdiki etkinlik', () => {
  const t = task({ time: '16:00', endTime: '16:50' });
  it('başlangıç dahil, bitiş hariç', () => {
    expect(currentActivity([t], '2026-12-14', new Date(2026, 11, 14, 16, 0))?.activity).toBe('laptop');
    expect(currentActivity([t], '2026-12-14', new Date(2026, 11, 14, 16, 49))?.activity).toBe('laptop');
    expect(currentActivity([t], '2026-12-14', new Date(2026, 11, 14, 16, 50))).toBeNull();
    expect(currentActivity([t], '2026-12-14', new Date(2026, 11, 14, 15, 59))).toBeNull();
  });
  it('tamamlanan görev etkinlik sayılmaz, balon metni', () => {
    expect(currentActivity([{ ...t, done: { '2026-12-14': '2026-12-14' } }], '2026-12-14', new Date(2026, 11, 14, 16, 10))).toBeNull();
    expect(activityBalloon(t)).toBe('Şimdi: Siber güvenlik (16.00–16.50)');
  });
});

describe('program.json', () => {
  const items = program as ProgramItem[];
  it('namaz satırı görev yapılmadı, aralıklar geçerli, kategoriler 12 taneden', () => {
    expect(items.some((i) => /namaz/i.test(i.title))).toBe(false);
    const cats = new Set(['Üniversite', 'Siber Güvenlik', 'Yapay Zekâ', 'İngilizce', 'Projeler ve Hacı', 'Kariyer ve Staj', 'Sağlık ve Spor', 'Maneviyat ve Kitap', 'Finans', 'Günlük Yaşam', 'Planlama ve Değerlendirme', 'Blockchain']);
    for (const i of items) {
      expect(cats.has(i.category)).toBe(true);
      if (i.endTime) expect((i.time ?? '') < i.endTime).toBe(true);
    }
  });
  it('görevlere dönüşür', () => {
    let n = 0;
    const tasks = programToTasks(items, '2026-12-14', () => `id${n++}`);
    expect(tasks).toHaveLength(items.length);
    expect(tasks.every((t) => t.source === 'program')).toBe(true);
  });
});

describe('görev bitiş saati (taskEndTime)', () => {
  it('endTime önceliklidir', () => expect(taskEndTime(task({ time: '14:00', endTime: '15:10', note: '30 dk' }))).toBe('15:10'));
  it('endTime yoksa nottaki süre', () => expect(taskEndTime(task({ time: '14:00', note: 'Esnek · 45 dk' }))).toBe('14:45'));
  it('süre de yoksa 60 dk varsayılan', () => {
    expect(taskEndTime(task({ time: '14:00' }))).toBe('15:00');
    expect(taskEndTime(task({ time: '14:00', note: 'serbest' }))).toBe('15:00');
  });
  it('gece yarısını aşan süre 23:59 ile sınırlanır, saatsiz görev null', () => {
    expect(taskEndTime(task({ time: '23:30' }))).toBe('23:59');
    expect(taskEndTime(task({}))).toBeNull();
  });
  it('bitişsiz görev tüm süre boyunca etkinliktir (kitap 14:00–15:00)', () => {
    const k = task({ title: 'Kitap okuma', time: '14:00' });
    expect(currentActivity([k], '2026-12-14', new Date(2026, 11, 14, 14, 0))?.activity).toBe('book');
    expect(currentActivity([k], '2026-12-14', new Date(2026, 11, 14, 14, 59))?.activity).toBe('book');
    expect(currentActivity([k], '2026-12-14', new Date(2026, 11, 14, 15, 0))).toBeNull();
    expect(activityBalloon(k)).toBe('Şimdi: Kitap okuma (14.00–15.00)');
  });
});

describe('anahtar kelime tablosu (gelecek vazifeler dahil)', () => {
  it.each([
    ['Spor', 'dumbbell'], ['Fitness', 'dumbbell'], ['Salon', 'dumbbell'], ['Yüzme', 'dumbbell'], ['Yoga', 'dumbbell'], ['Pilates', 'dumbbell'],
    ['Koşu', 'walk'], ['Bisiklet turu', 'walk'], ['Futbol maçı', 'walk'], ['Tenis', 'walk'], ['Doğa gezisi', 'walk'],
    ['Namaz', 'pray'], ['Sabah namazı', 'pray'], ['Zikir', 'pray'], ['Cuma', 'pray'], ['Dua', 'pray'], ['Teravih', 'pray'],
    ['Toplantı', 'laptop'], ['Yazılım geliştirme', 'laptop'], ['Rapor yazma', 'laptop'], ['Sunum hazırlığı', 'laptop'], ['İş görüşmesi', 'laptop'], ['Kodlama', 'laptop'],
    ['Alışveriş', 'chores'], ['Market', 'chores'], ['Çamaşır', 'chores'], ['Temizlik', 'chores'], ['Ütü', 'chores'],
    ['Akşam yemeği', 'stir'], ['Yemek pişirme', 'stir'], ['Mutfak', 'stir'],
    ['Kur\'an okuma', 'book'], ['Tefsir dersi', 'book'], ['Ezber', 'book'], ['Not alma', 'book'], ['Araştırma', 'book'],
    ['Film', 'rest'], ['Oyun', 'rest'], ['Şekerleme', 'sleep'], ['Su içme', 'water'], ['Su', 'water'],
  ])('%s -> %s', (title, act) => expect(activityForTitle(title)).toBe(act));
  it('kısa kökler başka sözcüklere takılmaz', () => {
    expect(activityForTitle('Sunum')).toBe('laptop'); // "su" değil
    expect(activityForTitle('Kasım planı')).toBe('laptop'); // "kas" değil, plan
    expect(activityForTitle('İstanbul')).toBeNull();
    expect(activityForTitle('Uyanma')).toBeNull();
  });
});

describe('elle seçim önceliği', () => {
  const at = (h: number, m = 0): Date => new Date(2026, 11, 14, h, m);
  it('act varsa başlığı ezer, auto/yok ise tablo, tablo da yoksa busy', () => {
    const base = { time: '10:00', title: 'Spor' };
    expect(currentActivity([task({ ...base, act: 'book' })], '2026-12-14', at(10, 5))?.activity).toBe('book');
    expect(currentActivity([task({ ...base, act: 'auto' })], '2026-12-14', at(10, 5))?.activity).toBe('dumbbell');
    expect(currentActivity([task(base)], '2026-12-14', at(10, 5))?.activity).toBe('dumbbell');
    expect(currentActivity([task({ time: '10:00', title: 'Berber' })], '2026-12-14', at(10, 5))?.activity).toBe('busy');
    expect(currentActivity([task({ time: '10:00', title: 'Berber', act: 'pray' })], '2026-12-14', at(10, 5))?.activity).toBe('pray');
  });
});

describe('bitiş = sonraki vazifenin başlangıcı', () => {
  const mk = (id: string, title: string, time: string): Task =>
    ({ id, title, date: '2026-12-14', time, repeat: { kind: 'none' }, remind: [], done: {} }) as unknown as Task;
  const tasks = [mk('a', 'Kitap okuma', '14:00'), mk('b', 'Spor', '16:30')];
  it('ilk vazife ikinci başlayana dek sürer', () => {
    const c = currentActivity(tasks, '2026-12-14', new Date(2026, 11, 14, 16, 0));
    expect(c?.activity).toBe('book');
    expect(c?.end).toBe('16:30');
    expect(currentActivity(tasks, '2026-12-14', new Date(2026, 11, 14, 16, 30))?.activity).toBe('dumbbell');
  });
  it('son vazife: nottaki süre ya da 60 dk', () => {
    expect(taskEndTime(tasks[1], tasks)).toBe('17:30');
    expect(taskEndTime(tasks[0], tasks)).toBe('16:30');
  });
});
