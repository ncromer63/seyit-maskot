import { addDays } from './dates';

/** Odak sayacı (Pomodoro): odak, kısa mola; her 4. odaktan sonra uzun mola. Saf zamanlama mantığı. */
export const FOCUS_MIN = 25;
export const REST_MIN = 5;
export const LONG_REST_MIN = 15;
/** Uzun mola kaç odakta bir. */
export const LONG_EVERY = 4;
export const QUIET_MS = 3600_000;
const MIN = 60_000;

/** Süre sınırları (dakika): tercihlerde ve yedekte aynı denetim. */
export const FOCUS_LIMITS = { focusMin: [1, 180], breakMin: [1, 60], longBreakMin: [1, 90] } as const;
export const FOCUS_PRESETS = [15, 25, 45, 60] as const;

export interface FocusConfig {
  focusMin: number;
  breakMin: number;
  longBreakMin: number;
}
export const DEFAULT_FOCUS: FocusConfig = { focusMin: FOCUS_MIN, breakMin: REST_MIN, longBreakMin: LONG_REST_MIN };

export type FocusPhase = 'focus' | 'rest';
export interface FocusState {
  phase: FocusPhase;
  /** Evrenin ms damgası: bu evre ne zaman biter (duraklatılmışsa `pausedLeft` geçerlidir). */
  endsAt: number;
  /** Evrenin planlanan süresi (ms). */
  durMs: number;
  /** Duraklatıldıysa kalan ms; çalışıyorsa null. */
  pausedLeft: number | null;
  /** Tamamlanan odak sayısı (uzun mola için). */
  cycle: number;
}
/** `focusDone`: odak bitti, mola başladı. `restDone`: mola bitti, yeni odak başladı. */
export type FocusEvent = 'focusDone' | 'restDone';

/** Dakika değeri geçerli mi (tam sayı, sınır içinde). */
export function validFocusMin(key: keyof FocusConfig, v: unknown): boolean {
  const [lo, hi] = FOCUS_LIMITS[key];
  return typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
}

/** Tercihlerden güvenli yapılandırma: geçersiz alan varsayılana döner. */
export function focusConfig(s: Partial<FocusConfig> | null | undefined): FocusConfig {
  s ??= {};
  const pick = (k: keyof FocusConfig): number => (validFocusMin(k, s[k]) ? (s[k] as number) : DEFAULT_FOCUS[k]);
  return { focusMin: pick('focusMin'), breakMin: pick('breakMin'), longBreakMin: pick('longBreakMin') };
}

const phaseState = (p: FocusPhase, now: number, min: number, cycle: number): FocusState => ({
  phase: p, endsAt: now + min * MIN, durMs: min * MIN, pausedLeft: null, cycle,
});

export const startFocus = (now: number, cfg: FocusConfig = DEFAULT_FOCUS, cycle = 0): FocusState => phaseState('focus', now, cfg.focusMin, cycle);

/** Kalan ms (duraklatılmışsa donmuş değer; en az 0). */
export const remainingMs = (s: FocusState, now: number): number => Math.max(0, s.pausedLeft ?? s.endsAt - now);

/** Yukarı yuvarlanmış kalan dakika (en az 1, evre sürerken). */
export const remainingMinutes = (state: FocusState, now: number): number => Math.max(1, Math.ceil(remainingMs(state, now) / MIN));

export const pauseFocus = (s: FocusState, now: number): FocusState => (s.pausedLeft !== null ? s : { ...s, pausedLeft: remainingMs(s, now) });
export const resumeFocus = (s: FocusState, now: number): FocusState => (s.pausedLeft === null ? s : { ...s, endsAt: now + s.pausedLeft, pausedLeft: null });

/** Bu odak evresinde şimdiye dek odaklanılan tam dakika (mola evresinde 0). */
export const focusedMinutes = (s: FocusState, now: number): number =>
  s.phase === 'focus' ? Math.max(0, Math.floor((s.durMs - remainingMs(s, now)) / MIN)) : 0;

/**
 * Evre süresi dolduysa bir sonraki evreye geçer (geç uyanma durumunda tek geçiş, yeni evre `now`'dan sayılır).
 * `minutes`: biten odak evresinin deftere yazılacak dakikası.
 */
export function advanceFocus(state: FocusState, now: number, cfg: FocusConfig = DEFAULT_FOCUS): { state: FocusState; event: FocusEvent | null; minutes: number } {
  if (state.pausedLeft !== null || now < state.endsAt) return { state, event: null, minutes: 0 };
  if (state.phase === 'focus') {
    const cycle = state.cycle + 1;
    const rest = cycle % LONG_EVERY === 0 ? cfg.longBreakMin : cfg.breakMin;
    return { state: phaseState('rest', now, rest, cycle), event: 'focusDone', minutes: Math.round(state.durMs / MIN) };
  }
  return { state: startFocus(now, cfg, state.cycle), event: 'restDone', minutes: 0 };
}

/** Kayıttan okunan durumu doğrular; eski biçimi ({phase, endsAt}) tamamlar; bozuksa null. */
export function normalizeFocus(v: unknown): FocusState | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Partial<FocusState>;
  if ((o.phase !== 'focus' && o.phase !== 'rest') || typeof o.endsAt !== 'number' || !Number.isFinite(o.endsAt)) return null;
  return {
    phase: o.phase,
    endsAt: o.endsAt,
    durMs: typeof o.durMs === 'number' && o.durMs > 0 ? o.durMs : (o.phase === 'focus' ? FOCUS_MIN : REST_MIN) * MIN,
    pausedLeft: typeof o.pausedLeft === 'number' && o.pausedLeft >= 0 ? o.pausedLeft : null,
    cycle: typeof o.cycle === 'number' && Number.isInteger(o.cycle) && o.cycle >= 0 ? o.cycle : 0,
  };
}

/** Sağ tık menüsü metni. */
export function focusMenuText(state: FocusState | null, now: number, cfg: FocusConfig = DEFAULT_FOCUS): string {
  if (!state) return `Odak sayacı (${cfg.focusMin} dk.)`;
  const left = `${remainingMinutes(state, now)} dk. kaldı`;
  if (state.pausedLeft !== null) return `Odağı bitir (duraklatıldı, ${left})`;
  return state.phase === 'focus' ? `Odağı bitir (${left})` : `Odağı bitir (mola, ${left})`;
}

export const focusDoneText = (restMin: number): string => `Mesai tamam, ${restMin} dakika soluklanın.`;
export const FOCUS_DONE_TEXT = focusDoneText(REST_MIN);
export const REST_DONE_TEXT = 'Haydi, yeniden işe koyulalım.';

/* ---------- odak defteri: gün ("YYYY-MM-DD") -> dakika ---------- */
export type FocusLog = Record<string, number>;

/** Odak dakikasını güne ekler; 1 dakikadan azı yazılmaz. */
export function addFocusLog(log: FocusLog, date: string, minutes: number): FocusLog {
  const m = Math.floor(minutes);
  if (!(m >= 1)) return log;
  return { ...log, [date]: (log[date] ?? 0) + m };
}

/** "2 sa 15 dk", "40 dk", "3 sa". */
export function formatFocus(min: number): string {
  const m = Math.max(0, Math.floor(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r} dk`;
  return r ? `${h} sa ${r} dk` : `${h} sa`;
}

/** Bugünden geriye aralıksız odaklanılan gün sayısı; bugün henüz yoksa dünden sayılır. */
export function focusStreak(log: FocusLog, today: string): number {
  let d = (log[today] ?? 0) > 0 ? today : addDays(today, -1);
  let n = 0;
  while ((log[d] ?? 0) > 0 && n < 3660) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export interface FocusStats {
  today: number;
  week: number;
  /** Pazartesi'den Pazar'a dakikalar. */
  bars: number[];
  streak: number;
}

/** `weekStartDate`: haftanın Pazartesi'si ("YYYY-MM-DD"). */
export function focusStats(log: FocusLog, today: string, weekStartDate: string): FocusStats {
  const bars = [0, 1, 2, 3, 4, 5, 6].map((i) => log[addDays(weekStartDate, i)] ?? 0);
  return { today: log[today] ?? 0, week: bars.reduce((a, b) => a + b, 0), bars, streak: focusStreak(log, today) };
}

/** Sessiz mod: bitiş damgası (yalnız bellekte) henüz geçmediyse etkin. */
export const quietActive = (until: number, now: number): boolean => now < until;

export const quietMenuText = (until: number, now: number): string => (quietActive(until, now) ? 'Sessizliği bitir' : 'Sessiz ol (1 saat)');
