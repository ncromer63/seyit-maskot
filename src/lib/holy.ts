import { toDateStr } from './dates';

export interface HolyDay {
  kind: 'cuma' | 'kandil' | 'bayram';
  name: string;
}

/**
 * Kandil ve bayram günleri (yerel tarih, YYYY-MM-DD); kandil o tarihin akşamıdır.
 * Kaynak: Diyanet 2026-2027 dini günler takvimi (haber kaynaklarından); sonraki yıllar için genişletilmelidir.
 */
const SPECIAL: Array<{ from: string; to?: string; kind: 'kandil' | 'bayram'; name: string }> = [
  { from: '2026-12-10', kind: 'kandil', name: 'Regaib Kandili' },
  { from: '2027-01-04', kind: 'kandil', name: 'Miraç Kandili' },
  { from: '2027-01-22', kind: 'kandil', name: 'Berat Kandili' },
  { from: '2027-03-05', kind: 'kandil', name: 'Kadir Gecesi' },
  { from: '2027-03-09', to: '2027-03-11', kind: 'bayram', name: 'Ramazan Bayramı' },
  { from: '2027-05-16', to: '2027-05-19', kind: 'bayram', name: 'Kurban Bayramı' },
  { from: '2027-08-13', kind: 'kandil', name: 'Mevlid Kandili' },
];

/** Kandil/bayram cumadan önceliklidir. */
export function holyDay(date: Date): HolyDay | null {
  const s = toDateStr(date);
  const hit = SPECIAL.find((h) => s >= h.from && s <= (h.to ?? h.from));
  if (hit) return { kind: hit.kind, name: hit.name };
  return date.getDay() === 5 ? { kind: 'cuma', name: 'Cuma' } : null;
}

/** "Miraç Kandili" → "Miraç Kandiliniz", "Kadir Gecesi" → "Kadir Geceniz", "Kurban Bayramı" → "Kurban Bayramınız" (3. tekil iyelik düşer, 2. çoğul gelir). */
export function yourHoly(name: string): string {
  const vowel = (stem: string): string => {
    const v = [...stem].reverse().find((c) => 'aıeioöuü'.includes(c)) ?? 'e';
    return 'aı'.includes(v) ? 'ı' : 'ei'.includes(v) ? 'i' : 'ou'.includes(v) ? 'u' : 'ü';
  };
  if (/s[ıiuü]$/.test(name)) { const stem = name.slice(0, -2); const v = vowel(stem); return `${stem}n${v}z`; }
  if (/[ıiuü]$/.test(name)) { const stem = name.slice(0, -1); const v = vowel(stem); return `${stem}${v}n${v}z`; }
  return name;
}

export function holyMessage(h: HolyDay): string {
  if (h.kind === 'cuma') return 'Hayırlı cumalar, efendim!';
  return `${yourHoly(h.name)} mübarek olsun!`;
}
