import type { Platform, StorageAdapter } from '../platform/types';
import { debtCounts, editTasks, mergeValue, migrateDebt, obj, rebaseTasks, stampValue, taskEdits, SYNC_KEYS, unstamp, validValue, type StampedMap, type SyncKey, type SyncValue } from './merge';
import type { Task } from '../lib/types';
import { patchAreas, type Areas, type AreasPatch } from '../lib/areas';
import { patchDefter, type Defter } from '../lib/defter';

export interface Session {
  access_token: string; refresh_token: string; expires_at: number;
  user: { id: string; email: string };
}
export interface Row { key: SyncKey; value: SyncValue; updated_at: string }
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validSession(s: unknown): s is Session {
  return obj(s) && typeof s.access_token === 'string' && !!s.access_token && typeof s.refresh_token === 'string' && !!s.refresh_token &&
    typeof s.expires_at === 'number' && Number.isFinite(s.expires_at) && s.expires_at > 0 && obj(s.user) &&
    typeof s.user.id === 'string' && uuid.test(s.user.id) && typeof s.user.email === 'string' && s.user.email.length <= 254;
}
export function supabaseOrigin(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && /^[a-z0-9-]+\.supabase\.co$/.test(u.hostname) && !u.username && !u.password && !u.port && u.pathname === '/' && !u.search && !u.hash ? u.origin : null;
  } catch { return null; }
}
// Supabase's default e-mail template only carries a sign-in link (no code); accept that link pasted on desktop.
export function parseVerifyLink(input: string, origin: string): { token: string; type: string } | null {
  try {
    const u = new URL(input.trim());
    if (u.origin !== origin || u.username || u.password || u.pathname !== '/auth/v1/verify') return null;
    const token = u.searchParams.get('token') ?? '', type = u.searchParams.get('type') ?? '';
    return /^[A-Za-z0-9_-]{10,200}$/.test(token) && ['magiclink', 'signup', 'email'].includes(type) ? { token, type } : null;
  } catch { return null; }
}
export const BACKOFF = [60000, 120000, 300000, 600000];
export class SyncClient {
  session: Session | null = null;
  retryAt = 0;
  private failures = 0;
  private refreshing: Promise<boolean> | null = null;
  readonly origin: string;
  private pending: { email: string; at: number } | null = null;
  constructor(url: string, private key: string, private transport: typeof globalThis.fetch, private persist: (s: Session | null) => Promise<void>, private now = Date.now, private authStore?: StorageAdapter) {
    const origin = supabaseOrigin(url);
    if (!origin || !key) throw new Error('Geçersiz senkron ayarı');
    this.origin = origin;
  }
  private async request(path: string, method: string, body?: unknown, auth?: string): Promise<unknown> {
    const ctl = new AbortController();
    const limit = new Promise<never>((_, reject) => ctl.signal.addEventListener('abort', () => reject(new Error('timeout')), { once: true }));
    const timer = setTimeout(() => ctl.abort(), 10000);
    try {
      return await Promise.race([(async () => {
        const r = await this.transport(this.origin + path, {
          method, signal: ctl.signal, redirect: 'error',
          headers: { apikey: this.key, Authorization: `Bearer ${auth ?? this.key}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        if (r.status === 204 || (method === 'POST' && path.startsWith('/rest/'))) return null;
        return r.json();
      })(), limit]);
    } finally { clearTimeout(timer); }
  }
  private fail(): void { this.retryAt = this.now() + BACKOFF[Math.min(this.failures++, BACKOFF.length - 1)]; }
  private async getPending(): Promise<{ email: string; at: number } | null> {
    const p = this.authStore ? await this.authStore.get('syncPending') : this.pending;
    return obj(p) && typeof p.email === 'string' && typeof p.at === 'number' && p.at <= this.now() && this.now() - p.at < 3600000 ? p as { email: string; at: number } : null;
  }
  private async savePending(p: { email: string; at: number } | null): Promise<void> {
    this.pending = p;
    if (this.authStore) { await this.authStore.set('syncPending', p); await this.authStore.save(); }
  }
  private async hasSession(): Promise<boolean> {
    return !!this.session || !!(this.authStore && validSession(await this.authStore.get('syncSession')));
  }
  private async acceptLogin(raw: unknown, pending: { email: string; at: number }): Promise<boolean> {
    const accept = async () => {
      const current = await this.getPending();
      if (await this.hasSession() || !current || current.email !== pending.email || current.at !== pending.at || !obj(raw) || !obj(raw.user) || typeof raw.user.email !== 'string' || raw.user.email.toLowerCase() !== current.email) return false;
      if (!await this.accept(raw)) return false;
      await this.savePending(null);
      return true;
    };
    return this.authStore ? stored(this.authStore, accept) : accept();
  }
  private async accept(raw: unknown): Promise<boolean> {
    if (obj(raw) && raw.expires_at === undefined && typeof raw.expires_in === 'number') raw = { ...raw, expires_at: Math.floor(this.now() / 1000) + raw.expires_in };
    if (!validSession(raw)) return false;
    this.session = { access_token: raw.access_token, refresh_token: raw.refresh_token, expires_at: raw.expires_at, user: { id: raw.user.id, email: raw.user.email } };
    await this.persist(this.session);
    return true;
  }
  async otp(email: string): Promise<boolean> {
    email = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return false;
    try {
      const prepare = async () => { if (await this.hasSession()) return false; await this.savePending({ email, at: this.now() }); return true; };
      if (!await (this.authStore ? stored(this.authStore, prepare) : prepare())) return false;
      await this.request('/auth/v1/otp', 'POST', { email, create_user: true }); return true;
    } catch { return false; }
  }
  async verify(email: string, token: string): Promise<boolean> {
    const p = await this.getPending();
    if (!p || await this.hasSession() || p.email !== email.trim().toLowerCase() || !/^\d{6,8}$/.test(token)) return false;
    try { return await this.acceptLogin(await this.request('/auth/v1/verify', 'POST', { type: 'email', email: p.email, token }), p); } catch { return false; }
  }
  async verifyLink(input: string): Promise<boolean> {
    const link = parseVerifyLink(input, this.origin);
    const p = await this.getPending();
    if (!link || !p || await this.hasSession()) return false;
    try { return await this.acceptLogin(await this.request('/auth/v1/verify', 'POST', { type: link.type, token_hash: link.token }), p); } catch { return false; }
  }
  /** Phone flow: the e-mail link redirects to the PWA with tokens in the URL fragment. */
  async fromRedirect(hash: string): Promise<boolean> {
    const p = await this.getPending();
    if (!p || await this.hasSession()) return false;
    const q = new URLSearchParams(hash.replace(/^#/, ''));
    const access = q.get('access_token'), refresh = q.get('refresh_token'), expires = Number(q.get('expires_at'));
    if (!access || !refresh || !Number.isFinite(expires)) return false;
    try {
      const user = await this.request('/auth/v1/user', 'GET', undefined, access);
      return await this.acceptLogin({ access_token: access, refresh_token: refresh, expires_at: expires, user }, p);
    } catch { return false; }
  }
  private async authorized(): Promise<Session | null> {
    if (!this.session) return null;
    if (this.session.expires_at * 1000 > this.now() + 60000) return this.session;
    this.refreshing ??= (async () => {
      const previous = this.session;
      const raw = await this.request('/auth/v1/token?grant_type=refresh_token', 'POST', { refresh_token: previous!.refresh_token });
      if (this.session !== previous) return false; // disconnected while refresh was in flight
      if (!obj(raw) || !obj(raw.user) || raw.user.id !== previous!.user.id) throw new Error('session');
      return this.accept(raw);
    })().finally(() => { this.refreshing = null; });
    if (!await this.refreshing) throw new Error('session');
    return this.session;
  }
  async pull(): Promise<Row[] | null> {
    if (this.now() < this.retryAt) return null;
    try {
      const session = await this.authorized();
      if (!session) return null;
      const raw = await this.request('/rest/v1/seyit_kv?select=key,value,updated_at', 'GET', undefined, session.access_token);
      if (!Array.isArray(raw)) throw new Error('shape');
      // Daha yeni bir sürümün yazdığı bilinmeyen kayıtlar atlanır; eşitleme bu yüzden durmaz.
      const known = raw.filter(r => !obj(r) || typeof r.key !== 'string' || SYNC_KEYS.includes(r.key as SyncKey));
      if (!known.every(r => obj(r) && SYNC_KEYS.includes(r.key as SyncKey) && typeof r.updated_at === 'string' && Number.isFinite(Date.parse(r.updated_at)) && validValue(r.key as SyncKey, r.value)) || new Set(known.map(r => r.key)).size !== known.length) throw new Error('shape');
      return known as Row[];
    } catch { this.fail(); return null; }
  }
  async push(rows: Row[]): Promise<boolean> {
    if (this.now() < this.retryAt || !rows.every(r => SYNC_KEYS.includes(r.key) && validValue(r.key, r.value))) return false;
    try {
      const session = await this.authorized();
      if (!session) return false;
      await this.request('/rest/v1/seyit_kv', 'POST', rows.map(r => ({ ...r, user_id: session.user.id })), session.access_token);
      this.failures = 0; this.retryAt = 0; return true;
    } catch { this.fail(); return false; }
  }
  /** Oturumlu istek: yalnız bildirim tabloları ve bildirim işlevi (aynı Supabase kökeni). */
  async call(path: string, method: 'GET' | 'POST' | 'DELETE', body?: unknown): Promise<unknown> {
    if (!/^\/(rest\/v1\/seyit_push_subs|rest\/v1\/seyit_push_prefs|functions\/v1\/deadline-push)(\?|$)/.test(path)) throw new Error('path');
    const session = await this.authorized();
    if (!session) throw new Error('session');
    return this.request(path, method, body, session.access_token);
  }
  async disconnect(): Promise<void> {
    const old = this.session;
    this.session = null;
    await this.savePending(null);
    await this.persist(null); // clear local credentials even when offline
    if (old) void this.request('/auth/v1/logout?scope=local', 'POST', {}, old.access_token).catch(() => undefined);
  }
}

// A short serialized write queue prevents overlapping local changes and a pull from losing edits.
const queues = new WeakMap<StorageAdapter, Promise<unknown>>();
export function stored<T>(store: StorageAdapter, fn: () => Promise<T>): Promise<T> {
  const work = (queues.get(store) ?? Promise.resolve()).then(() => typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request('seyit-sync', fn) : fn());
  queues.set(store, work.catch(() => undefined));
  return work;
}
const META = 'syncMeta';
type Meta = Partial<Record<SyncKey, StampedMap>>;
async function initializeDebt(store: StorageAdapter, meta: Meta): Promise<void> {
  meta.kazaLogged ??= stampValue('kazaLogged', await store.get('kazaLogged') ?? {});
  meta.kaza = migrateDebt(meta.kaza ?? stampValue('kaza', await store.get('kaza') ?? {}), meta.kazaLogged);
}
export async function nextStamp(store: StorageAdapter, meta: Meta): Promise<number> {
  const tasks = await store.get<Task[]>('tasks') ?? [];
  let observed = await store.get<number>('syncClock') ?? 0;
  for (const map of Object.values(meta)) for (const stamp of Object.values(map)) observed = Math.max(observed, stamp.t);
  for (const task of tasks) {
    observed = Math.max(observed, task.updatedAt ?? 0);
    for (const t of Object.values(task.doneAt ?? {})) observed = Math.max(observed, t);
  }
  const now = Math.max(Date.now(), observed + 1);
  await store.set('syncClock', now);
  return now;
}
export async function writeLocal(store: StorageAdapter, key: string, value: unknown): Promise<boolean> {
  if (!SYNC_KEYS.includes(key as SyncKey)) return stored(store, async () => {
    await store.set(key, value); await store.save(); return false;
  });
  return writeLocalBatch(store, { [key]: value });
}
export async function writeLocalBatch(store: StorageAdapter, changes: Record<string, unknown>): Promise<boolean> {
  return stored(store, async () => {
    const meta = await store.get<Meta>(META) ?? {};
    const oldMeta = JSON.stringify(meta);
    await initializeDebt(store, meta);
    const now = await nextStamp(store, meta);
    if (obj(changes.prayerEdit)) {
      const { date, name, answer } = changes.prayerEdit;
      const key = `${date}:${name}`;
      if (!validValue('prayerDone', { [key]: { v: true, t: now } }) || !['prayed', 'missed', 'unknown'].includes(String(answer))) return false;
      const done = { ...await store.get<Record<string, true>>('prayerDone') };
      const logged = { ...await store.get<Record<string, true>>('kazaLogged') };
      delete done[key]; delete logged[key];
      if (answer === 'prayed') done[key] = true;
      if (answer === 'missed') logged[key] = true;
      changes = { prayerDone: done, kazaLogged: logged };
    }
    if (obj(changes.defterEdit)) changes = { defter: patchDefter(await store.get<Defter>('defter') ?? {}, changes.defterEdit) };
    if (obj(changes.areasEdit)) changes = { areas: patchAreas(await store.get<Areas>('areas') ?? {}, changes.areasEdit as AreasPatch) };
    if (obj(changes.taskEdit)) {
      const { base, next } = changes.taskEdit as { base: Task[]; next: Task[] };
      changes = { tasks: rebaseTasks(await store.get<Task[]>('tasks') ?? [], base, next) };
    }
    let changed = false;
    // An explicit prayer answer stamps BOTH sides, including a previously absent opposite answer.
    if (obj(changes.prayerDone) && obj(changes.kazaLogged)) {
      const oldDone = await store.get<Record<string, true>>('prayerDone') ?? {};
      const oldLogged = await store.get<Record<string, true>>('kazaLogged') ?? {};
      const all = new Set([...Object.keys(oldDone), ...Object.keys(oldLogged), ...Object.keys(changes.prayerDone), ...Object.keys(changes.kazaLogged)]);
      for (const k of all) if (oldDone[k] !== changes.prayerDone[k] || oldLogged[k] !== changes.kazaLogged[k]) {
        for (const name of ['prayerDone', 'kazaLogged'] as const) {
          meta[name] ??= stampValue(name, name === 'prayerDone' ? oldDone : oldLogged);
          meta[name]![k] = { v: (changes[name] as Record<string, unknown>)[k] ?? null, t: now };
        }
      }
    }
    if (changes.kazaPayment) {
      const name = String(changes.kazaPayment);
      if (Object.hasOwn(debtCounts({}, {}), name) && debtCounts(meta.kaza!, meta.kazaLogged!)[name as keyof ReturnType<typeof debtCounts>] > 0)
        meta.kaza!['payment:' + crypto.randomUUID()] = { v: name, t: now };
    }
    const target = obj(changes.kazaEdit) ? changes.kazaEdit : undefined;
    const manual = target ? { [String(target.name)]: target.value } : !('kazaLogged' in changes) && obj(changes.kaza) ? changes.kaza : {};
    for (const [name, value] of Object.entries(manual)) {
      if (!(Object.hasOwn(debtCounts({}, {}), name)) || typeof value !== 'number' || !Number.isFinite(value)) continue;
      const current = debtCounts(meta.kaza!, meta.kazaLogged!)[name as keyof ReturnType<typeof debtCounts>];
      const desired = Math.max(0, Math.min(99999, Math.round(value)));
      if (desired !== current) {
        const misses = Object.entries(meta.kazaLogged!).filter(([k, s]) => k.endsWith(':' + name) && s.v === true).length;
        const payments = Object.entries(meta.kaza!).filter(([k, s]) => k.startsWith('payment:') && s.v === name).length;
        meta.kaza![name] = { v: desired - misses + payments, t: now };
      }
    }
    for (const [key, original] of Object.entries(changes)) {
      if (['kaza', 'kazaEdit', 'kazaPayment'].includes(key)) continue;
      let value = original;
      const oldValue = await store.get(key);
      if (key === 'tasks') {
        value = editTasks(oldValue as Task[] ?? [], value as Task[], now);
        changed ||= JSON.stringify(oldValue ?? []) !== JSON.stringify(value);
      }
      if (SYNC_KEYS.includes(key as SyncKey) && key !== 'tasks') {
        const k = key as SyncKey;
        const previous = meta[k] ?? stampValue(k, await store.get(key) ?? (k === 'specialDays' ? [] : {}));
        meta[k] = stampValue(k, value, previous, now);
      }
      await store.set(key, value);
    }
    await store.set('kaza', debtCounts(meta.kaza!, meta.kazaLogged!));
    if (Object.keys(meta).length) await store.set(META, meta);
    await store.save();
    return changed || oldMeta !== JSON.stringify(meta);
  });
}

export function taskCommitter(read: () => Task[], update: (tasks: Task[]) => void, save: (edits: Task[], base: Task[]) => Promise<void>, load: () => Promise<Task[]>) {
  let queue: Promise<void> = Promise.resolve(), revision = 0, pending = 0;
  return {
    get revision() { return revision; },
    get pending() { return pending > 0; },
    async commit(next: Task[]): Promise<void> {
      const base = read(), edits = taskEdits(base, next), current = ++revision;
      pending++;
      update(next);
      const work = queue.catch(() => undefined).then(() => save(edits, base));
      queue = work;
      try {
        await work;
        const latest = await load();
        if (current === revision) update(latest);
      } finally { pending--; }
    },
  };
}

export interface SyncController {
  client: SyncClient;
  run(): Promise<void>;
  schedule(): void;
  disconnect(): Promise<void>;
}
let controller: SyncController | null = null;
export const getSync = (): SyncController | null => controller;
export async function installSync(store: StorageAdapter, platform: Platform): Promise<void> {
  const hash = typeof location === 'undefined' ? '' : location.hash;
  const fragment = new URLSearchParams(hash.replace(/^#/, ''));
  const redirect = fragment.has('access_token') || fragment.has('refresh_token');
  if (redirect) history.replaceState(null, '', location.pathname + location.search);
  await stored(store, async () => {
    const meta = await store.get<Meta>(META) ?? {};
    await initializeDebt(store, meta);
    await store.set(META, meta);
    await store.set('kaza', debtCounts(meta.kaza!, meta.kazaLogged!));
    await store.save();
  });
  const env = import.meta.env;
  if (!env.VITE_SUPABASE_ANON_KEY || !supabaseOrigin(env.VITE_SUPABASE_URL ?? '')) return;
  const client = new SyncClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, platform.fetch, async session => { await store.set('syncSession', session); await store.save(); }, Date.now, store);
  const session = await store.get('syncSession');
  if (validSession(session)) client.session = session;
  let debounce: ReturnType<typeof setTimeout> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let busy = false, again = false, epoch = 0;
  const hidden = (): boolean => typeof document !== 'undefined' && document.hidden;
  async function exchange(): Promise<void> {
    // Reload credentials after acquiring the cross-window lock (refresh tokens rotate).
    const latest = await store.get('syncSession');
    if (!validSession(latest)) return;
    client.session = latest;
    const generation = epoch;
    const remote = await client.pull();
    if (!remote || generation !== epoch || !client.session) return;
    const owner = await store.get<string>('syncOwner');
    const switching = !!owner && owner !== client.session.user.id;
    const meta = switching ? {} as Meta : await store.get<Meta>(META) ?? {};
    if (!switching) await initializeDebt(store, meta);
    const remoteLogged = remote.find(r => r.key === 'kazaLogged')?.value as StampedMap ?? {};
    const out: Row[] = [];
    for (const key of SYNC_KEYS) {
      const empty = key === 'tasks' || key === 'specialDays' ? [] : {};
      const local = await store.get(key) ?? empty;
      const wire = switching ? (key === 'tasks' ? [] : {}) : key === 'tasks' ? (local as Task[]).map(t => ({ ...t, updatedAt: t.updatedAt ?? 0 })) : meta[key] ?? stampValue(key, local);
      let other = remote.find(r => r.key === key)?.value ?? (key === 'tasks' ? [] : {});
      if (key === 'kaza' && remote.some(r => r.key === key)) other = migrateDebt(other as StampedMap, remoteLogged);
      if (key === 'kaza' && switching && !remote.some(r => r.key === key)) other = migrateDebt({}, {});
      const merged = mergeValue(key, wire, other);
      if (!validValue(key, merged)) continue;
      if (key === 'tasks') await store.set(key, merged);
      else {
        meta[key] = merged as StampedMap;
        if (key !== 'kaza') {
          const decoded = unstamp(key, merged as StampedMap);
          // Keep device-only settings; reset portable settings when changing accounts.
          let device = obj(local) ? { ...local } : {};
          if (switching && key === 'settings') for (const k of Object.keys(stampValue('settings', {}))) delete device[k];
          await store.set(key, key === 'settings' ? { ...device, ...(decoded as object) } : decoded);
        }
      }
      out.push({ key, value: merged, updated_at: new Date().toISOString() });
    }
    await store.set('kaza', debtCounts(meta.kaza!, meta.kazaLogged!));
    await store.set(META, meta);
    await nextStamp(store, meta);
    // Sahiplik, uzak veri yerelde benimsendiği anda yazılır (push başarısına bağlı değil):
    // aksi halde ilk POST düşerse sonraki hesap değişimi algılanmaz ve eski hesabın verisi yenisine gider.
    await store.set('syncOwner', client.session.user.id);
    await store.save();
    if (generation !== epoch || !client.session) return;
    // A changed account's first exchange adopts remote data and never uploads the old account.
    if (!switching) await client.push(out);
    await platform.emit('state-changed');
  }

  const run = async (): Promise<void> => {
    if (busy) { again = true; return; }
    busy = true;
    clearTimeout(retry);
    try {
      const current = await store.get('syncSession');
      client.session = validSession(current) ? current : null;
      if (!client.session) return;
      await stored(store, exchange);
    } catch { /* local storage/network failures must not interrupt the app */ }
    finally {
      busy = false;
      if (client.retryAt > Date.now() && client.session) retry = setTimeout(() => void run(), client.retryAt - Date.now());
      else if (again) { again = false; if (hidden()) void run(); else controller?.schedule(); }
    }
  };
  controller = {
    client, run,
    schedule() { clearTimeout(debounce); debounce = client.session ? setTimeout(() => { debounce = undefined; void run(); }, hidden() ? 0 : 2500) : undefined; },
    async disconnect() { epoch++; clearTimeout(debounce); clearTimeout(retry); await stored(store, () => client.disconnect()); await platform.emit('sync-auth'); },
  };
  if (redirect) {
    if (await client.fromRedirect(hash)) await platform.emit('sync-auth');
  }
  await platform.listen('sync-local', () => controller?.schedule());
  await platform.listen('sync-auth', async () => {
    epoch++;
    const current = await store.get('syncSession');
    client.session = validSession(current) ? current : null;
    clearTimeout(debounce); clearTimeout(retry);
    if (client.session) void run();
  });
  await platform.onFocus(() => void run());
  if (typeof document !== 'undefined') {
    // Telefonda uygulama kapatılınca zamanlayıcı durur; bekleyen değişiklik sunucuya ulaşmazsa bildirim de gelmez.
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden || debounce === undefined) return;
      clearTimeout(debounce); debounce = undefined;
      void run();
    });
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => void run());
    window.setInterval(() => { if (client.session) void run(); }, 15 * 60000);
  }
  void run();
}
