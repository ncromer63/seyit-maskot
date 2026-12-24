import type { Activity } from './activity';

/** Türkçe karakterleri sadeleştirir: "Çalış" -> "calis". */
export function fold(s: string): string {
  return s
    .toLocaleLowerCase('tr-TR')
    .replace(/ç/g, 'c').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ü/g, 'u')
    .replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u');
}

/**
 * Etkinlik -> sadeleştirilmiş kök listesi. Yeni anahtar kelime eklemek için yalnız buraya yazılır.
 * Kök sözcük BAŞI olarak eşleşir ("yuru" -> "yürüyüş"); sonu "$" olan kök tam sözcük ister ("su$" -> "sunum" değil).
 * Boşluklu kök ardışık sözcüklerdir ("ev isleri"). Sıra önemlidir: ilk eşleşen etkinlik kazanır.
 */
export const ACTIVITY_WORDS: ReadonlyArray<readonly [Exclude<Activity, 'busy'>, readonly string[]]> = [
  ['sleep', ['uyku', 'uyu', 'sekerleme']],
  ['pray', ['namaz', 'ibadet', 'dua$', 'zikir', 'tesbih', 'tespih', 'cami', 'cuma', 'teravih']],
  ['water', ['su$']],
  ['chores', ['bulasik', 'temizlik', 'camasir', 'utu', 'ev isleri', 'alisveris', 'market', 'duzen', 'supurge', 'toz$']],
  ['stir', ['yemek', 'yemeg', 'ogun', 'kahvalti', 'pisir', 'mutfak']],
  ['walk', ['yuru', 'kosu', 'kos$', 'jogging', 'bisiklet', 'doga', 'gezi', 'tempo', 'futbol', 'basketbol', 'tenis', 'voleybol']],
  ['dumbbell', ['spor', 'fitness', 'gym$', 'salon', 'agirlik', 'antrenman', 'idman', 'kas$', 'squat', 'yoga', 'pilates', 'yuzme', 'havuz']],
  [
    'laptop',
    ['bilgisayar', 'kod$', 'kodla', 'yazilim', 'proje', 'toplanti', 'mail', 'rapor', 'sunum', 'is$', 'mesai', 'universite', 'siber', 'yapay',
      'ingilizce', 'kariyer', 'haci', 'finans', 'blockchain', 'plan'],
  ],
  ['book', ['kitap', 'ders', 'calis', 'odev', 'sinav', 'ezber', 'okuma', 'oku$', 'okul', 'kuran', 'tefsir', 'hadis', 'arastir', 'not$']],
  ['rest', ['dinlen', 'serbest', 'mola', 'kisisel zaman', 'film', 'dizi$', 'oyun', 'tatil']],
];

/** Başlık sözcük listesinde kök eşleşiyor mu? (boşluklu kök: ardışık sözcük başları) */
function matches(words: string[], stem: string): boolean {
  const exact = stem.endsWith('$');
  const parts = (exact ? stem.slice(0, -1) : stem).split(' ');
  for (let i = 0; i + parts.length <= words.length; i++) {
    const ok = parts.every((p, j) => {
      const w = words[i + j];
      return j === parts.length - 1 && !exact ? w.startsWith(p) : j === parts.length - 1 && exact ? w === p : w === p || w.startsWith(p);
    });
    if (ok) return true;
  }
  return false;
}

/** Başlıktan etkinlik; eşleşme yoksa null. */
export function matchActivity(title: string): Exclude<Activity, 'busy'> | null {
  const words = fold(title).split(/[^a-z0-9]+/).filter(Boolean);
  for (const [act, stems] of ACTIVITY_WORDS) if (stems.some((s) => matches(words, s))) return act;
  return null;
}
