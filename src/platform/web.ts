import type { Platform, StorageAdapter } from './types';

/** Each write persists immediately, so a killed/offline PWA retains its queue. */
export function webStore(storage: Pick<Storage, 'getItem' | 'setItem'>): StorageAdapter {
  return {
    async get<T>(key: string): Promise<T | undefined> {
      const raw = storage.getItem(`seyit:${key}`);
      if (raw === null) return undefined;
      try { return JSON.parse(raw) as T; } catch { return undefined; }
    },
    async set(key, value) { storage.setItem(`seyit:${key}`, JSON.stringify(value)); },
    async save() { /* localStorage is synchronous and durable */ },
  };
}
const events = new EventTarget();
export const platform: Platform = {
  mobile: true,
  store: async () => webStore(localStorage),
  fetch: (input, init) => globalThis.fetch(input, init),
  async emit(name, payload) { events.dispatchEvent(new CustomEvent(name, { detail: payload })); },
  async listen<T>(name: string, fn: (event: { payload: T }) => void) {
    const handler = (e: Event) => fn({ payload: (e as CustomEvent<T>).detail });
    events.addEventListener(name, handler);
    return () => events.removeEventListener(name, handler);
  },
  async invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
    if (command !== 'data_json') throw new Error('Bu işlem masaüstünde kullanılabilir.');
    const data = args?.name === 'ayetler' ? await import('../data/ayetler.json') : await import('../data/hadisler.json');
    return JSON.stringify(data.default) as T;
  },
  async autostart() { /* desktop only */ },
  async onFocus(fn) {
    const changed = () => { if (!document.hidden) fn(); };
    window.addEventListener('focus', fn);
    document.addEventListener('visibilitychange', changed);
    return () => { window.removeEventListener('focus', fn); document.removeEventListener('visibilitychange', changed); };
  },
  async face() { return ''; },
};
