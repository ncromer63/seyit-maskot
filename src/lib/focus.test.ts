import { describe, expect, it } from 'vitest';
import {
  addFocusLog, advanceFocus, focusConfig, focusedMinutes, focusMenuText, focusStats, focusStreak, formatFocus, normalizeFocus,
  pauseFocus, quietActive, quietMenuText, QUIET_MS, remainingMinutes, remainingMs, resumeFocus, startFocus, validFocusMin,
} from './focus';

const T0 = 1_800_000_000_000;
const MIN = 60_000;
const CFG = { focusMin: 25, breakMin: 5, longBreakMin: 15 };

describe('odak sayacı', () => {
  it('25 dk odakla başlar, süre dolmadan geçiş olmaz', () => {
    const s = startFocus(T0);
    expect(s).toEqual({ phase: 'focus', endsAt: T0 + 25 * MIN, durMs: 25 * MIN, pausedLeft: null, cycle: 0 });
    const r = advanceFocus(s, T0 + 25 * MIN - 1);
    expect(r.event).toBeNull();
    expect(r.state).toBe(s);
  });
  it('odak bitince 5 dk mola (dakika deftere), mola bitince yeni odak', () => {
    const a = advanceFocus(startFocus(T0), T0 + 25 * MIN);
    expect(a.event).toBe('focusDone');
    expect(a.minutes).toBe(25);
    expect(a.state).toEqual({ phase: 'rest', endsAt: T0 + 30 * MIN, durMs: 5 * MIN, pausedLeft: null, cycle: 1 });
    const b = advanceFocus(a.state, T0 + 30 * MIN);
    expect(b.event).toBe('restDone');
    expect(b.minutes).toBe(0);
    expect(b.state).toEqual({ phase: 'focus', endsAt: T0 + 55 * MIN, durMs: 25 * MIN, pausedLeft: null, cycle: 1 });
  });
  it('her 4. odaktan sonra uzun mola', () => {
    const s = { ...startFocus(T0, CFG), cycle: 3 };
    const a = advanceFocus(s, T0 + 25 * MIN, CFG);
    expect(a.state.cycle).toBe(4);
    expect(a.state.durMs).toBe(15 * MIN);
  });
  it('özel süreler kullanılır', () => {
    const cfg = { focusMin: 45, breakMin: 10, longBreakMin: 20 };
    const a = advanceFocus(startFocus(T0, cfg), T0 + 45 * MIN, cfg);
    expect(a.minutes).toBe(45);
    expect(a.state.endsAt).toBe(T0 + 55 * MIN);
  });
  it('geç uyanışta tek geçiş yapar ve yeni evreyi şimdiden sayar', () => {
    const late = T0 + 90 * MIN;
    const a = advanceFocus(startFocus(T0), late);
    expect(a.event).toBe('focusDone');
    expect(a.state.endsAt).toBe(late + 5 * MIN);
  });
  it('duraklatınca süre donar, devamda kalan kadar uzar', () => {
    const p = pauseFocus(startFocus(T0), T0 + 10 * MIN);
    expect(p.pausedLeft).toBe(15 * MIN);
    expect(remainingMs(p, T0 + 99 * MIN)).toBe(15 * MIN);
    expect(advanceFocus(p, T0 + 99 * MIN).event).toBeNull();
    expect(pauseFocus(p, T0 + 50 * MIN)).toBe(p);
    const r = resumeFocus(p, T0 + 60 * MIN);
    expect(r.pausedLeft).toBeNull();
    expect(r.endsAt).toBe(T0 + 75 * MIN);
    expect(resumeFocus(r, T0)).toBe(r);
  });
  it('erken bitirmede odaklanılan dakika (mola evresinde 0)', () => {
    const s = startFocus(T0);
    expect(focusedMinutes(s, T0 + 12 * MIN + 59_000)).toBe(12);
    expect(focusedMinutes(s, T0 + 30_000)).toBe(0);
    expect(focusedMinutes(pauseFocus(s, T0 + 7 * MIN), T0 + 40 * MIN)).toBe(7);
    expect(focusedMinutes(advanceFocus(s, T0 + 25 * MIN).state, T0 + 26 * MIN)).toBe(0);
  });
  it('kalan dakika yukarı yuvarlanır ve menü metni etkinliğe göre değişir', () => {
    const s = startFocus(T0);
    expect(remainingMinutes(s, T0 + 13 * MIN - 1000)).toBe(13);
    expect(focusMenuText(null, T0)).toBe('Odak sayacı (25 dk.)');
    expect(focusMenuText(null, T0, { ...CFG, focusMin: 45 })).toBe('Odak sayacı (45 dk.)');
    expect(focusMenuText(s, T0 + 13 * MIN)).toBe('Odağı bitir (12 dk. kaldı)');
    expect(focusMenuText({ phase: 'rest', endsAt: T0 + 3 * MIN, durMs: 5 * MIN, pausedLeft: null, cycle: 1 }, T0)).toBe('Odağı bitir (mola, 3 dk. kaldı)');
    expect(focusMenuText(pauseFocus(s, T0 + 5 * MIN), T0 + 9 * MIN)).toBe('Odağı bitir (duraklatıldı, 20 dk. kaldı)');
  });
  it('sessiz mod bitiş damgasına kadar etkindir', () => {
    expect(quietActive(0, T0)).toBe(false);
    expect(quietActive(T0 + QUIET_MS, T0 + QUIET_MS - 1)).toBe(true);
    expect(quietActive(T0 + QUIET_MS, T0 + QUIET_MS)).toBe(false);
    expect(quietMenuText(T0 + QUIET_MS, T0)).toBe('Sessizliği bitir');
    expect(quietMenuText(0, T0)).toBe('Sessiz ol (1 saat)');
  });
});

describe('odak yapılandırması ve kayıt', () => {
  it('sınır dışı ya da kesirli değer varsayılana döner', () => {
    expect(validFocusMin('focusMin', 180)).toBe(true);
    expect(validFocusMin('focusMin', 181)).toBe(false);
    expect(validFocusMin('breakMin', 0)).toBe(false);
    expect(validFocusMin('breakMin', 2.5)).toBe(false);
    expect(focusConfig({ focusMin: 45, breakMin: -1 })).toEqual({ focusMin: 45, breakMin: 5, longBreakMin: 15 });
  });
  it('eski kayıt tamamlanır, bozuk kayıt atılır', () => {
    expect(normalizeFocus({ phase: 'focus', endsAt: T0 })).toEqual({ phase: 'focus', endsAt: T0, durMs: 25 * MIN, pausedLeft: null, cycle: 0 });
    expect(normalizeFocus({ phase: 'x', endsAt: T0 })).toBeNull();
    expect(normalizeFocus(null)).toBeNull();
    expect(normalizeFocus({ phase: 'rest', endsAt: Number.NaN })).toBeNull();
  });
});

describe('odak defteri ve istatistik', () => {
  it('1 dakikadan azı yazılmaz, aynı güne eklenir', () => {
    const a = addFocusLog({}, '2026-12-16', 0.9);
    expect(a).toEqual({});
    expect(addFocusLog(addFocusLog(a, '2026-12-16', 25), '2026-12-16', 12.7)).toEqual({ '2026-12-16': 37 });
  });
  it('süre biçimi', () => {
    expect(formatFocus(0)).toBe('0 dk');
    expect(formatFocus(40)).toBe('40 dk');
    expect(formatFocus(135)).toBe('2 sa 15 dk');
    expect(formatFocus(180)).toBe('3 sa');
  });
  it('seri: bugün yoksa dünden sayılır, boşlukta kesilir', () => {
    const log = { '2026-12-13': 10, '2026-12-14': 5, '2026-12-15': 30 };
    expect(focusStreak(log, '2026-12-16')).toBe(3);
    expect(focusStreak({ ...log, '2026-12-16': 1 }, '2026-12-16')).toBe(4);
    expect(focusStreak(log, '2026-12-17')).toBe(0);
    expect(focusStreak({}, '2026-12-16')).toBe(0);
  });
  it('hafta çubukları Pazartesi\'den Pazar\'a, ay sınırını aşar', () => {
    const log = { '2026-12-28': 60, '2026-12-31': 75, '2027-01-03': 20, '2026-12-27': 999 };
    const s = focusStats(log, '2026-12-31', '2026-12-28');
    expect(s.bars).toEqual([60, 0, 0, 75, 0, 0, 20]);
    expect(s.week).toBe(155);
    expect(s.today).toBe(75);
  });
});
