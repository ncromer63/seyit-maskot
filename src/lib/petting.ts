/** Fareyle sevme (ileri-geri gezdirme) algılayıcı: saf, zaman damgalı. */
export const PET_WINDOW_MS = 2000;
export const PET_FLIPS = 3;
export const PET_COOLDOWN_MS = 60_000;
export const PET_MIN_TRAVEL = 6; // px: bundan kısa titremeler yön değişimi sayılmaz

export interface PetState {
  /** 0: henüz yön yok. */
  dir: 0 | 1 | -1;
  /** Son uç noktası (yön değişiminin ölçüldüğü x). */
  ext: number;
  flips: number[];
  lastTrigger: number;
}

export const newPet = (): PetState => ({ dir: 0, ext: NaN, flips: [], lastTrigger: -Infinity });

/** Fare x konumunu (`t` ms) işler; 2 sn içinde 3+ yön değişimi olursa (bekleme dışında) true döner. */
export function petMove(s: PetState, x: number, t: number): boolean {
  if (s.dir === 0) {
    if (Number.isNaN(s.ext)) s.ext = x; // ilk konum
    const d = x - s.ext;
    if (Math.abs(d) >= PET_MIN_TRAVEL) {
      s.dir = d > 0 ? 1 : -1;
      s.ext = x;
    }
    return false;
  }
  const delta = x - s.ext;
  if (Math.sign(delta) === s.dir) {
    s.ext = x; // aynı yönde ilerliyor
    return false;
  }
  if (Math.abs(delta) < PET_MIN_TRAVEL) return false;
  s.dir = s.dir === 1 ? -1 : 1;
  s.ext = x;
  s.flips = [...s.flips, t].filter((f) => t - f <= PET_WINDOW_MS);
  if (s.flips.length >= PET_FLIPS && t - s.lastTrigger >= PET_COOLDOWN_MS) {
    s.lastTrigger = t;
    s.flips = [];
    return true;
  }
  return false;
}

/** Fare maskottan ayrılınca yön izi sıfırlanır (bekleme süresi korunur). */
export function petReset(s: PetState): void {
  s.dir = 0;
  s.ext = NaN;
  s.flips = [];
}
