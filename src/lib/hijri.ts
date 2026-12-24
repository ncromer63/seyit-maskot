const FMT = new Intl.DateTimeFormat('tr-TR-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', year: 'numeric' });

export const HIJRI_MONTHS = [
  'Muharrem', 'Safer', 'Rebiülevvel', 'Rebiülahir', 'Cemaziyelevvel', 'Cemaziyelahir',
  'Recep', 'Şaban', 'Ramazan', 'Şevval', 'Zilkade', 'Zilhicce',
];

export interface HijriDate {
  day: number;
  month: number;
  year: number;
}

/** Yerel takvim gününün Hicrî karşılığı (umm al-qura; Diyanet takvimiyle bir gün sapabilir). */
export function hijriParts(d: Date): HijriDate | null {
  const get = (type: string): number => Number(FMT.formatToParts(d).find((p) => p.type === type)?.value);
  const day = get('day');
  const month = get('month');
  const year = get('year');
  return [day, month, year].every(Number.isFinite) ? { day, month, year } : null;
}

export const isRamadan = (d: Date): boolean => hijriParts(d)?.month === 9;

/** "16 Recep 1448" */
export function hijriDateString(d: Date): string {
  const h = hijriParts(d);
  return h ? `${h.day} ${HIJRI_MONTHS[h.month - 1]} ${h.year}` : '';
}
