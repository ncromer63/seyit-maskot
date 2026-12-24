// Ayet ve hadis metinlerini KAYNAKTAN birebir çekip src/data/*.json yazar. Metin üretilmez/değiştirilmez.
// Ayet:  quran-json 3.1.2 (jsdelivr), Türkçe = Diyanet İşleri Başkanlığı meali (tanzil.net/trans/tr.diyanet)
// Hadis: HadeethEnc API (hadeethenc.com), dil=tr; yalnız Sahih/Hasen dereceli, <=300 karakter.
// Ağ: yalnız cdn.jsdelivr.net ve hadeethenc.com. Çalıştırma: node scripts/fetch-texts.mjs
import { writeFileSync } from 'node:fs';

const QURAN = 'https://cdn.jsdelivr.net/npm/quran-json@3.1.2/dist/chapters/tr';
const HADEETH = 'https://hadeethenc.com/api/v1';
const MAX_AYAH = 300;
const MAX_HADITH = 300;
const HADITH_TARGET = 150;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Yalnız sure:ayet REFERANSLARI (seçim); metinler kaynaktan gelir. Uzun olanlar otomatik elenir.
const REFS = `2:45 2:152 2:153 2:155 2:156 2:186 2:195 2:201 2:216 2:261 2:263 2:274 2:286
3:8 3:31 3:92 3:134 3:139 3:146 3:159 3:160 3:173 3:200 4:28 4:86 4:147 5:2 5:8 5:35 5:105
6:17 6:162 7:23 7:55 7:56 7:96 7:199 8:2 9:51 9:71 9:119 10:57 10:62 11:88 11:115 12:18 12:87
13:11 13:22 13:28 14:7 14:34 14:40 14:41 15:99 16:18 16:90 16:97 16:128 17:9 17:19 17:23 17:36 17:53 17:80
18:10 18:46 19:96 20:25 20:26 20:27 20:28 20:46 20:82 20:114 20:132 21:35 21:87 21:107 22:77
23:1 23:2 23:118 25:63 25:67 25:74 26:80 27:19 28:24 28:77 29:45 29:69 30:21 30:60 31:12 31:14 31:17 31:19
33:41 33:56 33:70 34:39 35:2 35:10 39:9 39:10 39:36 39:53 40:60 41:30 41:34 41:35 42:36 42:40 42:43
47:7 47:19 49:10 49:11 49:12 49:13 50:16 51:56 53:39 55:60 59:18 60:4 62:10 64:14 64:16 64:17
65:2 65:3 65:7 67:15 76:8 76:9 87:14 87:15 89:27 89:28 89:29 89:30 93:3 93:4 93:5 93:11
94:5 94:6 94:7 94:8 95:4 99:7 99:8 103:1 103:2 103:3 108:1 112:1 112:2 112:3 112:4
1:2 1:5 1:6 2:21 2:110 2:115 2:148 2:183 2:271 2:281 3:27 3:102 3:133 3:147 3:148 3:174 3:185 4:32 4:40 4:48 4:79 4:110
6:160 7:128 7:156 7:180 8:46 8:61 9:105 10:26 10:107 11:6 11:56 11:114 12:64 12:90 12:92 16:96 17:7 17:29 17:37 17:82
18:30 18:107 20:44 21:83 21:88 23:51 24:32 24:52 25:58 26:78 26:79 26:81 26:217 31:22 33:21 39:18 42:25 46:13
51:55 52:48 53:41 54:17 55:26 55:27 57:7 58:11 63:9 64:12 64:15 67:14 68:4 73:8 79:40 79:41 91:9 91:10
92:5 92:6 92:7 93:1 93:2 93:6 93:7 93:8 98:7 98:8 108:2 108:3 110:1 110:2 110:3`
  .split(/\s+/).filter(Boolean);

async function getJson(url) {
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch { /* yeniden dene */ }
    await sleep(500 * (i + 1));
  }
  throw new Error(`Alınamadı: ${url}`);
}

async function ayetler() {
  const bySurah = new Map();
  for (const ref of new Set(REFS)) {
    const [s] = ref.split(':').map(Number);
    if (!bySurah.has(s)) bySurah.set(s, await getJson(`${QURAN}/${s}.json`));
  }
  const out = [];
  for (const ref of new Set(REFS)) {
    const [s, a] = ref.split(':').map(Number);
    const ch = bySurah.get(s);
    const v = ch.verses.find((x) => x.id === a);
    if (!v) { console.log('yok', ref); continue; }
    const text = v.translation;
    if (text.length > MAX_AYAH) { console.log('uzun, elendi', ref, text.length); continue; }
    out.push({
      id: ref,
      ref: `${ch.translation} ${ref}`,
      text,
      source: 'Diyanet İşleri Başkanlığı meali',
    });
  }
  return out;
}

async function hadisler() {
  const out = [];
  const seen = new Set();
  for (let page = 1; out.length < HADITH_TARGET && page <= 30; page++) {
    const list = await getJson(`${HADEETH}/hadeeths/list/?language=tr&category_id=5&page=${page}&per_page=50`);
    if (!list.data?.length) break;
    for (const item of list.data) {
      if (out.length >= HADITH_TARGET) break;
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      await sleep(80);
      let one;
      try { one = await getJson(`${HADEETH}/hadeeths/one/?language=tr&id=${item.id}`); } catch { continue; }
      const grade = String(one.grade ?? '');
      if (!/sahih|hasen/i.test(grade)) continue;
      if (typeof one.hadeeth !== 'string' || one.hadeeth.length === 0 || one.hadeeth.length > MAX_HADITH) continue;
      out.push({
        id: String(one.id),
        text: one.hadeeth,
        attribution: String(one.attribution ?? ''),
        grade,
        source: `HadeethEnc #${one.id}`,
      });
    }
    console.log('sayfa', page, 'toplam', out.length);
  }
  return out;
}

const only = process.argv[2];
if (!only || only === 'ayet') {
  const a = await ayetler();
  writeFileSync(new URL('../src/data/ayetler.json', import.meta.url), JSON.stringify(a, null, 1) + '\n');
  console.log('ayet', a.length);
}
if (!only || only === 'hadis') {
  const h = await hadisler();
  writeFileSync(new URL('../src/data/hadisler.json', import.meta.url), JSON.stringify(h, null, 1) + '\n');
  console.log('hadis', h.length);
}
