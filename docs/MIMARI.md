# Mimari

Kaynak: `src-tauri/src/lib.rs`, `src/**` (2026-12-16). Doğrulanmayan yerler "varsayım" diye işaretlidir.

## Pencereler
- **mascot** (`index.html`): saydam, çerçevesiz, her zaman üstte, görev çubuğunda yok, 170×190 px. Açılışta oluşturulur, hep açık kalır.
- **panel** (`panel.html`): 380×560 px, ortalı. Yalnız ihtiyaç olunca oluşturulur, kapanınca yok edilir (RAM için). Sekmeler: `today`, `tasks`, `settings`.
- İki pencere de aynı WebView2 kullanıcı verisi klasörünü paylaşır; bu yüzden tarayıcı argümanları birebir aynıdır (`BROWSER_ARGS`).

## Rust tarafı (`src-tauri/src/lib.rs`)
- **WebView2 bayrakları:** `--disable-gpu --disable-gpu-compositing --in-process-gpu --enable-features=NetworkServiceInProcess2 --renderer-process-limit=1`, arka plan ağı ve eklentiler kapalı, JS yığını 32 MB. Sayfa yüklenince `ICoreWebView2_19` ile bellek hedefi LOW yapılır.
- **İmleç izleme iş parçacığı:** imleç maskot penceresindeyse ~40 ms'de bir pencereye göre konumu `cursor-pos` olayıyla yollar; dışındayken 80 ms yoklar, çıkışta bir kez `cursor-leave` yollar. Ön yüz bu konumda piksel alfa değerine bakıp tıklamayı geçirir ya da yakalar.
- **Tek örnek:** ikinci açılış maskotu öne getirir; `--autostart` yoksa paneli açar.
- **Otomatik başlatma:** `tauri-plugin-autostart`, argüman `--autostart` (açılışta yalnız maskot, panel yok). Kayıt: `HKCU\...\Run`.
- **Tepsi simgesi:** sol tık paneli açar; menü: Paneli aç, Maskotu göster/gizle, Çıkış.
- **Komutlar:** `quit`, `show_panel(tab)`.
- **Eklentiler:** store (kalıcı veri), notification, http (ağ izin listesi için), autostart, single-instance.

## TypeScript modülleri
| Yol | Görev |
|---|---|
| `src/mascot/main.ts` | Maskot davranışı: tık/çift tık/sağ tık, sürükleme, yerçekimi, poz seçimi, balon, bildirim, hava çekme |
| `src/mascot/mascot.ts`, `*.css`, `assets/` | Poz görselleri (PNG) ve CSS animasyonu |
| `src/panel/main.ts`, `days.ts` | Panel arayüzü: gün sekmeleri, görevler, tercihler |
| `src/state.ts` | Store sarmalayıcı; `state-changed` olayıyla iki pencereyi eşler |
| `src/timetable.ts` | Namaz vakti çekme (aladhan, yöntem 13) ve çevrimdışı hesap yedeği |
| `src/lib/scheduler.ts`, `recurrence.ts` | Hatırlatma zamanlama, tekrar kuralları |
| `src/lib/score.ts` | Haftalık 100 puan |
| `src/lib/prayer.ts`, `prayerlog.ts` | Vakit hesabı (`adhan`), namaz tiki |
| `src/lib/holy.ts` | Cuma/kandil/bayram tablosu |
| `src/lib/weather.ts` | open-meteo yanıtı → hâl |
| `src/lib/water.ts`, `sleep.ts`, `activity.ts` | Su, uyku penceresi, mola ve gerinme |
| `src/lib/poseForTask.ts`, `program.ts`, `words.ts` | Görev→poz, haftalık program, günün sözleri |
| `src/data/*.json` | Ayet, hadis, haftalık program verisi |

## Veri
Tüm veri yerel store'dadır (görevler, ayarlar, puan geçmişi, vakit önbelleği). Dışarı yalnız il koordinatı gider.
Çevrimdışıyken vakitler `adhan` ile hesaplanır (varsayım: Diyanet ile birkaç dakika fark olabilir).
