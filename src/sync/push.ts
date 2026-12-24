import { isValidDateStr, isValidTime } from '../lib/dates';
import { DEFAULT_PUSH_PREFS, istanbulToday, normalizePushPrefs, shiftDate, type PushPrefs } from '../lib/pushPlan';
import { PRAYER_ORDER, type DayTimes } from '../lib/types';
import type { SyncClient } from './client';

export { DEFAULT_PUSH_PREFS, type PushPrefs } from '../lib/pushPlan';

export type PushState = 'unsupported' | 'denied' | 'nosession' | 'on' | 'off';

const TIMES_DIGEST_KEY = 'seyit-push-times';
/** Aboneliği açan hesap; başka hesaba geçilince eski abonelik geçerli sayılmaz. */
const OWNER_KEY = 'seyit-push-user';
const remember = (key: string, value: string | null): void => { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* sessiz */ } };
const owner = (): string | null => { try { return localStorage.getItem(OWNER_KEY); } catch { return null; } };
const MAX_DAYS = 62;

/** VAPID genel anahtarı (base64url) -> pushManager için bayt dizisi. */
export function keyBytes(key: string): Uint8Array {
  const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - key.length % 4) % 4));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
export const pushSupported = (): boolean =>
  typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window;

const current = async (): Promise<PushSubscription | null> => (await navigator.serviceWorker.ready).pushManager.getSubscription();

function digest(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export async function pushState(client: SyncClient): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (!client.session) return 'nosession';
  return await current() && owner() === client.session.user.id ? 'on' : 'off';
}

export async function getPushPrefs(client: SyncClient): Promise<PushPrefs> {
  const rows = await client.call('/rest/v1/seyit_push_prefs?select=prefs', 'GET');
  if (!Array.isArray(rows) || rows.length === 0) return { ...DEFAULT_PUSH_PREFS };
  const first = rows[0];
  return normalizePushPrefs(first && typeof first === 'object' ? (first as { prefs?: unknown }).prefs : undefined);
}

/** Yalnız prefs ve updated_at gönderir; times kolonunu ezmez. */
export async function savePushPrefs(client: SyncClient, prefs: PushPrefs): Promise<void> {
  await client.call('/rest/v1/seyit_push_prefs', 'POST', {
    prefs: normalizePushPrefs(prefs),
    updated_at: new Date().toISOString(),
  });
}

/**
 * Bugünden ileri en çok 62 günlük namaz vakitlerini sunucuya yükler.
 * Yalnız pushState 'on' iken çalışır; son yüklenenle aynıysa istek atmaz; prefs kolonunu ezmez.
 */
export async function uploadPushTimes(
  client: SyncClient,
  times: Record<string, DayTimes>,
  now = new Date(),
): Promise<boolean> {
  if (await pushState(client) !== 'on') return false;
  const today = istanbulToday(now);
  const maxDate = shiftDate(today, MAX_DAYS - 1);
  const filtered: Record<string, DayTimes> = {};
  const dates = Object.keys(times ?? {})
    .filter(d => isValidDateStr(d) && d >= today && d <= maxDate)
    .sort()
    .slice(0, MAX_DAYS);
  for (const d of dates) {
    const day = times[d];
    if (!day || typeof day !== 'object') continue;
    if (!PRAYER_ORDER.every(p => typeof day[p] === 'string' && isValidTime(day[p]))) continue;
    filtered[d] = {
      fajr: day.fajr,
      sunrise: day.sunrise,
      dhuhr: day.dhuhr,
      asr: day.asr,
      maghrib: day.maghrib,
      isha: day.isha,
    };
  }
  if (Object.keys(filtered).length === 0) return false;

  const tag = `${client.session?.user.id ?? ''}:${digest(JSON.stringify(filtered))}`;
  const storage = typeof localStorage !== 'undefined' ? localStorage : null;
  try {
    if (storage?.getItem(TIMES_DIGEST_KEY) === tag) return false;
  } catch { /* localStorage erişilemezse devam et */ }

  const updated_at = now.toISOString();
  try {
    await client.call('/rest/v1/seyit_push_prefs', 'POST', { times: filtered, updated_at });
  } catch (err) {
    // İlk eklemede sunucuda prefs kolonu zorunlu ve varsayılansızsa mevcut/varsayılan prefs ile yinele.
    if (err instanceof Error && err.message === 'HTTP 400') {
      const prefs = await getPushPrefs(client);
      await client.call('/rest/v1/seyit_push_prefs', 'POST', { prefs, times: filtered, updated_at });
    } else {
      throw err;
    }
  }
  try { storage?.setItem(TIMES_DIGEST_KEY, tag); } catch { /* sessiz */ }
  return true;
}

export async function enablePush(client: SyncClient): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  if (!client.session) return 'nosession';
  if (await Notification.requestPermission() !== 'granted') return 'denied';
  const reply = await client.call('/functions/v1/deadline-push?public-key', 'GET');
  const publicKey = reply && typeof reply === 'object' ? (reply as { publicKey?: unknown }).publicKey : null;
  if (typeof publicKey !== 'string' || !publicKey) throw new Error('key');
  const reg = await navigator.serviceWorker.ready;
  if (owner() !== client.session.user.id) await (await reg.pushManager.getSubscription())?.unsubscribe();
  const sub = await reg.pushManager.getSubscription() ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) as BufferSource });
  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw new Error('subscription');
  await client.call('/rest/v1/seyit_push_subs', 'POST', { endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth });
  remember(OWNER_KEY, client.session.user.id);
  const existing = await client.call('/rest/v1/seyit_push_prefs?select=prefs', 'GET');
  if (!Array.isArray(existing) || existing.length === 0) {
    await savePushPrefs(client, DEFAULT_PUSH_PREFS);
  }
  return 'on';
}

/** Sunucuya ulaşılamasa da tarayıcı aboneliği iptal edilir; ölü kaydı sunucu ilk gönderimde siler. */
export async function disablePush(client: SyncClient): Promise<PushState> {
  const sub = pushSupported() ? await current() : null;
  if (sub) {
    await sub.unsubscribe(); // önce yerel iptal: ağ takılsa da bildirim kesilir
    await client.call(`/rest/v1/seyit_push_subs?endpoint=eq.${encodeURIComponent(sub.endpoint)}`, 'DELETE').catch(() => undefined);
  }
  remember(TIMES_DIGEST_KEY, null); remember(OWNER_KEY, null);
  return pushState(client);
}
