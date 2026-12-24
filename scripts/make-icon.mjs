// Maskot PNG'sinin üst kısmından (fes + yüz) 1024 px ikon üretir: src-tauri/app-icon.png (sonra `tauri icon`).
// Kırpma, görselin genişliğine göredir (kare: genişliğin %70'i, yukarıdan %4 boşlukla).
import { readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

// Kaynak: argüman (yüksek çözünürlüklü özgün PNG) ya da assets/normal.png. Küçültülmüş (240 px) dosyadan üretme.
const buf = readFileSync(process.argv[2] ?? new URL('../src/mascot/assets/normal.png', import.meta.url));
const w = buf.readUInt32BE(16);
const h = buf.readUInt32BE(20);
const side = Math.round(w * 0.7);
const x = Math.round((w - side) / 2);
const y = Math.round(h * 0.04);
const svg =
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${x} ${y} ${side} ${side}" width="1024" height="1024">` +
  `<rect x="${x}" y="${y}" width="${side}" height="${side}" fill="#f5ead2"/>` +
  `<image href="data:image/png;base64,${buf.toString('base64')}" width="${w}" height="${h}"/></svg>`;
const png = new Resvg(svg).render().asPng();
writeFileSync(new URL('../src-tauri/app-icon.png', import.meta.url), png);
console.log('app-icon.png', png.length, 'bayt');
