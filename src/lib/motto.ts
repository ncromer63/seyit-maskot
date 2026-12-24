import { atTime } from './dates';

/** Günlük vecize: sabah ve öğleden sonra "gayret" için iki zaman penceresi. */
export interface MottoSlot {
  slot: 0 | 1;
  key: string;
  from: Date;
  until: Date;
}

export const MOTTO_REPEAT_DAYS = 14;
export const mottoKey = (date: string, slot: number): string => `motto:${date}:${slot}`;

/** Sabah 07:00-11:00, öğleden sonra 14:00-17:00; pencere içinde uyanık ve boştaki ilk anda verilir. */
export function mottoSlots(date: string): MottoSlot[] {
  return [
    { slot: 0, key: mottoKey(date, 0), from: atTime(date, '07:00'), until: atTime(date, '11:00') },
    { slot: 1, key: mottoKey(date, 1), from: atTime(date, '14:00'), until: atTime(date, '17:00') },
  ];
}

/** Penceresi açık ve gönderilmemiş ilk vecize (yoksa undefined). */
export function dueMotto(date: string, now: Date, sent: Record<string, number>): MottoSlot | undefined {
  return mottoSlots(date).find((s) => now >= s.from && now < s.until && !(s.key in sent));
}

export const mottoLine = (slot: number, text: string): string => (slot === 1 ? `Gayret, efendim! ${text}` : text);
