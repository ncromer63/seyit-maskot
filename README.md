# Seyit — Osmanlı masaüstü maskotu

Seyit, ekranda yaşayan küçük bir Osmanlı efendisidir. Görevleri hatırlatır. Namaz vakitlerini bildirir. Su, mola ve uyku saatini söyler. Windows için yazılmıştır (Tauri 2).

![Seyit Efendi](docs/maskot/seyit-efendi.png)

> Not: ekran görüntüsü yerine karakter görseli konmuştur. Gerçek ekran görüntüsü eklenecek.

## Özellikler
- **Vazifeler:** başlık yaz, Enter'a bas. Hatırlatma: saatinden 10 dk önce ve saatinde. Bitmeyenler "Geciken" listesine düşer.
- **Haftalık düzen:** Bugün, Pzt…Pzr ve Haftalık sekmeleri. Her gün ve haftanın belli günlerinde tekrar eden vazifeler.
- **Haftalık puan:** 100 üzerinden. Gününde biten görev 1, geç biten 0,5, yapılmayan 0.
- **Vazifeye göre hareket:** Seyit vazifenin adından ne yapacağını anlar (ör. spor → dambıl, ders → kitap, namaz → tespih, toplantı → bilgisayar). Vazife süresince (bitiş yazılmamışsa bir sonraki vazife başlayana dek) o hareketi yapar; araya esneme veya şakalaşma girmez. Formdaki "Seyit ne yapsın?" seçimiyle elle de belirlenir. Kelime sözlüğü: `src/lib/activityWords.ts`.
- **Namaz vakitleri:** Diyanet yöntemiyle (`api.aladhan.com`, yöntem 13). Vakitten 30 dk önce, 10 dk önce (abdest) ve vaktinde bildirim. Namaz tiki.
- **Âyet ve hadis:** günde en az bir âyet ve bir hadis. Âyet Diyanet mealindendir. Metinler kaynaktan birebir alınır. Pencerede son nasihat ve "Bir nasihat daha" düğmesi.
- **Günlük vecize:** sabah ve öğleden sonra birer atasözü (14 gün tekrarsız).
- **Su:** günde 10 bardak (07:30–22:30 arası).
- **Uyku penceresi:** 23:30–07:00. Esneme yalnız uyku öncesi yarım saatte.
- **Çay ve kahve molaları**, **gerinme** ve **göz molası**.
- **Cuma, kandil ve bayram selamı.** Sabah selamı yalnız 05:00–08:59.
- **Hava hâli:** `api.open-meteo.com` ile (3 saatte bir). Yağmurda şemsiye, soğukta atkı, sıcakta ter siler.
- **Odak sayacı** (25/5 dk) ve **sessiz mod** (1 saat).
- **Ctrl+Alt+S:** hızlı vazife ekleme.
- **Yedekleme:** `Belgeler\Seyit-yedek-YYYYMMDD.json`.
- **Eğlence:** bıyık burma, selam, ikram, fıkra anlatma, fareyle okşayınca gıdıklanma.
- **Ramazan modu:** Hicrî takvimden otomatik (Tercihler'den açık/kapalı). Tek tıkta iftara/sahura kalan süre, imsaktan 45 dk önce sahur uyarısı, akşam vaktinde iftar selamı.
- **Kaza namazı:** tiklenmeyen vakit kendiliğinden kazaya yazılmaz. Yatsıdan 60 dk sonra (kaçarsa ertesi sabah) Seyit sorar; son 7 gün için Kıldım / Kılamadım / Sonra. Bugün sekmesinde kaza sayaçları.
- **Haftanın karnesi:** Pazar 19:00'dan sonra balon, bildirim ve panel kartı (puan, vazife oranı, namaz /35, su, en iyi gün).
- **Özel günler:** doğum günü, yıldönümü; o gün sabah ve bir gün önce hatırlatır (29 Şubat artık olmayan yılda 28 Şubat).
- **Hitap:** Tercihler'de ad ve unvan ("Ömer Efendi"); boşsa "efendi".
- **Pencere:** büyütülüp küçültülebilir, içerik pencereye göre yerleşir.

## Etkileşim
- **Tek tık:** sıradaki namaz vakti.
- **Çift tık:** sıradaki vazife ve kalan süre.
- **Üç tık:** bıyık burma. **Orta tık:** fıkra.
- **Sağ tık:** menü.
- **Sürükle:** sarkaç gibi sallanır.
- Yalnız karakterin pikselleri tıklanır. Saydam alan tıklamayı geçirir.

## Gizlilik ve ağ
- Ağ yalnız iki adrese çıkar: `api.aladhan.com` (vakitler) ve `api.open-meteo.com` (hava).
- Yalnız il koordinatı gönderilir. Görev veya kişisel veri gönderilmez.
- Tüm veri yerelde saklanır.
- Ses yoktur. Bildirimler sessizdir.

## RAM bütçesi
- Sınır: 100 MB (özel bellek, süreç ağacı, yalnız maskot).
- Ölçüm: ~84 MB (ölçümlerde 81–93 MB aralığı). Panel açıkken ~+35 MB.
- Nasıl ölçülür: `seyit.exe` süreç ağacındaki (WebView2 çocukları dahil) her sürecin özel çalışma kümesini topla (Görev Yöneticisi'nde "Bellek" sütunu; ya da PowerShell `Get-Process` ile `PrivateMemorySize64`). Maskot `--autostart` ile ve panel kapalıyken ölçülür.

## Gereksinimler
- Windows 10 veya 11, WebView2 çalışma zamanı
- Node.js 20+
- Rust (stable, msvc araç zinciri)

## Kurulum ve komutlar
```
npm ci
npm run dev            # vite geliştirme sunucusu (127.0.0.1:1420)
npm run tauri dev      # Tauri ile birlikte çalıştır
npm test               # Vitest
npm run build          # tsc --noEmit + vite build
npm run tauri build    # NSIS kurulum paketi
npm run icon           # ikonları yeniden üret
```
Hızlı derleme: `npm run tauri build -- --no-bundle` (çıktı `src-tauri/target/release/seyit.exe`).

## Proje yapısı
```
src/
  mascot/        maskot penceresi (davranış, poz görselleri, CSS)
  panel/         panel penceresi (görevler, sekmeler, tercihler)
  lib/           saf mantık + testler
  data/          ayet, hadis, haftalık program
  state.ts       store sarmalayıcı
  timetable.ts   namaz vakti çekme
src-tauri/       Rust: pencereler, tepsi, otomatik başlatma, WebView2 bayrakları
scripts/         veri ve ikon betikleri (bkz. scripts/README.md)
docs/            MIMARI, KARARLAR, KAYNAKLAR, GOREV-KARTI, maskot görselleri
```

## Veri kaynakları
- **Ayet:** risan/quran-json, Türkçe metin Diyanet İşleri Başkanlığı mealidir. Metin birebir kopyalanır.
- **Hadis:** HadeethEnc (Türkçe). Birebir kopya.
- **Kandil ve bayram tablosu:** Diyanet 2026–2027 dini günler takvimi (basın kaynaklı). `src/lib/holy.ts` içindedir. **Her yıl güncellenmelidir.**
- Ayrıntı ve lisanslar: `docs/KAYNAKLAR.md`.
- kuran.diyanet.gov.tr API'sine dokunulmaz. Diyanet hadis sitesi kazınmaz.

## Otomatik başlatma
Yalnız `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` altına `Seyit` kaydı yazılır (`--autostart` argümanıyla). Sistem geneli ayar değişmez. Kapatmak için panelde Tercihler.

## Geliştirici belgeleri
`AGENTS.md` (kurallar), `docs/MIMARI.md`, `docs/KARARLAR.md`, `CHANGELOG.md`.

## Kendi haftalık programın
`src/data/program.json` örnek programdır. Kendi programını aynı biçimde `src/data/program.local.json` dosyasına yaz: bu dosya git dışıdır ve yalnız masaüstü derlemesine girer.

## Telefon eşitlemesi (isteğe bağlı)
Kendi Supabase projeni aç, `supabase/schema.sql` ve `supabase/push.sql` dosyalarını çalıştır, `.env.local.example` dosyasını `.env.local` olarak kopyalayıp doldur. `push.sql` içindeki proje adresini kendi adresinle değiştir. Anahtar yoksa uygulama eşitlemesiz çalışır.

## Lisans
Açık kaynak lisansı verilmemiştir; kodun ve maskot görsellerinin tüm hakları saklıdır. Âyet ve hadis metinleri kendi kaynaklarının koşullarına tabidir: `docs/KAYNAKLAR.md`.
