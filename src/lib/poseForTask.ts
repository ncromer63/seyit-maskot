export type TaskPose = 'book' | 'tespih' | 'sleep' | 'walk' | 'read';

/** Türkçe karakterleri sadeleştirir: "Çalış" -> "calis". */
function fold(s: string): string {
  return s
    .toLocaleLowerCase('tr-TR')
    .replace(/ç/g, 'c').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ü/g, 'u')
    .replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u');
}

// Sıra önemli: ilk eşleşen kazanır. Anahtar kelimeler sözcük başlangıcı olarak aranır.
const RULES: Array<[TaskPose, string[]]> = [
  ['tespih', ['kuran', 'zikir', 'tespih', 'tesbih', 'dua']],
  ['sleep', ['uyu', 'dinlen', 'sekerleme']],
  ['walk', ['yuru', 'spor', 'kos']],
  ['book', ['kitap', 'oku', 'ders', 'calis']],
  ['read', ['liste', 'plan']],
];

/** Görev başlığına göre maskot pozu; eşleşme yoksa "read". */
export function poseForTask(title: string): TaskPose {
  const words = fold(title).split(/[^a-z0-9]+/).filter(Boolean);
  for (const [pose, keys] of RULES) {
    if (words.some((w) => keys.some((k) => w.startsWith(k)))) return pose;
  }
  return 'read';
}
