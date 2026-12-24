import type { Activity } from './activity';

export type PrayerName = 'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export const PRAYER_ORDER: PrayerName[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

export const PRAYER_LABELS: Record<PrayerName, string> = {
  fajr: 'İmsak',
  sunrise: 'Güneş',
  dhuhr: 'Öğle',
  asr: 'İkindi',
  maghrib: 'Akşam',
  isha: 'Yatsı',
};

/** "HH:MM" yerel saat. */
export type DayTimes = Record<PrayerName, string>;

export type Repeat =
  | { kind: 'none' }
  | { kind: 'daily' }
  | { kind: 'weekdays' }
  /** days: 0 = Pazar ... 6 = Cumartesi */
  | { kind: 'weekly'; days: number[] }
  | { kind: 'monthly' };

/** Hatırlatma ofsetleri (dakika önce): 0 = tam saatinde, 10, 30. Boş dizi = hatırlatma yok. */
export type RemindOffset = 0 | 10 | 30;
export const DEFAULT_REMIND: RemindOffset[] = [10, 0];

export interface Task {
  /** Tekrarın son günü (dahil), "YYYY-MM-DD". */
  until?: string;
  /** Alan kapalıyken geçen dönemler; `to` hariçtir, yoksa hâlâ kapalıdır. */
  off?: Array<{ from: string; to?: string }>;
  /** `until` ve `off` alanlarının son değiştiği an; başka cihazdaki düzenleme kapatmayı ezmesin diye ayrı eşitlenir. */
  untilAt?: number;
  offAt?: number;
  deadline?: true;
  /** Kısmen yapılan görev-günü -> yapıldığı gün; doneAt ile birlikte eşitlenir. */
  partial?: Record<string, string>;
  /** Eski kayıtlar okunurken 0; her düzenlemede milisaniye damgası. */
  updatedAt?: number;
  deleted?: boolean;
  /** Tik kaldırma da tarih başına damgalanır; done'da bulunmaması kaldırılmış demektir. */
  doneAt?: Record<string, number>;
  id: string;
  title: string;
  /** İlk (ya da tek) gün, "YYYY-MM-DD". */
  date: string;
  /** İsteğe bağlı "HH:MM". */
  time?: string;
  repeat: Repeat;
  remind: RemindOffset[];
  /** İsteğe bağlı bitiş saati ("HH:MM"); saat aralığı etkinlikleri için. */
  endTime?: string;
  /** Kategori (ör. "Üniversite"). */
  category?: string;
  /** Serbest not (ör. "Esnek · 45 dk"). */
  note?: string;
  /** "program": varsayılan haftalık programdan gelir (yeniden yüklemede değiştirilir). */
  source?: "program";
  /** Seyit'in etkinliği: elle seçim; 'auto' ya da yok = başlıktan bulunur. */
  act?: Activity | 'auto';
  /** Tamamlanan görev-günü -> tamamlandığı gün ("YYYY-MM-DD"). Tekrarlıda her gün ayrı tutulur. */
  done: Record<string, string>;
  /** Alt adımlar; işaretler "gün:adım" ile tutulur, tekrarlı vazifede her gün yeniden başlar. */
  steps?: Array<{ id: string; t: string; del?: true }>;
  stepDone?: Record<string, number>;
  important?: true;
  /** Atlanan günler ("YYYY-MM-DD" -> true). Yalnız tekrarlı vazifeler için kullanılır. */
  skip?: Record<string, true>;
}

export type RamadanMode = 'auto' | 'on' | 'off';
export const RAMADAN_MODES: RamadanMode[] = ['auto', 'on', 'off'];
export type Honorific = 'Efendi' | 'Bey' | 'Beyefendi' | 'Çelebi' | 'Ağa' | 'Paşa' | 'Hoca' | 'Hafız' | 'Usta' | 'Reis' | 'Hanım' | 'Hanımefendi' | 'Sultan' | '';
export const HONORIFICS: Honorific[] = ['Efendi', 'Bey', 'Beyefendi', 'Çelebi', 'Ağa', 'Paşa', 'Hoca', 'Hafız', 'Usta', 'Reis', 'Hanım', 'Hanımefendi', 'Sultan', ''];

export interface Settings {
  weeklyGoals?: Record<string, number>;
  /** Plaka kodu "34" gibi; seçilmediyse null. */
  province: string | null;
  district: string;
  prayerBefore30: boolean;
  prayerAtTime: boolean;
  sunriseNotify: boolean;
  autostart: boolean;
  roam: boolean;
  /** Karakter boyu (px). */
  mascotSize: 80 | 120 | 180;
  /** Günlük su hedefi (bardak) ve bardak hacmi (ml). */
  /** Çay/kahve molası animasyonları (yalnız balon + küçük nesne). */
  teaBreaks: boolean;
  waterGoal: number;
  waterMl: number;
  /** Uyku penceresi ("HH:MM"): başlangıçtan 30 dk esneme/uyuklama, sonra bitişe kadar sürekli uyku. */
  sleepStart: string;
  sleepEnd: string;
  /** 50 dakikada bir gerinme molası hatırlatması. */
  stretchBreaks: boolean;
  /** Hava durumuna göre hâl (open-meteo, 3 saatte bir). */
  weatherMood: boolean;
  /** Günlük vecize (sabah ve öğleden sonra atasözü/vecize). */
  dailyMotto: boolean;
  /** Ramazan modu: 'auto' = Hicrî takvimden (umm al-qura), 'on' / 'off' = elle. */
  ramadanMode: RamadanMode;
  /** Hitap: ad ve unvan ("Ömer Efendi"); ad boşsa "efendi". */
  userName: string;
  honorific: Honorific;
  /** Odak sayacı süreleri (dakika): odak, kısa mola, her 4 odakta bir uzun mola. */
  focusMin: number;
  breakMin: number;
  longBreakMin: number;
}

export const DEFAULT_SETTINGS: Settings = {
  province: null,
  district: '',
  prayerBefore30: true,
  prayerAtTime: true,
  sunriseNotify: false,
  autostart: true,
  roam: true,
  mascotSize: 120,
  teaBreaks: true,
  waterGoal: 10,
  waterMl: 250,
  sleepStart: "23:30",
  sleepEnd: "07:00",
  stretchBreaks: true,
  weatherMood: true,
  dailyMotto: true,
  ramadanMode: 'auto',
  userName: '',
  honorific: 'Efendi',
  focusMin: 25,
  breakMin: 5,
  longBreakMin: 15,
};

/** Gönderilmiş bildirim anahtarı -> gönderim zamanı (ms). */
export type SentMap = Record<string, number>;
