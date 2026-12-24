import { describe, expect, it } from 'vitest';
import { dueMotto, mottoKey, mottoLine } from './motto';

const D = '2026-12-16';
const at = (h: number, m = 0): Date => new Date(2026, 11, 16, h, m);

describe('günlük vecize pencereleri', () => {
  it('07:00 öncesi ve 11:00-14:00 arası yok', () => {
    expect(dueMotto(D, at(6, 59), {})).toBeUndefined();
    expect(dueMotto(D, at(11, 0), {})).toBeUndefined();
    expect(dueMotto(D, at(13, 59), {})).toBeUndefined();
  });
  it('uyanıkken pencere içinde ilk anda verilir, geç uyanış da kapsanır', () => {
    expect(dueMotto(D, at(7, 0), {})?.slot).toBe(0);
    expect(dueMotto(D, at(10, 59), {})?.slot).toBe(0);
    expect(dueMotto(D, at(14, 0), {})?.slot).toBe(1);
    expect(dueMotto(D, at(16, 59), {})?.slot).toBe(1);
    expect(dueMotto(D, at(17, 0), {})).toBeUndefined();
  });
  it('gönderilen tekrar gelmez, öğleden sonra ayrıdır', () => {
    expect(dueMotto(D, at(9), { [mottoKey(D, 0)]: 1 })).toBeUndefined();
    expect(dueMotto(D, at(15), { [mottoKey(D, 0)]: 1 })?.slot).toBe(1);
  });
  it('öğleden sonra satırı gayret çağrısıyla başlar', () => {
    expect(mottoLine(0, 'X')).toBe('X');
    expect(mottoLine(1, 'X')).toBe('Gayret, efendim! X');
  });
});
