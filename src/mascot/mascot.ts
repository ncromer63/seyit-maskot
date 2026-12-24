/*
 * MASKOT GÖRSELLERİ: saydam PNG/WebP dosyaları (src/mascot/assets/<poz>.png).
 *   Duygu:  normal (zorunlu), happy, sad
 *   Hareket: walka..walkd (4 kareli yandan yürüyüş, sağa bakan; eski walk1/walkpass/walk2 yedek), dangle (sürüklenirken)
 *   Göz kırpma: blink (normal ile piksel hizalı, gözler kapalı)
 *   Tepki:  pray, surprised, yawn, read, tespih, sleep (oturur, uyuklama), book
 * Eksik poz dosyası normal'e düşer. Hepsi alt-orta hizalı, aynı ölçek, aynı yükseklik olmalıdır
 * (genişlikleri farklı olabilir; object-fit: contain). Betik: scripts/shrink-assets.mjs (240 px boy).
 * Animasyonlar görselin tamamına CSS transform ile uygulanır (mascot.css) ve kapsayıcı #stage'dedir.
 */
export type Pose =
  | 'normal' | 'happy' | 'sad' | 'walk1' | 'walk2' | 'walkpass' | 'dangle' | 'pray' | 'surprised' | 'yawn' | 'read'
  | 'tespih' | 'sleep' | 'book' | 'stir1' | 'stir2' | 'laptop1' | 'laptop2' | 'dumb1' | 'dumb2' | 'water'
  | 'cay' | 'kahve' | 'biyik1' | 'biyik2' | 'selam'
  | 'gerin' | 'yagmur' | 'soguk' | 'sicak' | 'ikram' | 'abdest'
  | 'walka' | 'walkb' | 'walkc' | 'walkd' | 'blink';

/** Dosyası olmayan poz için en yakın mevcut poz zinciri. */
const FALLBACK: Partial<Record<Pose, Pose>> = {
  tespih: 'pray', sleep: 'yawn', book: 'read', stir1: 'normal', stir2: 'stir1', walkpass: 'walk1', walk2: 'walk1',
  laptop1: 'book', laptop2: 'laptop1', dumb1: 'normal', dumb2: 'dumb1', water: 'normal', dangle: 'normal',
  cay: 'water', kahve: 'water', biyik1: 'happy', biyik2: 'biyik1', selam: 'happy',
  gerin: 'happy', yagmur: 'normal', soguk: 'normal', sicak: 'water', ikram: 'kahve', abdest: 'pray',
  walka: 'walk1', walkb: 'walkpass', walkc: 'walk2', walkd: 'walkpass', blink: 'normal',
};

const files = import.meta.glob('./assets/*.{png,webp}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

const byName = new Map<string, string>();
for (const [path, url] of Object.entries(files)) {
  const m = /\/([a-z0-9]+)\.(png|webp)$/.exec(path);
  if (m) byName.set(m[1], url);
}

export function poseUrl(pose: Pose): string {
  let p: Pose | undefined = pose;
  for (let i = 0; p && i < 6; i++) {
    const u = byName.get(p);
    if (u) return u;
    p = FALLBACK[p] ?? (p === 'normal' ? undefined : 'normal');
  }
  return '';
}

/** Karelerin önceden çözülmesi (decode) için. */
export function preloadPoses(poses: Pose[]): void {
  for (const p of poses) {
    const i = new Image();
    i.src = poseUrl(p);
    void i.decode().catch(() => undefined);
  }
}

/** Bu poz için gerçek dosya var mı (yoksa normal'e düşülür). */
export const hasPose = (pose: Pose): boolean => byName.has(pose);

/** Görsel gösterim boyunda çözülsün diye boy niteliğini ayarlar (genişlik orantılı; CSS de aynı boyu verir). */
export function setMascotHeight(img: HTMLImageElement, px: number): void {
  img.height = px;
}

export function createMascotImage(): HTMLImageElement {
  const img = document.createElement('img');
  img.id = 'mascot';
  img.alt = 'Seyit maskotu';
  img.draggable = false;
  img.decoding = 'async'; // çözme ana iş parçacığını tutmasın
  img.src = poseUrl('normal');
  return img;
}
