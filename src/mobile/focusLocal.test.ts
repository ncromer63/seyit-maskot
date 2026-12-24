import { describe, expect, it, vi } from 'vitest';
import { catchUp, createLocalFocus } from './focusLocal';
import { DEFAULT_FOCUS, startFocus, type FocusState } from '../lib/focus';

const MIN = 60_000;
const cfg = DEFAULT_FOCUS; // 25 / 5 / 15

describe('phone focus catch-up', () => {
  it('logs a focus that ended while the phone slept and starts the rest at its end', () => {
    const s = startFocus(0, cfg);
    const r = catchUp(s, 27 * MIN, cfg);
    expect(r.minutes).toBe(25);
    expect(r.state?.phase).toBe('rest');
    expect(r.state?.endsAt).toBe(30 * MIN);
  });
  it('does not start a new focus by itself when the rest ended long ago', () => {
    const r = catchUp(startFocus(0, cfg), 3 * 3600_000, cfg);
    expect(r.minutes).toBe(25);
    expect(r.state).toBeNull();
  });
  it('leaves a running or paused session alone', () => {
    const s = startFocus(0, cfg);
    expect(catchUp(s, 10 * MIN, cfg).state).toBe(s);
    const paused: FocusState = { ...s, pausedLeft: 5 * MIN };
    expect(catchUp(paused, 99 * MIN, cfg).state).toBe(paused);
  });
});

describe('phone focus commands', () => {
  it('starts, stops and writes the focused minutes', async () => {
    let now = 0;
    const save = vi.fn(async () => {});
    const f = createLocalFocus({ now: () => now, cfg: () => cfg, load: async () => null, save, notify: () => {} });
    await f.command('start');
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'focus' }), 0);
    now = 12 * MIN;
    await f.command('stop');
    expect(save).toHaveBeenLastCalledWith(null, 12);
  });
});
