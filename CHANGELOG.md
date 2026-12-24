# Değişiklik Günlüğü

Biçim: [Keep a Changelog](https://keepachangelog.com/tr/1.1.0/). Kaynak: `git log`.

## [Yayınlanmadı]

### Eklendi
- Ramazan modu (Hicrî takvim, iftar/sahur süresi ve bildirimleri), kaza namazı sayaçları ve "Kıldın mı?" sorusu, haftalık karne, özel günler, hitap ayarı; yedeğe yeni anahtarlar.
- Cuma, kandil ve bayram selamı; open-meteo ile hava hâli; gerinme ve göz molası; ikram; gün sekmeleri; Osmanlı motifleri. Yalnız karakter pikselleri tıklanır.
- Gemini kareleri: çay, kahve, bıyık burma, selam.
- Su hatırlatması ve sayacı, uyku penceresi, tercihler; 11 kare PNG.
- Çay/kahve molaları; sarkaç sürükleme (±35°, iniş tozu).
- Haftalık program, saat aralığı etkinlikleri, kare animasyonu, Osmanlı panel dili.
- Görev anahtar kelimesine göre poz; tespih, uyku, kitap pozları; boşta havuz; gece uyku ağırlığı.
- `--autostart` argümanı; açılışta panel; boşta animasyonlar (selam, bakınma, sevinç, uyuklama); toz bulutu; balon pop.
- Poz sistemi, yerçekimi, tek/çift tık, namaz tiki, günün sözleri.
- Maskot görseli PNG; panel (lucide), store, vakit tablosu; Tauri iskeleti; ikonlar.
- Saf mantık: zamanlama, tekrar, puantaj, namaz, 81 il; Vitest.

### Değişti
- Çift tık yalnız sıradaki vazifeyi gösterir.
- WebView2 RAM bayrakları: in-process GPU, ağ servisi; düşük RAM tarayıcı argümanları.
- Sarkaç sürükleme netleşti (hemen dangle, fare bırakma ile bitiş).

### Düzeltildi
- Mola zamanlayıcı sızıntısı.
- Derleme: `serde_json` bağımlılığı (plugins yapılandırması için).
- Codex incelemesinin 9 bulgusu (7. tur).
