import { beforeEach, describe, expect, it, vi } from 'vitest';

const mem = vi.hoisted(() => new Map<string, unknown>());
vi.mock('./platform', () => {
  const store = {
    get: async (k: string) => structuredClone(mem.get(k)),
    set: async (k: string, v: unknown) => { mem.set(k, structuredClone(v)); },
    save: async () => undefined,
  };
  const noop = async (): Promise<void> => undefined;
  return { platform: { mobile: false, store: async () => store, emit: noop, listen: async () => noop, onFocus: async () => noop }, emit: noop, enable: noop, disable: noop };
});
vi.mock('./sync/client', async (original) => ({ ...await original<object>(), installSync: async () => undefined }));

import { collectBackup, restoreBackup } from './backupFile';
import { getAutoBackupDay, getKaza, getLastWord, getTasks, setAutoBackupDay, setKazaLogged, setLastWord, setTasks } from './state';
import type { Task } from './lib/types';

const task = (id: string): Task => ({ id, title: id, date: '2026-12-14', repeat: { kind: 'daily' }, remind: [], done: {} });

describe('yedekten yükleme', () => {
  beforeEach(() => mem.clear());
  it('yedekte olmayan vazifeyi siler, silinmiş olanı geri getirir', async () => {
    await setTasks([task('a'), task('b')]);
    await setTasks([{ ...(await getTasks())[0], deleted: true }]);
    await restoreBackup({ tasks: [task('a')] });
    expect((await getTasks()).map((t) => t.id)).toEqual(['a']);
  });
  it('kaza sayacı, yazılmış kaza kaydıyla iki kez sayılmaz', async () => {
    await setKazaLogged({ '2026-12-20:fajr': true });
    const backup = await collectBackup();
    expect(backup.kaza?.fajr).toBe(1);
    mem.clear();
    await restoreBackup(backup);
    expect((await getKaza()).fajr).toBe(1);
  });
  it('günlük yedek işaretini değiştirmez; boş günün sözünü geri yükler', async () => {
    await setAutoBackupDay('2026-12-22');
    await setLastWord({ kind: 'ayet', title: 't', text: 'x', source: 's', date: '2026-12-22' });
    await restoreBackup({ sent: {}, lastWord: null });
    expect(await getAutoBackupDay()).toBe('2026-12-22');
    expect(await getLastWord()).toBeNull();
  });
});
