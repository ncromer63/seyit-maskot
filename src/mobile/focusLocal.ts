import { advanceFocus, focusedMinutes, pauseFocus, resumeFocus, startFocus, type FocusConfig, type FocusState } from '../lib/focus';
import type { FocusCmd } from '../state';

/**
 * Telefonda maskot yok: odak oturumunu panel kendisi yürütür.
 * Telefon uykuya geçince zamanlayıcılar durur; uyanınca `catchUp` geçen süreyi damgalardan hesaplar.
 */
export interface LocalFocusDeps {
  now(): number;
  cfg(): FocusConfig;
  load(): Promise<FocusState | null>;
  /** Oturumu yazar; `minutes` >= 1 ise o kadar odak dakikası deftere eklenir. */
  save(state: FocusState | null, minutes: number): Promise<void>;
  notify(text: string): void;
}

const LATE_MS = 60_000;

/**
 * Bitmiş evreleri sırayla kapatır. Odak bittiyse dakikası yazılır ve mola biten andan sayılır.
 * Mola, kullanıcı yokken (1 dk'dan fazla gecikmeyle) bittiyse yeni odak kendiliğinden başlamaz.
 */
export function catchUp(state: FocusState | null, now: number, cfg: FocusConfig): { state: FocusState | null; minutes: number; focusDone: boolean; restDone: boolean } {
  let s = state, minutes = 0, focusDone = false, restDone = false;
  for (let guard = 0; s && s.pausedLeft === null && now >= s.endsAt && guard < 20; guard++) {
    if (s.phase === 'focus') {
      const r = advanceFocus(s, s.endsAt, cfg);
      minutes += r.minutes; focusDone = true; s = r.state;
    } else if (now - s.endsAt > LATE_MS) {
      s = null; restDone = true;
    } else {
      s = advanceFocus(s, now, cfg).state; restDone = true;
    }
  }
  return { state: s, minutes, focusDone, restDone };
}

export function createLocalFocus(d: LocalFocusDeps): { command(cmd: FocusCmd): Promise<void>; tick(): Promise<void> } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let state: FocusState | null = null;
  let loaded = false;
  const ensure = async (): Promise<void> => { if (!loaded) { state = await d.load(); loaded = true; } };
  const schedule = (): void => {
    clearTimeout(timer);
    if (state && state.pausedLeft === null) timer = setTimeout(() => void tick(), Math.max(1000, state.endsAt - d.now()));
  };
  async function tick(): Promise<void> {
    await ensure();
    const r = catchUp(state, d.now(), d.cfg());
    if (r.state !== state) {
      state = r.state;
      if (r.focusDone) d.notify('Odak bitti, elinize sağlık. Biraz soluklanın.');
      else if (r.restDone && state) d.notify('Mola bitti; yeniden işe koyulalım.');
      await d.save(state, r.minutes);
    }
    schedule();
  }
  async function command(cmd: FocusCmd): Promise<void> {
    await ensure();
    const now = d.now();
    let minutes = 0;
    if (cmd === 'start') { if (state) return; state = startFocus(now, d.cfg()); }
    else if (!state) return;
    else if (cmd === 'stop') { minutes = focusedMinutes(state, now); state = null; }
    else state = cmd === 'pause' ? pauseFocus(state, now) : resumeFocus(state, now);
    await d.save(state, minutes);
    schedule();
  }
  return { command, tick };
}
