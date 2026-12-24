import { describe, expect, it } from 'vitest';
import { sendAll, type PushSub, type SendLog } from './pushSend';

const items = [{ key: 'k1', title: 'T', body: 'B', tab: 'tasks' as const, ttl: 60 }];
const subs: PushSub[] = ['a', 'b'].map((endpoint) => ({ endpoint, p256dh: '', auth: '' }));
function memoryLog() {
  const state = new Map<string, 'claimed' | 'done'>(), gone: string[] = [];
  const log: SendLog = {
    claim: async (k, e) => { if (state.has(k + e)) return false; state.set(k + e, 'claimed'); return true; },
    done: async (k, e) => { state.set(k + e, 'done'); },
    release: async (k, e) => { state.delete(k + e); },
    removeSub: async (e) => { gone.push(e); },
  };
  return { log, state, gone };
}
describe('bildirim gönderimi', () => {
  it('geçici hata alan cihaz sonra yeniden denenir, öbürüne ikinci kez gitmez', async () => {
    const { log } = memoryLog(), got: string[] = [];
    let down = true;
    const send = async (s: PushSub): Promise<void> => { if (s.endpoint === 'b' && down) throw { statusCode: 503 }; got.push(s.endpoint); };
    expect(await sendAll(items, subs, log, send)).toEqual({ sent: 1, removed: 0 });
    down = false;
    expect(await sendAll(items, subs, log, send)).toEqual({ sent: 1, removed: 0 });
    await sendAll(items, subs, log, send);
    expect(got).toEqual(['a', 'b']);
  });
  it('ölmüş abonelik silinir', async () => {
    const { log, gone } = memoryLog();
    expect(await sendAll(items, subs, log, async (s) => { if (s.endpoint === 'a') throw { statusCode: 410 }; })).toEqual({ sent: 1, removed: 1 });
    expect(gone).toEqual(['a']);
  });
});
