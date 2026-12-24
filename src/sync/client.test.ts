import { afterEach, describe, expect, it, vi } from 'vitest';
import { SyncClient, BACKOFF, parseVerifyLink, getSync, installSync, supabaseOrigin, validSession, writeLocal, writeLocalBatch, taskCommitter, type Session } from './client';
import { webStore } from '../platform/web';
import { debtCounts, mergeMaps, mergeTasks, taskEdits, type StampedMap } from './merge';
import type { Task } from '../lib/types';
import type { Platform } from '../platform/types';

const url = 'https://synthetic-project.supabase.co';
const session: Session = { access_token: 'synthetic-access', refresh_token: 'synthetic-refresh', expires_at: 4000000000, user: { id: '00000000-0000-4000-8000-000000000001', email: 'synthetic@example.invalid' } };
const row = { key: 'water', value: { '2026-12-16': { v: 3, t: 100 } }, updated_at: '2026-12-16T12:00:00Z' };
const response = (v: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(v), { status });
const make = (fetcher = vi.fn<typeof fetch>().mockResolvedValue(response([])), now = () => 100000) => {
  const save = vi.fn(async (_s: Session | null) => {});
  const client = new SyncClient(url, 'synthetic-anon', fetcher, save, now);
  client.session = { ...session };
  return { client, fetcher, save };
};
const memory = () => { const values = new Map<string, string>(); return webStore({ getItem: k => values.get(k) ?? null, setItem: (k, v) => { values.set(k, v); } }); };
const flush = async () => { for (let i = 0; i < 400; i++) await Promise.resolve(); };
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('fetch-only client', () => {
  it.each(['http://synthetic.supabase.co', 'https://synthetic.supabase.co.evil.invalid', 'https://synthetic.supabase.co/path', 'https://name:password@synthetic.supabase.co', 'https://synthetic.supabase.co:444'])('rejects other origins %s', x => expect(supabaseOrigin(x)).toBeNull());
  it('sends the OTP and verifies the returned session', async () => {
    const { client, fetcher, save } = make(vi.fn<typeof fetch>().mockResolvedValueOnce(response({})).mockResolvedValueOnce(response(session)));
    client.session = null;
    expect(await client.otp(session.user.email)).toBe(true);
    expect(JSON.parse(fetcher.mock.calls[0][1]!.body as string)).toEqual({ email: session.user.email, create_user: true });
    expect(await client.verify(session.user.email, '123456')).toBe(true);
    expect(save).toHaveBeenCalledWith(session);
    expect(JSON.parse(fetcher.mock.calls[1][1]!.body as string)).toEqual({ type: 'email', email: session.user.email, token: '123456' });
  });
  it('rejects malformed auth without persisting it', async () => {
    const { client, save } = make(vi.fn<typeof fetch>().mockResolvedValue(response({ ...session, user: {} })));
    expect(await client.verify(session.user.email, '123456')).toBe(false);
    expect(save).not.toHaveBeenCalled();
    expect(validSession({ ...session, expires_at: NaN })).toBe(false);
  });
  it('refreshes an expired token and uses it in the data request', async () => {
    const refreshed = { ...session, access_token: 'synthetic-new', refresh_token: 'synthetic-rotated' };
    const { client, fetcher, save } = make(vi.fn<typeof fetch>().mockResolvedValueOnce(response(refreshed)).mockResolvedValueOnce(response([row])));
    client.session!.expires_at = 1;
    expect(await client.pull()).toEqual([row]);
    expect(fetcher.mock.calls[0][0]).toBe(url + '/auth/v1/token?grant_type=refresh_token');
    expect(save).toHaveBeenCalledWith(refreshed);
    expect(new Headers(fetcher.mock.calls[1][1]!.headers).get('Authorization')).toBe('Bearer synthetic-new');
    expect(fetcher.mock.calls[1][1]!.redirect).toBe('error');
  });
  it('accepts expires_in and refuses a refresh for a different user', async () => {
    const { client } = make(vi.fn<typeof fetch>().mockResolvedValueOnce(response({})).mockResolvedValueOnce(response({ ...session, expires_at: undefined, expires_in: 3600 })));
    client.session = null; await client.otp(session.user.email);
    expect(await client.verify(session.user.email, '123456')).toBe(true);
    expect(client.session!.expires_at).toBe(3700);
    const other = make(vi.fn<typeof fetch>().mockResolvedValue(response({ ...session, user: { ...session.user, id: '00000000-0000-4000-8000-000000000002' } })));
    other.client.session!.expires_at = 1;
    expect(await other.client.pull()).toBeNull();
    expect(other.save).not.toHaveBeenCalled();
  });
  it.each([[{ ...row, value: { bad: true } }], [{ ...row, updated_at: 'bad' }], [row, row], { data: [] }])('rejects malformed data atomically', async raw => {
    const { client } = make(vi.fn<typeof fetch>().mockResolvedValue(response(raw)));
    expect(await client.pull()).toBeNull();
  });
  it('skips rows written by a newer version instead of stopping sync', async () => {
    const { client } = make(vi.fn<typeof fetch>().mockResolvedValue(response([row, { ...row, key: 'gelecek' }, { ...row, key: 'syncSession' }])));
    expect((await client.pull())?.map(r => r.key)).toEqual([row.key]);
  });
  it('upserts rows with explicit user id and authorization', async () => {
    const { client, fetcher } = make(vi.fn<typeof fetch>().mockResolvedValue(response(null, 204)));
    expect(await client.push([row as never])).toBe(true);
    const init = fetcher.mock.calls[0][1]!;
    expect(JSON.parse(init.body as string)[0].user_id).toBe(session.user.id);
    expect(new Headers(init.headers).get('Prefer')).toContain('resolution=merge-duplicates');
    expect(new Headers(init.headers).get('apikey')).toBe('synthetic-anon');
  });
  it('never fetches without a session or uploads invalid shapes', async () => {
    const { client, fetcher } = make(); client.session = null;
    expect(await client.pull()).toBeNull();
    expect(await client.push([])).toBe(false);
    expect(await client.push([{ ...row, value: { invalid: true } }] as never)).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('times out even if fetch ignores abort, and backs off', async () => {
    vi.useFakeTimers();
    const { client, fetcher } = make(vi.fn<typeof fetch>().mockImplementation(() => new Promise(() => {})));
    const pull = client.pull();
    await vi.advanceTimersByTimeAsync(10000);
    expect(await pull).toBeNull();
    expect(fetcher.mock.calls[0][1]!.signal!.aborted).toBe(true);
    expect(client.retryAt).toBe(160000);
  });
  it('bounds the response body read too', async () => {
    vi.useFakeTimers();
    const { client } = make(vi.fn<typeof fetch>().mockResolvedValue({ ok: true, status: 200, json: () => new Promise(() => {}) } as Response));
    const pull = client.pull();
    await vi.advanceTimersByTimeAsync(10000);
    expect(await pull).toBeNull();
  });
  it('uses 1, 2, 5, 10 minute retry delays without early requests', async () => {
    let now = 0;
    const { client, fetcher } = make(vi.fn<typeof fetch>().mockRejectedValue(new Error('offline')), () => now);
    for (const delay of [...BACKOFF, BACKOFF[3]]) {
      expect(await client.pull()).toBeNull();
      expect(client.retryAt - now).toBe(delay);
      const count = fetcher.mock.calls.length;
      expect(await client.pull()).toBeNull();
      expect(fetcher).toHaveBeenCalledTimes(count);
      now = client.retryAt;
    }
  });
  it('clears credentials locally when offline', async () => {
    const { client, save } = make(vi.fn<typeof fetch>().mockRejectedValue(new Error('offline')));
    await client.disconnect();
    expect(client.session).toBeNull(); expect(save).toHaveBeenCalledWith(null);
  });
});

describe('persistent offline queue and scheduling', () => {
  it('only marks real synchronized edits dirty', async () => {
    const store = memory();
    expect(await writeLocal(store, 'sent', { synthetic: 1 })).toBe(false);
    expect(await writeLocal(store, 'water', { '2026-12-16': 2 })).toBe(true);
    expect(await writeLocal(store, 'water', { '2026-12-16': 2 })).toBe(false);
    expect(await store.get('syncMeta')).toHaveProperty('water');
  });
  it('persists opposite prayer tombstones as one answer', async () => {
    const store = memory(), key = '2026-12-15:fajr';
    await writeLocalBatch(store, { prayerDone: { [key]: true }, kazaLogged: {}, kaza: { fajr: 0 } });
    const meta = await store.get<Record<string, Record<string, { v: unknown; t: number }>>>('syncMeta');
    expect(meta!.prayerDone[key].v).toBe(true);
    expect(meta!.kazaLogged[key]).toEqual({ v: null, t: meta!.prayerDone[key].t });
  });
  it('keeps cloud settings separate from desktop settings and debounces edits', async () => {
    vi.useFakeTimers(); vi.stubGlobal('navigator', {});
    vi.stubEnv('VITE_SUPABASE_URL', url); vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'synthetic-anon');
    const store = memory();
    await store.set('syncSession', session);
    await store.set('settings', { autostart: false, roam: true });
    const handlers = new Map<string, () => void>();
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => response(init?.method === 'POST' ? null : [{ key: 'settings', value: { userName: { v: 'Sentetik', t: 10 } }, updated_at: row.updated_at }], init?.method === 'POST' ? 204 : 200));
    const platform = { fetch: fetcher, emit: async () => {}, listen: async (name: string, fn: () => void) => { handlers.set(name, fn); return () => {}; }, onFocus: async () => () => {} } as unknown as Platform;
    await installSync(store, platform); await flush();
    expect(await store.get('settings')).toMatchObject({ autostart: false, roam: true, userName: 'Sentetik' });
    const count = fetcher.mock.calls.length;
    await writeLocal(store, 'water', { '2026-12-16': 2 });
    handlers.get('sync-local')!();
    await vi.advanceTimersByTimeAsync(2000);
    handlers.get('sync-local')!();
    await vi.advanceTimersByTimeAsync(2499);
    expect(fetcher).toHaveBeenCalledTimes(count);
    await vi.advanceTimersByTimeAsync(1); await flush();
    expect(fetcher.mock.calls.length).toBeGreaterThan(count);
    const pushed = fetcher.mock.calls.filter(c => c[1]?.method === 'POST').at(-1)![1]!.body as string;
    expect(pushed).not.toContain('autostart');
    await getSync()!.disconnect();
  });
  it('sends a waiting edit at once when the app goes to the background', async () => {
    vi.useFakeTimers(); vi.stubGlobal('navigator', {});
    vi.stubEnv('VITE_SUPABASE_URL', url); vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'synthetic-anon');
    let onVisibility = () => {};
    const doc = { hidden: false, addEventListener: (name: string, fn: () => void) => { if (name === 'visibilitychange') onVisibility = fn; } };
    vi.stubGlobal('document', doc);
    const store = memory(); await store.set('syncSession', session);
    const handlers = new Map<string, () => void>();
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => response(init?.method === 'POST' ? null : [], init?.method === 'POST' ? 204 : 200));
    const platform = { fetch: fetcher, emit: async () => {}, listen: async (name: string, fn: () => void) => { handlers.set(name, fn); return () => {}; }, onFocus: async () => () => {} } as unknown as Platform;
    await installSync(store, platform); await flush();
    const count = fetcher.mock.calls.length;
    doc.hidden = true; onVisibility(); await flush();
    expect(fetcher).toHaveBeenCalledTimes(count); // bekleyen değişiklik yoksa istek atılmaz
    doc.hidden = false;
    await writeLocal(store, 'water', { '2026-12-16': 2 });
    handlers.get('sync-local')!();
    doc.hidden = true; onVisibility(); await flush();
    const posts = fetcher.mock.calls.slice(count).filter(c => c[1]?.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(posts[0][1]!.body as string).toContain('2026-12-16');
    const after = fetcher.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5000); await flush();
    expect(fetcher).toHaveBeenCalledTimes(after); // zamanlayıcı ikinci kez göndermez
    await getSync()!.disconnect();
  });
  it('does no network work with absent keys', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', ''); vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
    const fetcher = vi.fn<typeof fetch>();
    await installSync(memory(), { fetch: fetcher } as unknown as Platform);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('pulls on focus and at 15 minutes, and stops network activity after logout', async () => {
    vi.useFakeTimers(); vi.stubGlobal('navigator', {});
    vi.stubEnv('VITE_SUPABASE_URL', url); vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'synthetic-anon');
    vi.stubGlobal('window', { addEventListener: () => {}, setInterval });
    const store = memory(); await store.set('syncSession', session);
    let focus = () => {};
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => response(init?.method === 'POST' ? null : [], init?.method === 'POST' ? 204 : 200));
    const platform = { fetch: fetcher, emit: async () => {}, listen: async () => () => {}, onFocus: async (fn: () => void) => { focus = fn; return () => {}; } } as unknown as Platform;
    await installSync(store, platform); await flush();
    const count = fetcher.mock.calls.length;
    expect(count).toBe(2);
    await vi.advanceTimersByTimeAsync(15 * 60000 - 1); await flush();
    expect(fetcher).toHaveBeenCalledTimes(count);
    await vi.advanceTimersByTimeAsync(1); await flush();
    expect(fetcher).toHaveBeenCalledTimes(count + 2);
    focus(); await flush(); expect(fetcher).toHaveBeenCalledTimes(count + 4);
    await getSync()!.disconnect(); await flush();
    const loggedOutCount = fetcher.mock.calls.length;
    focus(); await vi.advanceTimersByTimeAsync(30 * 60000); await flush();
    expect(fetcher).toHaveBeenCalledTimes(loggedOutCount);
  });
});

describe('sign-in link (default Supabase e-mail has no code)', () => {
  const link = `${url}/auth/v1/verify?token=abcdef0123456789abcdef&type=magiclink&redirect_to=https://example.invalid/`;
  it('parses only links of the configured project', () => {
    expect(parseVerifyLink(link, url)).toEqual({ token: 'abcdef0123456789abcdef', type: 'magiclink' });
    expect(parseVerifyLink(link.replace('synthetic-project', 'other'), url)).toBeNull();
    expect(parseVerifyLink(link.replace('magiclink', 'recovery'), url)).toBeNull();
    expect(parseVerifyLink('not a url', url)).toBeNull();
  });
  it('verifies a pasted link with token_hash', async () => {
    const { client, fetcher, save } = make(vi.fn<typeof fetch>().mockResolvedValueOnce(response({})).mockResolvedValueOnce(response(session)));
    client.session = null; await client.otp(session.user.email); fetcher.mockClear();
    expect(await client.verifyLink(link)).toBe(true);
    expect(JSON.parse(fetcher.mock.calls[0][1]!.body as string)).toEqual({ type: 'magiclink', token_hash: 'abcdef0123456789abcdef' });
    expect(save).toHaveBeenCalledWith(session);
  });
  it('accepts the redirect fragment after looking up the user', async () => {
    const { client, fetcher, save } = make(vi.fn<typeof fetch>().mockResolvedValueOnce(response({})).mockResolvedValueOnce(response(session.user)));
    client.session = null; await client.otp(session.user.email); fetcher.mockClear();
    expect(await client.fromRedirect(`#access_token=${session.access_token}&refresh_token=${session.refresh_token}&expires_at=${session.expires_at}&type=magiclink`)).toBe(true);
    expect(fetcher.mock.calls[0][0]).toBe(`${url}/auth/v1/user`);
    expect(save).toHaveBeenCalledWith(session);
    expect(await client.fromRedirect('#error=access_denied')).toBe(false);
  });
});

const day = '2026-12-16';
const task = (id: string): Task => ({ id, title: id, date: day, repeat: { kind: 'daily' }, remind: [], done: {} });
const hash = '#access_token=synthetic-access&refresh_token=synthetic-refresh&expires_at=4000000000';
const link = url + '/auth/v1/verify?token=abcdef0123456789&type=magiclink';
function fakeLocks() {
  let queue: Promise<unknown> = Promise.resolve();
  const request = vi.fn((_name: string, fn: () => Promise<unknown>) => {
    const work = queue.then(fn); queue = work.catch(() => undefined); return work;
  });
  vi.stubGlobal('navigator', { locks: { request } });
  return request;
}
function syncEnv() {
  vi.stubEnv('VITE_SUPABASE_URL', url); vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'synthetic-anon');
}
function syncPlatform(fetcher: typeof fetch): Platform {
  return { fetch: fetcher, emit: async () => {}, listen: async () => () => {}, onFocus: async () => () => {} } as unknown as Platform;
}

describe('login request binding', () => {
  function auth(store = memory(), user = session.user, now = () => 100000) {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (input) => response(String(input).endsWith('/user') ? user : String(input).endsWith('/verify') ? { ...session, user } : {}));
    const save = vi.fn(async (value: Session | null) => { await store.set('syncSession', value); });
    const client = new SyncClient(url, 'synthetic-anon', fetcher, save, now, store);
    return { client, fetcher, save, store };
  }
  it('persists the pending email, survives reload and clears it after success', async () => {
    const a = auth();
    expect(await a.client.otp(' Synthetic@Example.invalid ')).toBe(true);
    expect(await a.store.get('syncPending')).toEqual({ email: session.user.email, at: 100000 });
    const b = auth(a.store);
    expect(await b.client.verifyLink(link)).toBe(true);
    expect(await b.store.get('syncPending')).toBeNull();
    expect(await b.client.verifyLink(link)).toBe(false);
  });
  it.each(['link', 'fragment'] as const)('rejects an unsolicited %s without verifying or saving tokens', async method => {
    const a = auth();
    expect(await (method === 'link' ? a.client.verifyLink(link) : a.client.fromRedirect(hash))).toBe(false);
    expect(a.fetcher).not.toHaveBeenCalled(); expect(a.save).not.toHaveBeenCalled();
  });
  it.each(['link', 'fragment', 'code'] as const)('rejects a verified email mismatch for %s', async method => {
    const a = auth(memory(), { ...session.user, email: 'other@example.invalid' });
    await a.client.otp(session.user.email);
    const ok = method === 'link' ? await a.client.verifyLink(link) : method === 'fragment' ? await a.client.fromRedirect(hash) : await a.client.verify(session.user.email, '123456');
    expect(ok).toBe(false); expect(a.save).not.toHaveBeenCalled();
    expect(await a.store.get('syncSession')).toBeUndefined();
  });
  it('expires pending after exactly one hour', async () => {
    let now = 100000; const a = auth(memory(), session.user, () => now);
    await a.client.otp(session.user.email); now += 3600000;
    expect(await a.client.fromRedirect(hash)).toBe(false);
    expect(await a.client.verifyLink(link)).toBe(false);
    expect(a.save).not.toHaveBeenCalled();
  });
  it('does not silently replace an existing session in another window', async () => {
    const a = auth(); await a.client.otp(session.user.email);
    await a.store.set('syncSession', session);
    expect(await a.client.fromRedirect(hash)).toBe(false);
    expect(await a.client.verifyLink(link)).toBe(false);
    expect(await a.client.otp('other@example.invalid')).toBe(false);
    expect(a.save).not.toHaveBeenCalled();
  });
  it('invalidates an outstanding request on disconnect', async () => {
    const a = auth(); await a.client.otp(session.user.email); await a.client.disconnect();
    expect(await a.client.fromRedirect(hash)).toBe(false);
  });
  it.each([false, true])('cleans an attacker fragment even when pending exists: %s', async pending => {
    syncEnv(); fakeLocks(); const store = memory();
    if (pending) await store.set('syncPending', { email: session.user.email, at: Date.now() });
    const replaceState = vi.fn();
    vi.stubGlobal('location', { hash, pathname: '/seyit/', search: '?tab=tasks' });
    vi.stubGlobal('history', { replaceState });
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => response({ ...session.user, email: 'attacker@example.invalid' }));
    await installSync(store, syncPlatform(fetcher)); await flush();
    expect(replaceState).toHaveBeenCalledWith(null, '', '/seyit/?tab=tasks');
    expect(await store.get('syncSession')).toBeUndefined();
    expect(fetcher.mock.calls.filter(c => c[1]?.method === 'POST')).toHaveLength(0);
  });
});

describe('account ownership', () => {
  it.each([false, true])('adopts only remote data on account switch (remote tasks: %s)', async populated => {
    syncEnv(); fakeLocks(); const store = memory();
    const other = { ...session, user: { ...session.user, id: '00000000-0000-4000-8000-000000000002' } };
    await writeLocalBatch(store, { tasks: [task('private-A')], water: { [day]: 9 }, settings: { userName: 'Private A', roam: true } });
    await store.set('syncOwner', session.user.id); await store.set('syncSession', other);
    const remote = populated ? [{ key: 'tasks', value: [task('remote-B')], updated_at: row.updated_at }] : [];
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (_u, init) => response(init?.method === 'POST' ? null : remote, init?.method === 'POST' ? 204 : 200));
    await installSync(store, syncPlatform(fetcher)); await flush();
    expect(await store.get('syncOwner')).toBe(other.user.id);
    expect(fetcher.mock.calls.filter(c => c[1]?.method === 'POST')).toHaveLength(0);
    expect(await store.get('tasks')).toEqual(populated ? [{ ...task('remote-B'), updatedAt: 0 }] : []);
    expect(await store.get('water')).toEqual({});
    expect(await store.get('settings')).toEqual({ roam: true });
    await getSync()!.run();
    const pushed = fetcher.mock.calls.filter(c => c[1]?.method === 'POST').map(c => c[1]?.body).join('');
    expect(pushed).not.toContain('private-A'); expect(pushed).not.toContain('Private A');
    expect(pushed).not.toContain('"v":9');
  });
  it('records the owner even when the first upload fails, so a later account switch never uploads A to B', async () => {
    syncEnv(); fakeLocks(); const store = memory(); await store.set('tasks', [task('private-A')]); await store.set('syncSession', session);
    const failing = vi.fn<typeof fetch>().mockImplementation(async (_u, init) => response(init?.method === 'POST' ? { message: 'down' } : [], init?.method === 'POST' ? 500 : 200));
    await installSync(store, syncPlatform(failing)); await flush();
    expect(await store.get('syncOwner')).toBe(session.user.id);
    await getSync()!.disconnect();
    const other = { ...session, user: { ...session.user, id: '00000000-0000-4000-8000-000000000002' } };
    await store.set('syncSession', other);
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (_u, init) => response(init?.method === 'POST' ? null : [], init?.method === 'POST' ? 204 : 200));
    await installSync(store, syncPlatform(fetcher)); await flush();
    await getSync()!.run();
    const pushed = fetcher.mock.calls.filter(c => c[1]?.method === 'POST').map(c => String(c[1]?.body)).join('');
    expect(pushed).not.toContain('private-A');
    expect(await store.get('syncOwner')).toBe(other.user.id);
  });
  it('uploads local tasks on first pairing and records the owner', async () => {
    syncEnv(); fakeLocks(); const store = memory(); await store.set('tasks', [task('local-first')]); await store.set('syncSession', session);
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (_u, init) => response(init?.method === 'POST' ? null : [], init?.method === 'POST' ? 204 : 200));
    await installSync(store, syncPlatform(fetcher)); await flush();
    expect(await store.get('syncOwner')).toBe(session.user.id);
    expect(fetcher.mock.calls.find(c => c[1]?.method === 'POST')![1]!.body).toContain('local-first');
  });
});

describe('cross-window writes and optimistic ticks', () => {
  it('serializes two adapter instances with exchange under the same named lock', async () => {
    const locks = fakeLocks(), data = new Map<string, string>();
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
    const a = webStore(storage), b = webStore(storage);
    await Promise.all([writeLocal(a, 'water', { [day]: 2 }), writeLocal(b, 'focusLog', { [day]: 25 })]);
    const meta = await a.get<Record<string, StampedMap>>('syncMeta');
    expect(meta!.water[day].v).toBe(2); expect(meta!.focusLog[day].v).toBe(25);
    expect(await a.get('water')).toEqual({ [day]: 2 });
    expect(locks.mock.calls.every(c => c[0] === 'seyit-sync')).toBe(true);
    syncEnv(); await a.set('syncSession', session);
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (_u, init) => response(init?.method === 'POST' ? null : [], init?.method === 'POST' ? 204 : 200));
    await installSync(b, syncPlatform(fetcher)); await flush();
    expect(await a.get('water')).toEqual({ [day]: 2 });
    expect(await a.get('focusLog')).toEqual({ [day]: 25 });
  });
  it('queues a local edit behind an in-flight exchange and keeps its value and stamp', async () => {
    syncEnv(); fakeLocks(); const store = memory(); await store.set('syncSession', session);
    let release!: (value: Response) => void;
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (_u, init) => init?.method === 'POST' ? response(null, 204) : new Promise(resolve => { release = resolve; }));
    await installSync(store, syncPlatform(fetcher)); await flush();
    let finished = false;
    const write = writeLocal(store, 'water', { [day]: 8 }).then(() => { finished = true; });
    await flush(); expect(finished).toBe(false);
    release(response([row])); await write;
    expect(await store.get('water')).toEqual({ [day]: 8 });
    expect((await store.get<Record<string, StampedMap>>('syncMeta'))!.water[day].v).toBe(8);
  });
  it('keeps two immediate ticks, serializes writes and does not delete a freshly pulled task', async () => {
    fakeLocks(); const store = memory(); const initial = [task('one'), task('two')];
    await store.set('tasks', initial);
    let visible = initial, release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    let writes = 0;
    const editor = taskCommitter(() => visible, next => { visible = next; }, async edits => {
      if (++writes === 1) await gate;
      await writeLocal(store, 'tasks', edits);
    }, async () => (await store.get<Task[]>('tasks'))!);
    const first = editor.commit(visible.map(t => t.id === 'one' ? { ...t, done: { [day]: day } } : t));
    expect(visible[0].done[day]).toBe(day);
    const second = editor.commit(visible.map(t => t.id === 'two' ? { ...t, done: { [day]: day } } : t));
    await store.set('tasks', [...initial, task('fresh-remote')]);
    release(); await Promise.all([first, second]);
    expect(visible.find(t => t.id === 'one')!.done[day]).toBe(day);
    expect(visible.find(t => t.id === 'two')!.done[day]).toBe(day);
    expect(visible.find(t => t.id === 'fresh-remote')!.deleted).not.toBe(true);
    expect(visible.find(t => t.id === 'fresh-remote')!.updatedAt).toBe(0);
    expect(taskEdits(initial, initial.filter(t => t.id !== 'one'))).toEqual([{ ...initial[0], deleted: true }]);
  });
  it('restores a deleted task via taskCommitter/writeLocal after tombstone and beats a deleted remote copy', async () => {
    fakeLocks();
    const store = memory();
    const t1 = task('one'), t2 = task('two');
    await store.set('tasks', [t1, t2]);
    let visible: Task[] = [t1, t2];
    const editor = taskCommitter(
      () => visible,
      next => { visible = next; },
      async edits => { await writeLocal(store, 'tasks', edits); },
      async () => ((await store.get<Task[]>('tasks')) ?? []).filter(t => !t.deleted),
    );
    await editor.commit(visible.filter(t => t.id !== 'one'));
    expect(visible.map(t => t.id)).toEqual(['two']);
    const remoteDeleted = structuredClone((await store.get<Task[]>('tasks'))!);
    const tombstone = remoteDeleted.find(t => t.id === 'one')!;
    expect(tombstone.deleted).toBe(true);

    // Intervening edit on another task must survive undo.
    await editor.commit(visible.map(t => (t.id === 'two' ? { ...t, title: 'Updated' } : t)));

    const restored: Task = { ...t1 };
    delete restored.deleted;
    await editor.commit([...visible, restored]);
    expect(visible.map(t => t.id).sort()).toEqual(['one', 'two']);
    expect(visible.find(t => t.id === 'two')!.title).toBe('Updated');

    const localAfterUndo = (await store.get<Task[]>('tasks'))!;
    const revived = localAfterUndo.find(t => t.id === 'one')!;
    expect(revived.deleted).not.toBe(true);
    expect(revived.updatedAt!).toBeGreaterThan(tombstone.updatedAt!);

    for (const merged of [mergeTasks(localAfterUndo, remoteDeleted), mergeTasks(remoteDeleted, localAfterUndo)]) {
      const one = merged.find(t => t.id === 'one')!;
      expect(one.deleted).not.toBe(true);
      expect(one.title).toBe('one');
      expect(merged.find(t => t.id === 'two')!.title).toBe('Updated');
    }
  });
});

describe('debt events and logical clock', () => {
  it.each([0, 4])('migrates an existing debt of %s once without changing the displayed count', async count => {
    const store = memory(); await store.set('kaza', { fajr: count }); await store.set('kazaLogged', { [day + ':fajr']: true });
    await writeLocal(store, 'water', {});
    expect((await store.get<{ fajr: number }>('kaza'))!.fajr).toBe(count);
    await writeLocal(store, 'water', {});
    expect((await store.get<{ fajr: number }>('kaza'))!.fajr).toBe(count);
  });
  it('unions two devices misses and unique payments, and reverses only the selected miss', async () => {
    const a = memory(), b = memory();
    for (const store of [a, b]) await writeLocal(store, 'kaza', { fajr: 3 });
    await writeLocalBatch(a, { prayerDone: {}, kazaLogged: { [day + ':fajr']: true }, kaza: { fajr: 4 } });
    await writeLocalBatch(b, { prayerDone: {}, kazaLogged: { ['2026-12-15:fajr']: true }, kaza: { fajr: 4 } });
    await writeLocalBatch(a, { kazaPayment: 'fajr' }); await writeLocalBatch(b, { kazaPayment: 'fajr' });
    const am = (await a.get<Record<string, StampedMap>>('syncMeta'))!, bm = (await b.get<Record<string, StampedMap>>('syncMeta'))!;
    const balance = mergeMaps(am.kaza, bm.kaza), logged = mergeMaps(am.kazaLogged, bm.kazaLogged);
    expect(Object.keys(balance).filter(k => k.startsWith('payment:'))).toHaveLength(2);
    expect(debtCounts(balance, logged).fajr).toBe(3);
    await writeLocalBatch(a, { prayerDone: {}, kazaLogged: {}, kaza: { fajr: 2 } });
    const undo = (await a.get<Record<string, StampedMap>>('syncMeta'))!;
    expect(debtCounts(balance, mergeMaps(logged, undo.kazaLogged)).fajr).toBe(2);
    expect(debtCounts({}, logged).fajr).toBe(2);
    expect(debtCounts(balance, {} ).fajr).toBe(1);
  });
  it('continues above observed stamps after the wall clock moves backwards', async () => {
    vi.useFakeTimers(); vi.setSystemTime(1000000); const store = memory();
    await writeLocal(store, 'tasks', [task('clock')]);
    vi.setSystemTime(500000);
    await writeLocal(store, 'tasks', [{ ...task('clock'), title: 'newer' }]);
    expect((await store.get<Task[]>('tasks'))![0].updatedAt).toBe(1000001);
    expect(await store.get('syncClock')).toBe(1000001);
  });
});


describe('persisted event and clock integration', () => {
  it('applies prayer answers to current records under the lock', async () => {
    fakeLocks(); const data = new Map<string, string>();
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
    const a = webStore(storage), b = webStore(storage);
    await Promise.all([
      writeLocalBatch(a, { prayerEdit: { date: day, name: 'fajr', answer: 'missed' } }),
      writeLocalBatch(b, { prayerEdit: { date: '2026-12-15', name: 'fajr', answer: 'missed' } }),
    ]);
    expect((await a.get<{ fajr: number }>('kaza'))!.fajr).toBe(2);
    await writeLocalBatch(b, { prayerEdit: { date: day, name: 'fajr', answer: 'unknown' } });
    expect((await a.get<{ fajr: number }>('kaza'))!.fajr).toBe(1);
    expect(await a.get('kazaLogged')).toEqual({ '2026-12-15:fajr': true });
  });
  it('keeps payment events when manually setting a balance and never goes negative', async () => {
    const store = memory(); await writeLocal(store, 'kaza', { fajr: 1 });
    await writeLocalBatch(store, { kazaPayment: 'fajr' });
    await writeLocalBatch(store, { kazaPayment: 'fajr' });
    expect((await store.get<{ fajr: number }>('kaza'))!.fajr).toBe(0);
    await writeLocalBatch(store, { kazaEdit: { name: 'fajr', value: 6 } });
    const meta = (await store.get<Record<string, StampedMap>>('syncMeta'))!;
    expect(Object.keys(meta.kaza).filter(k => k.startsWith('payment:'))).toHaveLength(1);
    expect(debtCounts(meta.kaza, meta.kazaLogged).fajr).toBe(6);
  });
  it('observes future remote stamps before the next local edit, which survives later pulls', async () => {
    vi.useFakeTimers(); vi.setSystemTime(1000000); syncEnv(); fakeLocks();
    const store = memory(); await store.set('syncSession', session);
    const remote = [
      { key: 'tasks', value: [{ ...task('clock'), title: 'Z', updatedAt: 87400000 }], updated_at: row.updated_at },
      { key: 'settings', value: { userName: { v: 'Z', t: 87400000 } }, updated_at: row.updated_at },
    ];
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (_u, init) => response(init?.method === 'POST' ? null : remote, init?.method === 'POST' ? 204 : 200));
    await installSync(store, syncPlatform(fetcher)); await flush();
    expect((await store.get<Task[]>('tasks'))![0].updatedAt).toBe(87400000);
    await writeLocal(store, 'tasks', [{ ...task('clock'), title: 'A' }]);
    await writeLocal(store, 'settings', { userName: 'A' });
    await getSync()!.run();
    expect((await store.get<Task[]>('tasks'))![0].title).toBe('A');
    expect((await store.get<{ userName: string }>('settings'))!.userName).toBe('A');
    vi.setSystemTime(1001000); // ilerleyen saat + değişmeyen uzak kayıt (eskiden hareketli sınır onu yeniden kazandırıyordu)
    await getSync()!.run();
    expect((await store.get<Task[]>('tasks'))![0].title).toBe('A');
    expect((await store.get<{ userName: string }>('settings'))!.userName).toBe('A');
    await getSync()!.disconnect();
  });
});
