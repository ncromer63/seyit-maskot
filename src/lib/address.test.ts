import { describe, expect, it } from 'vitest';
import { address, hasName } from './address';
import { greeting, summaryGreeting } from './greeting';
import { dailySummaryText } from './scheduler';

describe('hitap', () => {
  it('ad boşsa unvanla hitap eder', () => {
    expect(address({ userName: '', honorific: 'Efendi' })).toBe('efendim');
    expect(address({ userName: '  ', honorific: 'Hanım' })).toBe('hanımefendi');
    expect(address({ userName: '', honorific: 'Paşa' })).toBe('paşam');
    expect(address({ userName: '', honorific: '' })).toBe('efendim');
    expect(hasName({ userName: ' ', honorific: '' })).toBe(false);
  });
  it('ad + unvan', () => {
    expect(address({ userName: 'Ömer', honorific: 'Efendi' })).toBe('Ömer Efendi');
    expect(address({ userName: ' Ayşe ', honorific: 'Hanım' })).toBe('Ayşe Hanım');
    expect(address({ userName: 'Ali', honorific: '' })).toBe('Ali');
    expect(hasName({ userName: 'Ali', honorific: '' })).toBe(true);
  });
  it('selam ve günlük özet hitabı alır, varsayılan değişmez', () => {
    const noon = new Date(2026, 11, 16, 12);
    expect(greeting(noon)).toBe('Hayırlı günler, efendim.');
    expect(greeting(noon, 'Ömer Efendi')).toBe('Hayırlı günler, Ömer Efendi.');
    expect(summaryGreeting('sabah', 'Ömer Efendi')).toBe('Hayırlı sabahlar, Ömer Efendi!');
    expect(dailySummaryText([], undefined, 'sabah', 'Ömer Efendi')).toBe('Hayırlı sabahlar, Ömer Efendi! Bugün için işiniz görünmüyor.');
  });
});
