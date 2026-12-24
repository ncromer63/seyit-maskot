import { addDays, isValidDateStr, isValidTime, parseDateStr, prayerAt, toDateStr } from './dates';
import { PRAYER_ORDER, type DayTimes, type PrayerName } from './types';

export type TimesProvider = (date: string) => DayTimes | undefined;

const IST = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** Türkiye (Europe/Istanbul) saatiyle "HH:MM". */
const hhmm = (d: Date): string => IST.format(d);

/** Çevrimdışı hesap (adhan, tembel yüklenir, Diyanet/Turkey yöntemi). Saatler cihazın yerel saatindedir. */
export async function computeOffline(lat: number, lon: number, date: string): Promise<DayTimes> {
  const { CalculationMethod, Coordinates, PrayerTimes } = await import('adhan'); // yalnız çevrimdışı yedek gerekince yüklenir
  const pt = new PrayerTimes(
    new Coordinates(lat, lon),
    parseDateStr(date),
    CalculationMethod.Turkey(),
  );
  return {
    fajr: hhmm(pt.fajr),
    sunrise: hhmm(pt.sunrise),
    dhuhr: hhmm(pt.dhuhr),
    asr: hhmm(pt.asr),
    maghrib: hhmm(pt.maghrib),
    isha: hhmm(pt.isha),
  };
}

export interface NextPrayer {
  name: PrayerName;
  time: string;
  at: Date;
  /** Yukarı yuvarlanmış kalan dakika. */
  minutes: number;
}

/** `now` anından sonraki ilk vakit; bugün bittiyse yarının imsakı. */
export function nextPrayer(getTimes: TimesProvider, now: Date): NextPrayer | undefined {
  const today = toDateStr(now);
  for (const date of [today, addDays(today, 1)]) {
    const times = getTimes(date);
    if (!times) continue;
    for (const name of PRAYER_ORDER) {
      const at = prayerAt(date, times[name]);
      if (at > now) {
        return { name, time: times[name], at, minutes: Math.ceil((at.getTime() - now.getTime()) / 60000) };
      }
    }
  }
  return undefined;
}

/** İçinde bulunulan namaz vakti; güneş doğduktan öğleye kadar yoktur, imsaktan önce dünün yatsısı sürer. */
export function currentPrayer(times: DayTimes | undefined, now: Date): Exclude<PrayerName, 'sunrise'> | undefined {
  if (!times) return undefined;
  const last = PRAYER_ORDER.filter((n) => prayerAt(toDateStr(now), times[n]) <= now).at(-1) ?? 'isha';
  return last === 'sunrise' ? undefined : last;
}

const TIME_RE = /(\d{1,2}):(\d{2})/;
const normTime = (raw: unknown): string => {
  const m = typeof raw === 'string' ? TIME_RE.exec(raw) : null;
  if (!m) throw new Error('Geçersiz vakit değeri');
  const t = `${m[1].padStart(2, '0')}:${m[2]}`;
  if (!isValidTime(t)) throw new Error('Geçersiz vakit değeri');
  return t;
};

/** Aladhan aylık takvim yanıtını { "YYYY-MM-DD": DayTimes } haline getirir. */
export function parseAladhanCalendar(json: unknown): Record<string, DayTimes> {
  const data = (json as { data?: unknown } | null)?.data;
  if (!Array.isArray(data) || data.length === 0) throw new Error('Aladhan yanıtı beklenen biçimde değil');
  const out: Record<string, DayTimes> = {};
  for (const item of data as Array<{ timings?: Record<string, unknown>; date?: { gregorian?: { date?: string } } }>) {
    const g = item.date?.gregorian?.date;
    const t = item.timings;
    const parts = typeof g === 'string' ? g.split('-') : [];
    if (!t || parts.length !== 3) throw new Error('Aladhan günü eksik');
    const dateKey = `${parts[2]}-${parts[1]}-${parts[0]}`;
    if (!isValidDateStr(dateKey)) throw new Error('Geçersiz tarih');
    out[dateKey] = {
      fajr: normTime(t.Fajr),
      sunrise: normTime(t.Sunrise),
      dhuhr: normTime(t.Dhuhr),
      asr: normTime(t.Asr),
      maghrib: normTime(t.Maghrib),
      isha: normTime(t.Isha),
    };
  }
  return out;
}
