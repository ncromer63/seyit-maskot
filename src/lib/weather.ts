export type WeatherKind = 'yagmur' | 'kar' | 'sicak' | 'soguk' | 'normal';

const inRange = (c: number, ranges: Array<[number, number]>): boolean => ranges.some(([a, b]) => c >= a && c <= b);

/** WMO hava kodu + sıcaklıktan (°C) maskotun hâli. */
export function weatherKind(code: number, tempC: number): WeatherKind {
  if (inRange(code, [[51, 67], [80, 82], [95, 99]])) return 'yagmur';
  if (inRange(code, [[71, 77], [85, 86]])) return 'kar';
  if (tempC >= 30) return 'sicak';
  if (tempC <= 5) return 'soguk';
  return 'normal';
}

/** Open-Meteo `current` yanıtını doğrular; geçersizse null. */
export function parseOpenMeteo(json: unknown): { code: number; temp: number } | null {
  const cur = (json as { current?: { temperature_2m?: unknown; weather_code?: unknown } } | null)?.current;
  const temp = cur?.temperature_2m;
  const code = cur?.weather_code;
  if (typeof temp !== 'number' || typeof code !== 'number' || !Number.isFinite(temp) || !Number.isFinite(code)) return null;
  return { code, temp };
}
