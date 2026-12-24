// Supabase Edge Function (Deno). Dağıtım: verify_jwt=false (cron anahtarsız çağırır; bkz. supabase/push.sql).
// VAPID anahtarları yalnız seyit_push_keys tablosunda durur; loglanmaz ve döndürülmez (genel anahtar hariç).
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3';
import {
  allowedPushEndpoint,
  DEFAULT_PUSH_PREFS,
  istanbulTime,
  normalizePushPrefs,
  planPush,
  type DayTimes,
  type Task,
} from '../../../src/lib/pushPlan.ts';
import { sendAll, type SendLog } from '../../../src/lib/pushSend.ts';

const SUBJECT = 'https://ncromer63.github.io/seyit-web/';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, prefer, x-client-info',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

async function vapid(): Promise<{ publicKey: string; privateKey: string }> {
  const read = () => db.from('seyit_push_keys').select('public_key,private_key').eq('id', 1).maybeSingle();
  let { data } = await read();
  if (!data) {
    const k = webpush.generateVAPIDKeys();
    await db.from('seyit_push_keys').upsert({ id: 1, public_key: k.publicKey, private_key: k.privateKey }, { onConflict: 'id', ignoreDuplicates: true });
    data = (await read()).data; // eş zamanlı ilk çağrıda kazanan anahtar okunur
  }
  if (!data) throw new Error('keys');
  return { publicKey: data.public_key, privateKey: data.private_key };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  try {
    const url = new URL(req.url);
    if (req.method === 'GET') return url.searchParams.has('public-key') ? json({ publicKey: (await vapid()).publicKey }) : json({ error: 'not found' }, 404);
    if (req.method !== 'POST') return json({ error: 'method' }, 405);

    const { data: cron, error: cronErr } = await db.from('seyit_push_cron').select('secret').eq('id', 1).maybeSingle();
    if (cronErr || !cron?.secret || req.headers.get('x-seyit-cron') !== cron.secret) return json({ error: 'forbidden' }, 403);

    const keys = await vapid();
    webpush.setVapidDetails(SUBJECT, keys.publicKey, keys.privateKey);
    const now = new Date();
    const { data: subs, error: subsErr } = await db.from('seyit_push_subs').select('user_id,endpoint,p256dh,auth');
    if (subsErr) throw new Error('subs');

    const byUser = new Map<string, NonNullable<typeof subs>>();
    for (const s of subs ?? []) {
      if (!allowedPushEndpoint(s.endpoint)) continue;
      const list = byUser.get(s.user_id) ?? [];
      list.push(s);
      byUser.set(s.user_id, list);
    }

    let sent = 0, removed = 0, failed = 0; // failed: okunamayan ya da hata veren kullanıcı sayısı (cron yanıtında görünür)

    for (const [userId, list] of byUser) {
      try {
        const [prefRes, kvRes] = await Promise.all([
          db.from('seyit_push_prefs').select('prefs,times').eq('user_id', userId).maybeSingle(),
          db.from('seyit_kv').select('value').eq('user_id', userId).eq('key', 'tasks').maybeSingle(),
        ]);
        if (prefRes.error || kvRes.error) { failed++; continue; }

        const prefs = prefRes.data ? normalizePushPrefs(prefRes.data.prefs) : DEFAULT_PUSH_PREFS;
        const rawTimes = prefRes.data?.times;
        const times = rawTimes && typeof rawTimes === 'object' && !Array.isArray(rawTimes)
          ? rawTimes as Record<string, DayTimes>
          : {};
        // seyit_kv 'tasks' değeri düz Task[] dizisidir; silinenler deleted:true ile durur.
        const tasks = Array.isArray(kvRes.data?.value) ? kvRes.data.value as Task[] : [];
        const items = planPush({ tasks, prefs, times, now, sent: new Set() });
        if (!items.length) continue;
        const row = (key: string, endpoint: string) => ({ user_id: userId, key, endpoint });
        const log: SendLog = {
          async claim(key, endpoint) {
            const fresh = await db.from('seyit_push_log').upsert(row(key, endpoint), { onConflict: 'user_id,key,endpoint', ignoreDuplicates: true }).select('key');
            if (fresh.error) return false;
            if (fresh.data?.length) return true;
            // Üstlenip yarıda kalan çalışma: 2 dakika sonra devralınır.
            const stale = await db.from('seyit_push_log').update({ claimed_at: new Date().toISOString() }).match(row(key, endpoint))
              .is('sent_at', null).lt('claimed_at', new Date(Date.now() - 120_000).toISOString()).select('key');
            return !stale.error && !!stale.data?.length;
          },
          async done(key, endpoint) { await db.from('seyit_push_log').update({ sent_at: new Date().toISOString() }).match(row(key, endpoint)); },
          async release(key, endpoint) { await db.from('seyit_push_log').delete().match(row(key, endpoint)); },
          async removeSub(endpoint) { await db.from('seyit_push_subs').delete().eq('user_id', userId).eq('endpoint', endpoint); },
        };
        const result = await sendAll(items, list, log, async (s, item) => {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify({ title: item.title, body: item.body, tag: item.topic ?? item.key, tab: item.tab, at: item.at, late: item.late }),
            // Acele işareti olmazsa Android uyuyan telefonda bildirimi bekletir.
            { TTL: item.ttl, urgency: 'high', ...(item.topic ? { topic: item.topic } : {}), timeout: 10_000 },
          );
        });
        sent += result.sent; removed += result.removed;
      } catch {
        failed++;
        // Bir kullanıcının hatası diğer kullanıcıları durdurmaz; ayrıntı loglanmaz.
      }
    }

    // 40 günden eski sent kayıtlarını günde bir (İstanbul saati 03.00-03.01) temizle.
    const ist = istanbulTime(now);
    if (ist.hour === 3 && (ist.minute === 0 || ist.minute === 1)) {
      try {
        const cutoff = new Date(now.getTime() - 40 * 86_400_000).toISOString();
        await db.from('seyit_push_log').delete().lt('claimed_at', cutoff);
      } catch {
        // Temizlik hatası yanıtı bozmaz; ayrıntı loglanmaz.
      }
    }

    return json({ users: byUser.size, sent, removed, failed });
  } catch {
    return json({ error: 'internal' }, 500); // ayrıntı (anahtar dahil) loglanmaz
  }
});
