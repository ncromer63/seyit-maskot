// Maskot görsellerini 240 px boya indirir (yalnız küçültme; yükseklik zaten <=240 ise dokunmaz).
// Çalıştırma: node scripts/shrink-assets.mjs   (src/mascot/assets/*.png üzerine yazar)
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const TARGET_H = 240;
const dir = new URL('../src/mascot/assets/', import.meta.url);
for (const name of readdirSync(dir).filter((n) => n.endsWith('.png'))) {
  const buf = readFileSync(new URL(name, dir));
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  if (h <= TARGET_H) { console.log(name, `${w}x${h}`, 'atlandı'); continue; }
  const nw = Math.round((w * TARGET_H) / h);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${nw}" height="${TARGET_H}" viewBox="0 0 ${nw} ${TARGET_H}"><image href="data:image/png;base64,${buf.toString('base64')}" width="${nw}" height="${TARGET_H}"/></svg>`;
  const out = new Resvg(svg).render().asPng();
  writeFileSync(new URL(name, dir), out);
  console.log(name, `${w}x${h}`, '->', `${nw}x${TARGET_H}`, `${buf.length} -> ${out.length} bayt`);
}
