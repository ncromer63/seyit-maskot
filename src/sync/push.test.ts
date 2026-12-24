import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SyncClient, type Session } from './client';
import {
  DEFAULT_PUSH_PREFS,
  disablePush,
  enablePush,
  getPushPrefs,
  pushState,
  savePushPrefs,
  uploadPushTimes,
} from './push';
import { shiftDate } from '../lib/pushPlan';
import type { DayTimes } from '../lib/types';

const url = 'https://synthetic-project.supabase.co';
const session: Session = {
  access_token: 'synthetic-access',
  refresh_token: 'synthetic-refresh',
  expires_at: 4000000000,
  user: { id: '00000000-0000-4000-8000-000000000001', email: 'synthetic@example.invalid' },
};

const dayTimes: DayTimes = {
  fajr: '06:40',
  sunrise: '08:15',
  dhuhr: '12:58',
  asr: '15:25',
  maghrib: '17:42',
  isha: '19:10',
};

const jsonRes = (body: unknown, status = 200) =>
  new Response(status === 204 ? null : JSON.stringify(body), { status });

function makeClient(fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonRes([]))) {
  const client = new SyncClient(url, 'synthetic-anon', fetcher, async () => {}, () => 100000);
  client.session = { ...session };
  return { client, fetcher };
}

function makeStorage() {
  const map = new Map<string, string>([['seyit-push-user', session.user.id]]);
  const storage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); },
  };
  vi.stubGlobal('localStorage', storage);
  return { map, storage };
}

function stubPushEnv(opts: { subscribed?: boolean; permission?: NotificationPermission } = {}) {
  const { subscribed = true, permission = 'granted' } = opts;
  const sub = {
    endpoint: 'https://push.example.invalid/sub/1',
    toJSON: () => ({ endpoint: 'https://push.example.invalid/sub/1', keys: { p256dh: 'synthetic-p256dh', auth: 'synthetic-auth' } }),
    unsubscribe: vi.fn(async () => true),
  };
  let currentSub: typeof sub | null = subscribed ? sub : null;
  const pushManager = {
    getSubscription: vi.fn(async () => currentSub),
    subscribe: vi.fn(async () => { currentSub = sub; return sub; }),
  };
  vi.stubGlobal('window', { PushManager: {}, Notification: {} });
  vi.stubGlobal('navigator', { serviceWorker: { ready: Promise.resolve({ pushManager }) } });
  vi.stubGlobal('Notification', {
    permission,
    requestPermission: vi.fn(async () => permission),
  });
  return { sub, pushManager };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SyncClient.call allowlist', () => {
  it('allows seyit_push_prefs and rejects arbitrary paths', async () => {
    const { client } = makeClient(vi.fn<typeof fetch>().mockImplementation(async () => jsonRes([])));
    await expect(client.call('/rest/v1/seyit_push_prefs', 'GET')).resolves.toEqual([]);
    await expect(client.call('/rest/v1/seyit_push_prefs?select=prefs', 'GET')).resolves.toEqual([]);
    await expect(client.call('/rest/v1/seyit_push_prefs_extra', 'GET')).rejects.toThrow('path');
    await expect(client.call('/rest/v1/seyit_push_prefs/1', 'GET')).rejects.toThrow('path');
    await expect(client.call('/rest/v1/seyit_kv', 'GET')).rejects.toThrow('path');
  });
});

describe('push prefs and times sync', () => {
  it('returns defaults when row is absent and repairs corrupt fields', async () => {
    const { client: empty } = makeClient(vi.fn<typeof fetch>().mockResolvedValue(jsonRes([])));
    expect(await getPushPrefs(empty)).toEqual(DEFAULT_PUSH_PREFS);

    const { client: partial } = makeClient(vi.fn<typeof fetch>().mockResolvedValue(jsonRes([
      { prefs: { prayerAtTime: 'bad', prayerBefore30: true, tasks: false, deadlines: 42 } },
    ])));
    expect(await getPushPrefs(partial)).toEqual({
      prayerAtTime: true,
      prayerBefore30: true,
      tasks: false,
      deadlines: true,
    });
  });

  it('savePushPrefs sends only prefs and updated_at without touching times', async () => {
    const { client, fetcher } = makeClient(vi.fn<typeof fetch>().mockResolvedValue(jsonRes(null, 204)));
    const next = { prayerAtTime: false, prayerBefore30: true, tasks: true, deadlines: false };
    await savePushPrefs(client, next);

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBe(`${url}/rest/v1/seyit_push_prefs`);
    expect(fetcher.mock.calls[0][1]!.method).toBe('POST');
    const body = JSON.parse(fetcher.mock.calls[0][1]!.body as string) as Record<string, unknown>;
    expect(body.prefs).toEqual(next);
    expect(typeof body.updated_at).toBe('string');
    expect('times' in body).toBe(false);
  });

  it('uploadPushTimes skips when pushState is not on', async () => {
    makeStorage();
    stubPushEnv({ subscribed: false });
    const { client, fetcher } = makeClient();
    const uploaded = await uploadPushTimes(client, { '2026-12-22': dayTimes }, new Date('2026-12-22T10:00:00+03:00'));
    expect(uploaded).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('uploadPushTimes uploads at most 62 days from today, skips identical content and never overwrites prefs', async () => {
    const { map } = makeStorage();
    stubPushEnv({ subscribed: true });
    const { client, fetcher } = makeClient(vi.fn<typeof fetch>().mockResolvedValue(jsonRes(null, 204)));
    const now = new Date('2026-12-22T10:00:00+03:00');
    const times: Record<string, DayTimes> = {};
    // 2 gün geçmiş + 70 gün ileri (toplam 72 gün)
    for (let i = -2; i < 70; i++) times[shiftDate('2026-12-22', i)] = dayTimes;
    times['2026-12-25'] = { ...dayTimes, dhuhr: 'bad' }; // bozuk gün atlanır

    expect(await uploadPushTimes(client, times, now)).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetcher.mock.calls[0][1]!.body as string) as { times: Record<string, DayTimes>; prefs?: unknown };
    expect('prefs' in body).toBe(false);
    const uploadedDates = Object.keys(body.times).sort();
    expect(uploadedDates[0]).toBe('2026-12-22');
    expect(uploadedDates.at(-1)).toBe(shiftDate('2026-12-22', 61));
    expect(uploadedDates).toHaveLength(61); // 62 gün içinden 1 bozuk gün çıkarıldı
    expect(uploadedDates).not.toContain('2026-12-21');
    expect(uploadedDates).not.toContain(shiftDate('2026-12-22', 62));
    expect(map.has('seyit-push-times')).toBe(true);

    // Aynı içerikle ikinci çağrı istek atmaz.
    expect(await uploadPushTimes(client, times, now)).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(1);

    // Vakit değişince yeniden yükler.
    const changed = { ...times, '2026-12-22': { ...dayTimes, dhuhr: '12:59' } };
    expect(await uploadPushTimes(client, changed, now)).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('uploadPushTimes falls back on HTTP 400 when initial insert requires prefs', async () => {
    makeStorage();
    stubPushEnv({ subscribed: true });
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonRes({ code: '23502' }, 400))
      .mockResolvedValueOnce(jsonRes([]))
      .mockResolvedValueOnce(jsonRes(null, 204));
    const { client } = makeClient(fetcher);

    expect(await uploadPushTimes(client, { '2026-12-22': dayTimes }, new Date('2026-12-22T10:00:00+03:00'))).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(3);
    const retryBody = JSON.parse(fetcher.mock.calls[2][1]!.body as string) as Record<string, unknown>;
    expect(retryBody.prefs).toEqual(DEFAULT_PUSH_PREFS);
    expect(retryBody.times).toEqual({ '2026-12-22': dayTimes });
  });

  it('başka hesapla açılmış abonelik açık sayılmaz', async () => {
    const { map } = makeStorage();
    stubPushEnv({ subscribed: true });
    const { client } = makeClient();
    expect(await pushState(client)).toBe('on');
    map.set('seyit-push-user', 'baska');
    expect(await pushState(client)).toBe('off');
  });

  it('sunucuya ulaşılamasa da kapatınca tarayıcı aboneliği iptal edilir', async () => {
    makeStorage();
    const { sub } = stubPushEnv({ subscribed: true });
    const { client } = makeClient(vi.fn<typeof fetch>().mockImplementation(() => new Promise(() => undefined))); // yanıt hiç gelmez
    void disablePush(client);
    await new Promise((r) => setTimeout(r, 20));
    expect(sub.unsubscribe).toHaveBeenCalled();
  });

  it('enablePush creates prefs row only if absent; disablePush clears times digest', async () => {
    const { map } = makeStorage();
    stubPushEnv({ subscribed: false });
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const target = String(input);
      if (target.includes('deadline-push?public-key')) return jsonRes({ publicKey: 'c3ludGhldGljLXZhcGlkLXB1YmxpYy1rZXk' });
      if (target.includes('seyit_push_prefs?select=prefs')) return jsonRes([]);
      if (init?.method === 'POST' || init?.method === 'DELETE') return jsonRes(null, 204);
      return jsonRes([]);
    });
    const { client } = makeClient(fetcher);

    expect(await enablePush(client)).toBe('on');
    const posts = fetcher.mock.calls.filter(c => c[1]?.method === 'POST');
    expect(posts.map(c => c[0])).toEqual([
      `${url}/rest/v1/seyit_push_subs`,
      `${url}/rest/v1/seyit_push_prefs`,
    ]);

    // Mevcut prefs satırı varsa üzerine yazılmaz.
    fetcher.mockClear();
    fetcher.mockImplementation(async (input, init) => {
      const target = String(input);
      if (target.includes('deadline-push?public-key')) return jsonRes({ publicKey: 'c3ludGhldGljLXZhcGlkLXB1YmxpYy1rZXk' });
      if (target.includes('seyit_push_prefs?select=prefs')) return jsonRes([{ prefs: { prayerAtTime: false, prayerBefore30: true, tasks: false, deadlines: false } }]);
      if (init?.method === 'POST' || init?.method === 'DELETE') return jsonRes(null, 204);
      return jsonRes([]);
    });
    expect(await enablePush(client)).toBe('on');
    expect(fetcher.mock.calls.filter(c => String(c[0]).includes('seyit_push_prefs') && c[1]?.method === 'POST')).toHaveLength(0);

    map.set('seyit-push-times', 'cached-digest');
    await disablePush(client);
    expect(map.has('seyit-push-times')).toBe(false);
  });
});

describe('sw.js lifecycle, cache retention and notification routing', () => {
  function loadSw(version: string, shell: string[], existingCaches: Record<string, Record<string, Response>> = {}) {
    const raw = readFileSync(resolve('sw.js'), 'utf8')
      .replace('__VERSION__', version)
      .replace('__SHELL__', JSON.stringify(shell));
    const listeners = new Map<string, (e: unknown) => void>();
    const store = new Map<string, Map<string, Response>>();
    for (const [name, entries] of Object.entries(existingCaches)) {
      store.set(name, new Map(Object.entries(entries)));
    }
    const cachesMock = {
      open: vi.fn(async (name: string) => {
        if (!store.has(name)) store.set(name, new Map());
        const map = store.get(name)!;
        return {
          addAll: vi.fn(async (urls: string[]) => { for (const u of urls) map.set(u, new Response('cached:' + u)); }),
          match: vi.fn(async (key: string) => map.get(key)),
        };
      }),
      keys: vi.fn(async () => [...store.keys()]),
      delete: vi.fn(async (name: string) => store.delete(name)),
    };
    const showNotification = vi.fn(async () => {});
    const skipWaiting = vi.fn(async () => {});
    const claim = vi.fn(async () => {});
    const openWindow = vi.fn(async () => null);
    const windows: Array<{ url: string; focus: ReturnType<typeof vi.fn>; postMessage: ReturnType<typeof vi.fn> }> = [];
    const selfMock = {
      location: { href: 'https://example.invalid/seyit-web/sw.js' },
      addEventListener: (name: string, fn: (e: unknown) => void) => listeners.set(name, fn),
      skipWaiting,
      registration: { showNotification },
      clients: {
        claim,
        matchAll: vi.fn(async () => windows),
        openWindow,
      },
    };
    const fetchMock = vi.fn(async (req: Request | string) => new Response('net:' + (typeof req === 'string' ? req : req.url)));
    new Function('self', 'caches', 'fetch', raw)(selfMock, cachesMock, fetchMock);
    const dispatch = async (name: string, extra: Record<string, unknown> = {}) => {
      let waited: Promise<unknown> = Promise.resolve();
      let responded: Promise<Response> | undefined;
      listeners.get(name)!({
        ...extra,
        waitUntil: (p: Promise<unknown>) => { waited = p; },
        respondWith: (p: Promise<Response>) => { responded = p; },
      });
      await waited;
      return responded ? await responded : undefined;
    };
    return { store, cachesMock, showNotification, skipWaiting, claim, openWindow, windows, fetchMock, dispatch };
  }

  it('calls skipWaiting on install, keeps one previous shell cache and claims clients on activate', async () => {
    const oldChunk = 'https://example.invalid/seyit-web/assets/old-chunk.js';
    const sw = loadSw('v3', ['index.html', 'assets/new-chunk.js'], {
      'seyit-shell-v1': { 'https://example.invalid/seyit-web/assets/v1.js': new Response('v1') },
      'seyit-shell-v2': { [oldChunk]: new Response('v2-chunk') },
    });

    await sw.dispatch('install');
    expect(sw.skipWaiting).toHaveBeenCalledTimes(1);
    expect(sw.store.has('seyit-shell-v3')).toBe(true);

    await sw.dispatch('activate');
    expect(sw.claim).toHaveBeenCalledTimes(1);
    expect(sw.store.has('seyit-shell-v1')).toBe(false);
    expect(sw.store.has('seyit-shell-v2')).toBe(true);
    expect(sw.store.has('seyit-shell-v3')).toBe(true);

    // Açık sekme eski chunk'ı isterse 404 yerine önceki önbellekten döner.
    const hit = await sw.dispatch('fetch', { request: { method: 'GET', url: oldChunk, mode: 'cors' } });
    expect(await hit!.text()).toBe('v2-chunk');
    expect(sw.fetchMock).not.toHaveBeenCalled();
  });

  it('stores only allowed tab in notification data and routes click to existing or new window', async () => {
    const sw = loadSw('v1', ['index.html']);

    await sw.dispatch('push', {
      data: { json: () => ({ title: 'Seyit · Namaz', body: 'Öğle vakti girdi.', tag: 'k1', tab: 'prayers' }) },
    });
    expect(sw.showNotification).toHaveBeenLastCalledWith('Seyit · Namaz', expect.objectContaining({
      data: { tab: 'prayers' },
      tag: 'k1',
    }));

    await sw.dispatch('push', {
      data: { json: () => ({ title: 'Seyit', body: 'x', tab: 'settings' }) },
    });
    expect(sw.showNotification).toHaveBeenLastCalledWith('Seyit', expect.objectContaining({ data: {} }));

    // Geç ulaşan bildirim eskimiş metni göstermez; zamanında gelen asıl metni gösterir.
    for (const [ago, body] of [[60 * 60_000, 'Öğle vakti: 13.02.'], [60_000, 'Öğle vaktine 30 dakika kaldı.']] as const) {
      const at = Date.now() - ago;
      await sw.dispatch('push', { data: { json: () => ({ title: 'Seyit', body: 'Öğle vaktine 30 dakika kaldı.', late: 'Öğle vakti: 13.02.', at, tag: 'seyit-namaz' }) } });
      expect(sw.showNotification).toHaveBeenLastCalledWith('Seyit', expect.objectContaining({ body, timestamp: at, renotify: true, tag: 'seyit-namaz' }));
    }

    // Açık pencere yoksa ./?tab=<tab> açılır.
    const close = vi.fn();
    await sw.dispatch('notificationclick', { notification: { close, data: { tab: 'tasks' } } });
    expect(close).toHaveBeenCalledTimes(1);
    expect(sw.openWindow).toHaveBeenCalledWith('https://example.invalid/seyit-web/?tab=tasks');

    // Açık pencere varsa postMessage + focus.
    const win = { url: 'https://example.invalid/seyit-web/', focus: vi.fn(async () => {}), postMessage: vi.fn() };
    sw.windows.push(win);
    await sw.dispatch('notificationclick', { notification: { close, data: { tab: 'prayers' } } });
    expect(win.postMessage).toHaveBeenCalledWith({ type: 'goto-tab', tab: 'prayers' });
    expect(win.focus).toHaveBeenCalledTimes(1);
  });
});
