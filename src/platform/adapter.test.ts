import { describe, expect, it } from 'vitest';
import { platform, webStore } from './web';
import { prayerAnswer } from './prayer';
import { EMPTY_KAZA } from '../lib/kaza';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { shellVersion } from '../../vite.config';

describe('service worker cache boundary', () => {
  const worker = (online = false) => {
    const handlers = new Map<string, (event: unknown) => void>();
    const cached = new Map<string, Response>();
    const requests: string[] = [], removed: string[] = [];
    const cache = { async addAll(urls: string[]) { for (const url of urls) cached.set(url, new Response('shell')); }, async match(url: string) { return cached.get(url); } };
    let skipped = 0, claimed = 0;
    const self = { location: { href: 'https://synthetic.invalid/seyit-web/sw.js' }, addEventListener: (name: string, fn: (e: unknown) => void) => handlers.set(name, fn), skipWaiting: async () => { skipped++; }, clients: { claim: async () => { claimed++; } } };
    runInNewContext(readFileSync('sw.js', 'utf8').replace('__SHELL__', JSON.stringify(['index.html', 'assets/synthetic.js'])).replace('__VERSION__', 'test'), {
      self, URL, Set, Promise,
      caches: { open: async () => cache, keys: async () => ['seyit-shell-older', 'seyit-shell-old', 'unrelated-cache'], delete: async (k: string) => { removed.push(k); } },
      fetch: async (req: { url: string }) => { requests.push(req.url); if (online) return new Response('fresh html'); throw new Error('offline'); },
    });
    return { handlers, requests, cached, removed, lifecycle: () => ({ skipped, claimed }) };
  };
  it('serves the cached shell offline below a Pages prefix', async () => {
    const w = worker(); let work: Promise<unknown> | undefined;
    w.handlers.get('install')!({ waitUntil: (p: Promise<unknown>) => { work = p; } }); await work;
    let result: Promise<Response> | undefined;
    w.handlers.get('fetch')!({ request: { method: 'GET', mode: 'navigate', url: 'https://synthetic.invalid/seyit-web/?tab=tasks' }, respondWith: (p: Promise<Response>) => { result = p; } });
    expect(await (await result)!.text()).toBe('shell'); expect(w.requests).toEqual(['https://synthetic.invalid/seyit-web/?tab=tasks']);
  });
  it('takes over at once and keeps the previous cache for open pages', async () => {
    const w = worker(); let work: Promise<unknown> | undefined;
    w.handlers.get('install')!({ waitUntil: (p: Promise<unknown>) => { work = p; } }); await work;
    expect(w.lifecycle()).toEqual({ skipped: 1, claimed: 0 });
    expect(w.removed).toEqual([]);
    w.handlers.get('activate')!({ waitUntil: (p: Promise<unknown>) => { work = p; } }); await work;
    expect(w.removed).toEqual(['seyit-shell-older']);
    expect(w.lifecycle()).toEqual({ skipped: 1, claimed: 1 });
  });
  it('uses fresh network HTML while hashed shell assets remain cache-first', async () => {
    const w = worker(true); let work: Promise<unknown> | undefined;
    w.handlers.get('install')!({ waitUntil: (p: Promise<unknown>) => { work = p; } }); await work;
    let result: Promise<Response> | undefined;
    const request = (mode: string, path: string) => w.handlers.get('fetch')!({ request: { method: 'GET', mode, url: 'https://synthetic.invalid/seyit-web/' + path }, respondWith: (p: Promise<Response>) => { result = p; } });
    request('navigate', ''); expect(await (await result)!.text()).toBe('fresh html');
    request('cors', 'assets/synthetic.js'); expect(await (await result)!.text()).toBe('shell');
    expect(w.requests).toHaveLength(1);
  });
  it('never caches auth or API responses and only removes its own old caches', async () => {
    const w = worker(); let result: Promise<unknown> | undefined;
    w.handlers.get('fetch')!({ request: { method: 'GET', mode: 'cors', url: 'https://synthetic.supabase.co/rest/v1/seyit_kv' }, respondWith: (p: Promise<unknown>) => { result = p; } });
    await expect(result).rejects.toThrow('offline'); expect(w.cached.size).toBe(0);
    let work: Promise<unknown> | undefined;
    w.handlers.get('activate')!({ waitUntil: (p: Promise<unknown>) => { work = p; } }); await work;
    expect(w.removed).toEqual(['seyit-shell-older']);
  });
});

describe('web adapter contract', () => {
  it('survives a fresh adapter instance with isolated keys', async () => {
    const data = new Map<string, string>();
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
    const first = webStore(storage), second = webStore(storage);
    expect(await first.get('missing')).toBeUndefined();
    await first.set('water', { '2026-12-16': 2 }); await first.save();
    expect(await second.get('water')).toEqual({ '2026-12-16': 2 });
    expect(await second.get('tasks')).toBeUndefined();
    data.set('seyit:bad', 'broken'); expect(await first.get('bad')).toBeUndefined();
  });
  it('delivers typed events and unsubscribes', async () => {
    const got: unknown[] = [];
    const stop = await platform.listen<string>('synthetic', e => got.push(e.payload));
    await platform.emit('synthetic', 'a'); stop(); await platform.emit('synthetic', 'b');
    expect(got).toEqual(['a']);
  });
  it('has no mobile mascot and refuses desktop file commands', async () => {
    expect(platform.mobile).toBe(true); expect(await platform.face()).toBe('');
    await expect(platform.invoke('backup_import_latest')).rejects.toThrow();
    await expect(platform.autostart(true)).resolves.toBeUndefined();
  });
});
describe('reversible prayer history', () => {
  const date = '2026-12-15', key = date + ':fajr';
  it('can untick a previous-day prayed answer without adding a debt', () => {
    const a = prayerAnswer({}, {}, { ...EMPTY_KAZA }, date, 'fajr', 'prayed');
    const b = prayerAnswer(a.prayerDone, a.kazaLogged, a.kaza, date, 'fajr', 'unknown');
    expect(b.prayerDone).toEqual({}); expect(b.kazaLogged).toEqual({}); expect(b.kaza.fajr).toBe(0);
  });
  it('can revert a previous-day missed answer, preserving other debt', () => {
    const a = prayerAnswer({}, {}, { ...EMPTY_KAZA, fajr: 4 }, date, 'fajr', 'missed');
    const b = prayerAnswer(a.prayerDone, a.kazaLogged, a.kaza, date, 'fajr', 'unknown');
    expect(a.kaza.fajr).toBe(5); expect(b.kaza.fajr).toBe(4); expect(b.kazaLogged).toEqual({});
  });
  it('switches missed to prayed and back consistently, without double counting', () => {
    let a = prayerAnswer({}, {}, { ...EMPTY_KAZA }, date, 'fajr', 'missed');
    a = prayerAnswer(a.prayerDone, a.kazaLogged, a.kaza, date, 'fajr', 'missed');
    expect(a.kaza.fajr).toBe(1);
    a = prayerAnswer(a.prayerDone, a.kazaLogged, a.kaza, date, 'fajr', 'prayed');
    expect(a.prayerDone[key]).toBe(true); expect(a.kazaLogged[key]).toBeUndefined(); expect(a.kaza.fajr).toBe(0);
    a = prayerAnswer(a.prayerDone, a.kazaLogged, a.kaza, date, 'fajr', 'missed');
    expect(a.prayerDone[key]).toBeUndefined(); expect(a.kazaLogged[key]).toBe(true); expect(a.kaza.fajr).toBe(1);
  });
  it('does not underflow when an old debt was already paid', () => {
    expect(prayerAnswer({}, { [key]: true }, { ...EMPTY_KAZA }, date, 'fajr', 'unknown').kaza.fajr).toBe(0);
  });
});


describe('service worker content version', () => {
  const files = ['index.html', 'mobile.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'assets/app.js'];
  it.each(files)('changes the worker version when only %s content changes', changed => {
    const read = (file: string) => new TextEncoder().encode(file === changed ? 'changed' : 'unchanged');
    const original = shellVersion(files, () => new TextEncoder().encode('unchanged'));
    expect(shellVersion(files, read)).not.toBe(original);
    expect(shellVersion([...files].reverse(), read)).toBe(shellVersion(files, read));
  });
});
