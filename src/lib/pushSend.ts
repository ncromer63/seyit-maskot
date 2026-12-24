import type { PushItem } from './pushPlan';

export interface PushSub { endpoint: string; p256dh: string; auth: string }
/** Gönderim defteri abonelik başınadır: bir cihazın başarısı öbürünün hatasını örtmez. */
export interface SendLog {
  /** Gönderimi üstlenir. Zaten gönderildiyse ya da başka çalışma üzerindeyse false; yarım kalan üstlenme 2 dakikada düşer. */
  claim(key: string, endpoint: string): Promise<boolean>;
  done(key: string, endpoint: string): Promise<void>;
  release(key: string, endpoint: string): Promise<void>;
  removeSub(endpoint: string): Promise<void>;
}
export async function sendAll(items: PushItem[], subs: PushSub[], log: SendLog, send: (sub: PushSub, item: PushItem) => Promise<void>): Promise<{ sent: number; removed: number }> {
  let sent = 0, removed = 0;
  for (const sub of subs) {
    for (const item of items) {
      if (!await log.claim(item.key, sub.endpoint)) continue;
      try {
        await send(sub, item);
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) { await log.removeSub(sub.endpoint); removed++; break; }
        await log.release(item.key, sub.endpoint); // sonraki dakika yeniden denenir
        continue;
      }
      await log.done(item.key, sub.endpoint);
      sent++;
    }
  }
  return { sent, removed };
}
