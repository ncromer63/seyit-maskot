import { addDays, prayerAt } from './dates';
import { canTickPrayer, FARD, prayerDoneKey, type PrayerDone } from './prayerlog';
import type { DayTimes, PrayerName } from './types';

/** Kaza sayaçları: 5 vakit, hiçbiri negatif olmaz. */
export type Kaza = Record<'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha', number>;
export const EMPTY_KAZA: Kaza = { fajr: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 };
export const KAZA_MAX = 99_999;

/** Kaza kartı ve sorular için vakit adları (imsak yerine "Sabah"). */
export const KAZA_LABELS: Record<keyof Kaza, string> = { fajr: 'Sabah', dhuhr: 'Öğle', asr: 'İkindi', maghrib: 'Akşam', isha: 'Yatsı' };

/** Yatsıdan bu kadar sonra "bugün" için sorulur. */
export const ASK_AFTER_ISHA_MIN = 60;
export const ASK_DAYS = 7;

/** Bir tarih -> true kaydı ("YYYY-MM-DD" ya da "YYYY-MM-DD:vakit" anahtarlı). */
export type FlagMap = Record<string, true>;

const clampCount = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) ? Math.min(KAZA_MAX, Math.max(0, Math.round(n))) : 0);

/** Eksik/bozuk değerleri 0'a çeker. */
export const normalizeKaza = (k: Partial<Record<string, unknown>> | undefined | null): Kaza => ({
  fajr: clampCount(k?.fajr), dhuhr: clampCount(k?.dhuhr), asr: clampCount(k?.asr), maghrib: clampCount(k?.maghrib), isha: clampCount(k?.isha),
});

/** Sayaç değişikliği; sonuç hiçbir zaman negatif olmaz. */
export function adjustKaza(k: Kaza, name: keyof Kaza, delta: number): Kaza {
  return { ...k, [name]: clampCount(k[name] + delta) };
}

export const setKazaCount = (k: Kaza, name: keyof Kaza, value: number): Kaza => ({ ...k, [name]: clampCount(value) });

export const kazaTotal = (k: Kaza): number => FARD.reduce((s, n) => s + k[n as keyof Kaza], 0);

export const isKazaName = (n: PrayerName): n is keyof Kaza => n !== 'sunrise';

export interface MissedPrayer {
  date: string;
  name: keyof Kaza;
}

/** Günün yatsısından 60 dk sonrası; vakit yoksa null. */
export const askThreshold = (date: string, times: DayTimes | undefined): Date | null =>
  times ? new Date(prayerAt(date, times.isha).getTime() + ASK_AFTER_ISHA_MIN * 60_000) : null;

/**
 * Tiklenmemiş ve kazaya yazılmamış vakitler (en yeni gün önce). Geçmiş günler vakti girmişse; bugün ise yalnız yatsı + 60 dk sonra.
 * Hiçbir vakit kendiliğinden kazaya sayılmaz: yalnız kullanıcı "kılamadım" der.
 */
export function missedPrayers(
  today: string, now: Date, getTimes: (date: string) => DayTimes | undefined, done: PrayerDone, logged: FlagMap, days = ASK_DAYS,
): MissedPrayer[] {
  const out: MissedPrayer[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(today, -i);
    const times = getTimes(date);
    if (!times) continue;
    if (date === today) {
      const th = askThreshold(date, times);
      if (!th || now < th) continue;
    }
    for (const name of FARD as Array<keyof Kaza>) {
      const key = prayerDoneKey(date, name);
      if (canTickPrayer(date, times[name], now) && !done[key] && !logged[key]) out.push({ date, name });
    }
  }
  return out;
}

/**
 * Soru zamanı: bugünün yatsısı + 60 dk geçtiyse bugün; geçmediyse (ertesi sabah, kaçırıldıysa) dün.
 * Dün yalnız özellik daha önce çalışmışsa (asked boş değilse) sorulur: ilk kurulumda eski günler sorulmaz.
 * Zaten sorulmuş günler tekrar sorulmaz. Dönen tarih için çağıran asked'a yazar.
 */
export function kazaAskTarget(today: string, now: Date, getTimes: (date: string) => DayTimes | undefined, asked: FlagMap): string | null {
  const th = askThreshold(today, getTimes(today));
  if (th && now >= th) return asked[today] ? null : today;
  const yesterday = addDays(today, -1);
  if (!asked[yesterday] && Object.keys(asked).length > 0) return yesterday;
  return null;
}

/** "İkindi", "İkindi ve Yatsı", "Öğle, İkindi ve Yatsı". */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} ve ${names[names.length - 1]}`;
}

/** Soru balonu; `when` "Bugün" ya da "Dün". */
export const askText = (when: 'Bugün' | 'Dün', names: Array<keyof Kaza>): string =>
  `${when} ${joinNames(names.map((n) => KAZA_LABELS[n]))} işaretlenmemiş. Kıldınız mı? “Bugün” sekmesinden bildirebilirsiniz.`;

/** Eski kayıtları atar: yalnız `keepDays` gün içindekiler kalır. */
export function pruneFlags(flags: FlagMap, today: string, keepDays = 30): FlagMap {
  const min = addDays(today, -keepDays);
  return Object.fromEntries(Object.entries(flags).filter(([k]) => k.slice(0, 10) >= min)) as FlagMap;
}
