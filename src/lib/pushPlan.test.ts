import { describe, expect, it } from 'vitest';
import {
  allowedPushEndpoint,
  DEFAULT_PUSH_PREFS,
  istanbulTime,
  istanbulToday,
  normalizePushPrefs,
  planPush,
  type PushPrefs,
} from './pushPlan';
import type { DayTimes, Task } from './types';

const sampleTimes: DayTimes = {
  fajr: '06:40',
  sunrise: '08:15',
  dhuhr: '12:58',
  asr: '15:25',
  maghrib: '17:42',
  isha: '19:10',
};

const allPrefs: PushPrefs = {
  prayerAtTime: true,
  prayerBefore30: true,
  tasks: true,
  deadlines: true,
};

const task = (extra: Partial<Task> = {}): Task => ({
  id: 'synthetic',
  title: 'Kitap',
  date: '2026-12-22',
  time: '14:00',
  repeat: { kind: 'none' },
  remind: [10, 0],
  done: {},
  ...extra,
});

const deadlineTask = (extra: Partial<Task> = {}): Task => ({
  id: 'synthetic',
  title: 'Proje raporu',
  date: '2026-12-23',
  repeat: { kind: 'none' },
  remind: [],
  done: {},
  deadline: true,
  ...extra,
});

describe('son teslim bildirim planı (planPush)', () => {
  it.each([
    [7, '2026-12-16', 'Proje raporu: 7 gün kaldı.'],
    [3, '2026-12-20', 'Proje raporu: 3 gün kaldı.'],
    [1, '2026-12-22', 'Proje raporu: Yarın.'],
    [0, '2026-12-23', 'Proje raporu: Bugün son gün.'],
  ])('plans at %s days with expected body and tab', (n, today, body) => {
    const plan = planPush({
      tasks: [deadlineTask()],
      prefs: DEFAULT_PUSH_PREFS,
      times: {},
      now: new Date(`${today}T09:00:00+03:00`),
      sent: new Set(),
    });
    expect(plan).toMatchObject([{
      key: `deadline:synthetic:2026-12-23:${n}`,
      title: 'Seyit · Son teslim',
      body,
      tab: 'tasks',
    }]);
  });

  it('only sends deadlines between 09:00 and 21:59 Istanbul time', () => {
    const run = (iso: string) => planPush({
      tasks: [deadlineTask()],
      prefs: DEFAULT_PUSH_PREFS,
      times: {},
      now: new Date(iso),
      sent: new Set(),
    });
    expect(run('2026-12-22T08:59:59+03:00')).toEqual([]);
    expect(run('2026-12-22T09:00:00+03:00')).toHaveLength(1);
    expect(run('2026-12-22T21:59:59+03:00')).toHaveLength(1);
    expect(run('2026-12-22T22:00:00+03:00')).toEqual([]);
  });

  it('skips other days, sent keys, done, deleted, repeating, non-deadline and overdue tasks', () => {
    const base = { prefs: DEFAULT_PUSH_PREFS, times: {}, sent: new Set<string>() };
    expect(planPush({ ...base, tasks: [deadlineTask()], now: new Date('2026-12-18T10:00:00+03:00') })).toEqual([]);
    expect(planPush({
      ...base,
      tasks: [deadlineTask()],
      now: new Date('2026-12-22T10:00:00+03:00'),
      sent: new Set(['deadline:synthetic:2026-12-23:1']),
    })).toEqual([]);
    expect(planPush({
      ...base,
      tasks: [
        deadlineTask({ done: { '2026-12-23': '2026-12-22' } }),
        deadlineTask({ id: 'd', deleted: true }),
        deadlineTask({ id: 'r', repeat: { kind: 'daily' } }),
        deadlineTask({ id: 'n', deadline: undefined }),
      ],
      now: new Date('2026-12-22T10:00:00+03:00'),
    })).toEqual([]);
    expect(planPush({ ...base, tasks: [deadlineTask()], now: new Date('2026-12-24T10:00:00+03:00') })).toEqual([]);
  });

  it('uses the Istanbul calendar day and clock', () => {
    expect(istanbulToday(new Date('2026-12-22T21:30:00Z'))).toBe('2026-12-23');
    expect(istanbulToday(new Date('2026-12-22T20:59:00Z'))).toBe('2026-12-22');
    expect(istanbulTime(new Date('2026-12-22T00:00:00Z'))).toEqual({ hour: 3, minute: 0 });
    expect(istanbulTime(new Date('2026-12-22T21:00:00Z'))).toEqual({ hour: 0, minute: 0 });
  });
});

describe('namaz ve vazife bildirim planı (planPush)', () => {
  it('plans prayer at time and 30 minutes before, excluding sunrise', () => {
    const times = { '2026-12-22': sampleTimes };
    expect(planPush({
      tasks: [],
      prefs: allPrefs,
      times,
      now: new Date('2026-12-22T12:58:00+03:00'),
      sent: new Set(),
    })).toMatchObject([{
      key: 'push:prayer:2026-12-22:dhuhr:0',
      title: 'Seyit · Namaz',
      body: 'Öğle vakti girdi (12.58). Haydi namaza!',
      tab: 'prayers',
    }]);

    expect(planPush({
      tasks: [],
      prefs: allPrefs,
      times,
      now: new Date('2026-12-22T12:28:00+03:00'),
      sent: new Set(),
    })).toMatchObject([{
      key: 'push:prayer:2026-12-22:dhuhr:30',
      title: 'Seyit · Namaz',
      body: 'Öğle vaktine 30 dakika kaldı (12.58).',
      tab: 'prayers',
    }]);

    // Güneş vakti (08:15) ne vaktinde ne 30 dk önce bildirilir.
    expect(planPush({
      tasks: [],
      prefs: allPrefs,
      times,
      now: new Date('2026-12-22T08:15:00+03:00'),
      sent: new Set(),
    })).toEqual([]);
    expect(planPush({
      tasks: [],
      prefs: allPrefs,
      times,
      now: new Date('2026-12-22T07:45:00+03:00'),
      sent: new Set(),
    })).toEqual([]);
  });

  it('plans task reminders at time and before with exact format', () => {
    const at10Before = planPush({
      tasks: [task()],
      prefs: allPrefs,
      times: {},
      now: new Date('2026-12-22T13:50:00+03:00'),
      sent: new Set(),
    });
    expect(at10Before).toMatchObject([{
      key: 'push:task:synthetic:2026-12-22:14:00:10',
      title: 'Seyit · Vazife',
      body: 'Kitap, 10 dakika sonra (14.00)',
      tab: 'tasks',
    }]);

    const atExact = planPush({
      tasks: [task()],
      prefs: allPrefs,
      times: {},
      now: new Date('2026-12-22T14:00:00+03:00'),
      sent: new Set(),
    });
    expect(atExact).toMatchObject([{
      key: 'push:task:synthetic:2026-12-22:14:00:0',
      title: 'Seyit · Vazife',
      body: 'Kitap (14.00)',
      tab: 'tasks',
    }]);
  });

  it('enforces exact 0..10 min window boundaries (0, 10m, 10m+1s, 1s early)', () => {
    const times = { '2026-12-22': sampleTimes };
    const prayerAt = (iso: string) => planPush({
      tasks: [],
      prefs: { prayerAtTime: true, prayerBefore30: false, tasks: false, deadlines: false },
      times,
      now: new Date(iso),
      sent: new Set(),
    });
    expect(prayerAt('2026-12-22T12:57:59+03:00')).toEqual([]);
    expect(prayerAt('2026-12-22T12:58:00+03:00')).toHaveLength(1);
    expect(prayerAt('2026-12-22T13:07:59+03:00')).toHaveLength(1);
    expect(prayerAt('2026-12-22T13:08:00+03:00')).toEqual([]);

    const taskAt = (iso: string) => planPush({
      tasks: [task({ remind: [0] })],
      prefs: { prayerAtTime: false, prayerBefore30: false, tasks: true, deadlines: false },
      times: {},
      now: new Date(iso),
      sent: new Set(),
    });
    expect(taskAt('2026-12-22T13:59:59+03:00')).toEqual([]);
    expect(taskAt('2026-12-22T14:00:00+03:00')).toHaveLength(1);
    expect(taskAt('2026-12-22T14:09:59+03:00')).toHaveLength(1);
    expect(taskAt('2026-12-22T14:10:00+03:00')).toEqual([]);
  });

  it('handles midnight transitions from yesterday and into tomorrow', () => {
    // Dün 23:58 vazifesi bugün 00:05'te hâlâ 10 dk penceresinde.
    const lateYesterday = planPush({
      tasks: [task({ id: 'late', date: '2026-12-22', time: '23:58', remind: [0] })],
      prefs: allPrefs,
      times: { '2026-12-22': { ...sampleTimes, isha: '23:56' } },
      now: new Date('2026-12-23T00:05:00+03:00'),
      sent: new Set(),
    });
    expect(lateYesterday.map(i => i.key)).toEqual([
      'push:prayer:2026-12-22:isha:0',
      'push:task:late:2026-12-22:23:58:0',
    ]);

    // Yarın 00:10 vazife ve imsak 30 dk öncesi bugün 23:45'te pencere içinde.
    const earlyTomorrow = planPush({
      tasks: [task({ id: 'early', date: '2026-12-23', time: '00:10', remind: [30] })],
      prefs: allPrefs,
      times: { '2026-12-23': { ...sampleTimes, fajr: '00:10' } },
      now: new Date('2026-12-22T23:45:00+03:00'),
      sent: new Set(),
    });
    expect(earlyTomorrow.map(i => i.key)).toEqual([
      'push:prayer:2026-12-23:fajr:30',
      'push:task:early:2026-12-23:00:10:30',
    ]);
  });

  it('computes Istanbul wall times accurately from UTC instants', () => {
    // 09:58Z === 12:58+03:00 (Öğle); 11:00Z === 14:00+03:00 (Vazife).
    const atUtcNoon = planPush({
      tasks: [task()],
      prefs: allPrefs,
      times: { '2026-12-22': sampleTimes },
      now: new Date('2026-12-22T09:58:00Z'),
      sent: new Set(),
    });
    expect(atUtcNoon.map(i => i.key)).toEqual(['push:prayer:2026-12-22:dhuhr:0']);

    const atUtcTask = planPush({
      tasks: [task({ remind: [0] })],
      prefs: allPrefs,
      times: { '2026-12-22': sampleTimes },
      now: new Date('2026-12-22T11:00:00Z'),
      sent: new Set(),
    });
    expect(atUtcTask.map(i => i.key)).toEqual(['push:task:synthetic:2026-12-22:14:00:0']);
  });

  it('saati değişen vazife yeni saatinde yeniden haber verilir', () => {
    const run = (time: string, iso: string, sent: string[]) => planPush({ tasks: [task({ time, remind: [0] })], prefs: allPrefs, times: {}, now: new Date(iso), sent: new Set(sent) }).map((i) => i.key);
    const first = run('09:00', '2026-12-22T09:00:00+03:00', []);
    expect(first).toHaveLength(1);
    expect(run('15:00', '2026-12-22T15:00:00+03:00', first)).toHaveLength(1);
  });

  it('respects sent keys and disabled preference flags', () => {
    const times = { '2026-12-22': sampleTimes };
    expect(planPush({
      tasks: [task({ time: '12:58', remind: [0] }), deadlineTask()],
      prefs: allPrefs,
      times,
      now: new Date('2026-12-22T12:58:00+03:00'),
      sent: new Set([
        'push:prayer:2026-12-22:dhuhr:0',
        'push:task:synthetic:2026-12-22:12:58:0',
        'deadline:synthetic:2026-12-23:1',
      ]),
    })).toEqual([]);

    expect(planPush({
      tasks: [task({ time: '12:58', remind: [0] }), deadlineTask()],
      prefs: { prayerAtTime: false, prayerBefore30: false, tasks: false, deadlines: false },
      times,
      now: new Date('2026-12-22T12:58:00+03:00'),
      sent: new Set(),
    })).toEqual([]);

    // DEFAULT_PUSH_PREFS has prayerBefore30 = false.
    expect(planPush({
      tasks: [],
      prefs: DEFAULT_PUSH_PREFS,
      times,
      now: new Date('2026-12-22T12:28:00+03:00'),
      sent: new Set(),
    })).toEqual([]);
  });

  it('skips done, partial, skipped, deleted and timeless tasks, and handles monthly recurrence', () => {
    const now = new Date('2026-02-28T14:00:00+03:00');
    const plan = planPush({
      tasks: [
        task({ id: 'done', date: '2026-02-28', remind: [0], done: { '2026-02-28': '2026-02-28' } }),
        task({ id: 'part', date: '2026-02-28', remind: [0], partial: { '2026-02-28': '2026-02-28' } }),
        task({ id: 'skip', date: '2026-02-01', repeat: { kind: 'daily' }, remind: [0], skip: { '2026-02-28': true } }),
        task({ id: 'del', date: '2026-02-28', remind: [0], deleted: true }),
        task({ id: 'notime', date: '2026-02-28', time: undefined, remind: [0] }),
        // Ayın 31'i olan aylık vazife Şubat 28'de çalar.
        task({ id: 'monthly31', title: 'Fatura', date: '2026-01-31', repeat: { kind: 'monthly' }, remind: [0] }),
      ],
      prefs: allPrefs,
      times: {},
      now,
      sent: new Set(),
    });
    expect(plan).toMatchObject([{
      key: 'push:task:monthly31:2026-02-28:14:00:0',
      title: 'Seyit · Vazife',
      body: 'Fatura (14.00)',
      tab: 'tasks',
    }]);
  });

  it('clips client-supplied titles to 120 characters and skips corrupt entries without dropping valid ones', () => {
    const longTitle = 'A'.repeat(160);
    const plan = planPush({
      tasks: [
        null as unknown as Task,
        { id: 'broken-no-repeat' } as unknown as Task,
        { id: 'broken-done', title: 'Bozuk', date: '2026-12-22', time: '12:58', repeat: { kind: 'none' }, remind: [0], done: null } as unknown as Task,
        task({ id: 'bad-time', time: '25:99', remind: [0] }),
        task({ id: 'bad-remind', time: '12:58', remind: ['x' as unknown as 0, -5 as unknown as 0, 0] }),
        task({ id: 'long', title: longTitle, time: '12:58', remind: [0] }),
        deadlineTask({ id: 'long-dl', title: longTitle }),
      ],
      prefs: { prayerAtTime: 'corrupt', prayerBefore30: false, tasks: true, deadlines: true } as unknown as PushPrefs,
      times: {
        '2026-12-22': {
          fajr: '99:99',
          sunrise: '08:15',
          dhuhr: '12:58',
          asr: null as unknown as string,
          maghrib: 'bad',
          isha: '19:10',
        },
        'bad-date': null as unknown as DayTimes,
      },
      now: new Date('2026-12-22T12:58:00+03:00'),
      sent: new Set(),
    });

    expect(plan.map(i => i.key).sort()).toEqual([
      'deadline:long-dl:2026-12-23:1',
      'push:prayer:2026-12-22:dhuhr:0',
      'push:task:bad-remind:2026-12-22:12:58:0',
      'push:task:long:2026-12-22:12:58:0',
    ]);
    const expectedClipped = `${'A'.repeat(119)}…`;
    expect(expectedClipped).toHaveLength(120);
    expect(plan.find(i => i.key.includes(':long:'))!.body).toBe(`${expectedClipped} (12.58)`);
    expect(plan.find(i => i.key.includes(':long-dl:'))!.body).toBe(`${expectedClipped}: Yarın.`);
    expect(normalizePushPrefs(null)).toEqual(DEFAULT_PUSH_PREFS);
    expect(planPush({
      tasks: [task()],
      prefs: allPrefs,
      times: {},
      now: new Date('invalid'),
      sent: new Set(),
    })).toEqual([]);
  });
});

describe('abonelik adresi', () => {
  it.each(['https://fcm.googleapis.com/fcm/send/x', 'https://web.push.apple.com/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-par02p.notify.windows.com/w/?token=x'])('bilinen servis: %s', (u) => expect(allowedPushEndpoint(u)).toBe(true));
  it.each(['http://fcm.googleapis.com/x', 'https://169.254.169.254/x', 'https://fcm.googleapis.com.kotu.net/x', 'https://kotupush.apple.com.net/', 'https://xpush.apple.com/', 'https://fcm.googleapis.com:8443/x', 'https://a@fcm.googleapis.com/', '', null])('reddedilir: %s', (u) => expect(allowedPushEndpoint(u)).toBe(false));
});

describe('geciken bildirim', () => {
  const at = (now: string, extra = {}) => planPush({ tasks: [], times: { '2026-12-22': sampleTimes }, prefs: allPrefs, sent: new Set<string>(), now: new Date(now), ...extra });
  it('vakit bildirimi sonraki vakte kadar bekler, yatsı 4 saat', () => {
    expect(at('2026-12-22T12:58:00+03:00')[0]).toMatchObject({ ttl: 147 * 60, topic: 'seyit-namaz', late: 'Öğle vakti: 12.58.', at: Date.parse('2026-12-22T12:58:00+03:00') });
    expect(at('2026-12-22T06:40:00+03:00')[0].ttl).toBe(95 * 60);
    expect(at('2026-12-22T19:10:00+03:00')[0].ttl).toBe(4 * 3600);
  });
  it('30 dakika uyarısı vakit girince düşer', () => {
    expect(at('2026-12-22T12:28:00+03:00')[0]).toMatchObject({ ttl: 30 * 60, at: Date.parse('2026-12-22T12:28:00+03:00') });
  });
  it('vazife bir saat bekler ve başka vazifenin yerine geçmez', () => {
    const [i] = at('2026-12-22T13:50:00+03:00', { tasks: [task()], times: {} });
    expect(i).toMatchObject({ ttl: 600, late: 'Kitap (14.00)' }); expect(i.topic).toBeUndefined();
    expect(at('2026-12-22T13:50:00+03:00', { tasks: [task({ remind: [10] })], times: {} })[0].ttl).toBe(3600);
    expect(at('2026-12-22T14:00:00+03:00', { tasks: [task()], times: {} })[0].ttl).toBe(3600);
  });
});
