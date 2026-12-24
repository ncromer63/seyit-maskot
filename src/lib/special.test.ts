import { describe, expect, it } from 'vitest';
import { dueSpecials, fallsOn, genitive, specialText, validMonthDay, validSpecialDay, type SpecialDay } from './special';

const sd = (p: Partial<SpecialDay>): SpecialDay => ({ id: 'a', name: 'Ahmet', month: 12, day: 16, kind: 'dogum', ...p });

describe('özel günler', () => {
  it('bugün ve yarın', () => {
    const days = [sd({}), sd({ id: 'b', name: 'Düğün', day: 17, kind: 'yildonumu' }), sd({ id: 'c', month: 1, day: 1 })];
    const due = dueSpecials(days, '2026-12-16');
    expect(due.today.map((d) => d.id)).toEqual(['a']);
    expect(due.tomorrow.map((d) => d.id)).toEqual(['b']);
  });
  it('yıl ve ay sınırında yarın', () => {
    expect(dueSpecials([sd({ month: 1, day: 1 })], '2026-12-31').tomorrow).toHaveLength(1);
  });
  it('29 Şubat artık olmayan yılda 28 Şubat', () => {
    const leapDay = sd({ month: 2, day: 29 });
    expect(fallsOn(leapDay, '2027-02-28')).toBe(true);
    expect(fallsOn(leapDay, '2027-03-01')).toBe(false);
    expect(fallsOn(leapDay, '2028-02-29')).toBe(true);
    expect(fallsOn(leapDay, '2028-02-28')).toBe(false);
    expect(dueSpecials([leapDay], '2027-02-27').tomorrow).toHaveLength(1);
    expect(dueSpecials([leapDay], '2028-02-28').tomorrow).toHaveLength(1); // 2028 artık yıl: yarın 29
  });
  it('ay/gün doğrulama', () => {
    expect(validMonthDay(2, 29)).toBe(true);
    expect(validMonthDay(2, 30)).toBe(false);
    expect(validMonthDay(13, 1)).toBe(false);
    expect(validMonthDay(4, 31)).toBe(false);
    expect(validSpecialDay(sd({}))).toBe(true);
    expect(validSpecialDay(sd({ kind: 'x' as never }))).toBe(false);
    expect(validSpecialDay(null)).toBe(false);
  });
  it('tamlayan eki ünlü uyumuna uyar', () => {
    expect(genitive('Ahmet')).toBe("Ahmet'in");
    expect(genitive('Ayşe')).toBe("Ayşe'nin");
    expect(genitive('Fatma')).toBe("Fatma'nın");
    expect(genitive('Ömer')).toBe("Ömer'in");
    expect(genitive('Burak')).toBe("Burak'ın");
    expect(genitive('Yusuf')).toBe("Yusuf'un");
    expect(genitive('Müge')).toBe("Müge'nin");
    expect(genitive('Gül')).toBe("Gül'ün");
    expect(genitive('Ali')).toBe("Ali'nin");
    expect(genitive('Mustafa')).toBe("Mustafa'nın");
    expect(genitive('Kübra')).toBe("Kübra'nın");
    expect(genitive('IŞIK')).toBe("IŞIK'ın");
    expect(genitive('123')).toBe("123'in");
  });
  it('metinler', () => {
    expect(specialText(sd({}), 'today')).toBe("Bugün Ahmet'in doğum günü! Bir tebrik iyi gider.");
    expect(specialText(sd({}), 'tomorrow')).toBe("Yarın Ahmet'in doğum günü. Unutmayın!");
    expect(specialText(sd({ name: 'Düğün', kind: 'yildonumu' }), 'today')).toBe('Bugün Düğün yıl dönümü.');
    expect(specialText(sd({ name: 'Mezuniyet', kind: 'diger' }), 'tomorrow')).toBe('Yarın Mezuniyet.');
  });
});
