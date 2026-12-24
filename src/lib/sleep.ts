export type SleepPhase = 'drowsy' | 'deep' | null;

const toMin = (t: string): number => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

/**
 * Uyku penceresi: başlangıçtan sonraki 30 dk "drowsy" (esneme/uyuklama), sonrası bitişe kadar "deep" (sürekli uyku).
 * Pencere gece yarısını aşabilir (23:30–07:00).
 */
export function sleepPhase(now: Date, start: string, end: string): SleepPhase {
  const m = now.getHours() * 60 + now.getMinutes();
  const s = toMin(start);
  const e = toMin(end);
  const rel = (x: number): number => (x - s + 1440) % 1440; // başlangıçtan geçen dakika
  const len = (e - s + 1440) % 1440 || 1440;
  const r = rel(m);
  if (r >= len) return null;
  return r < 30 ? 'drowsy' : 'deep';
}
