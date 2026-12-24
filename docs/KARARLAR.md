# Kararlar

Kısa ADR listesi. Biçim: karar, gerekçe, durum.

1. **Tauri, Electron değil.** Gerekçe: RAM tavanı 100 MB. Electron kendi Chromium'unu getirir; Tauri sistemin WebView2'sini kullanır. Durum: kabul.
2. **WebView2 bayrakları.** `--in-process-gpu`, `NetworkServiceInProcess2`, tek renderer, GPU kapalı. Ölçüm: ~100-102 MB/7 süreç → 81-93 MB/5 süreç (yerel durum notu). Aynı bayraklar tüm pencerelerde birebir olmalıdır (WebView2 ortam kuralı). GPU kapalıyken saydamlık tam ekranda doğrulanmadı. Durum: kabul, saydamlık doğrulaması açık.
3. **Gemini PNG pozları, chroma-key.** Karakter Gemini ile üretilir, yeşil perde kaldırılır, 240 px PNG olarak saklanır. Ifade değişimi dosya değişimi + CSS animasyondur. SVG ve canlı çizim RAM ve emek açısından elendi. Durum: kabul.
4. **Hava için open-meteo.** Anahtarsız, ücretsiz, yalnız koordinat ister. Üç saatte bir çekilir. Durum: kabul.
5. **Namaz vakti: aladhan, yöntem 13 (Diyanet).** Çevrimdışı yedek `adhan` kütüphanesidir. Durum: kabul.
6. **Tıklama geçirgenliği alfa maskesiyle.** Rust iş parçacığı imleç konumunu yollar; ön yüz o pikselin alfa değerine bakar. Yalnız karakter pikselleri tıklanır. Webview'e göre bir CSS yolu yeterli olmadı (varsayım: `pointer-events` piksel düzeyinde çalışmaz). Durum: kabul; ekranda doğrulanmadı.
7. **Ayet/hadis kaynaktan birebir.** Model üretmez. Ayet: risan/quran-json (Diyanet meali). Hadis: HadeethEnc. `kuran.diyanet.gov.tr` API'sine dokunulmaz. Ayrıntı: `docs/KAYNAKLAR.md`. Durum: kabul.
8. **Ses yok.** Kullanıcı kararı (2026-12-15). Durum: kabul.
9. **Panel isteğe bağlı pencere.** Kapanınca yok edilir; panel açıkken renderer ~+35 MB. Durum: kabul.
