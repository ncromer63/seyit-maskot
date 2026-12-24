# AGENTS.md - Seyit: zorunlu çalışma kuralları

Bu repo **Seyit** Windows masaüstü maskotudur (Tauri 2 + Vite + TypeScript). Başlamadan önce `docs/MIMARI.md`, `docs/KARARLAR.md`, `docs/ozel/DURUM.md` (yerel, git dışı) ve `docs/GOREV-KARTI.md` dosyalarını oku.

## Sınırlar (asla)
- **RAM tavanı 100 MB** (özel bellek, süreç ağacı, yalnız maskot). RAM'i artıran özelliği eklemeden önce kullanıcıyı uyar. Her sürümde ölçüm yenilenir (`README.md`, "RAM bütçesi").
- **Ses yok.** Bildirimler sessizdir; uygulama hiçbir ses çalmaz.
- **Ağ izin listesi:** yalnız `api.aladhan.com` ve `api.open-meteo.com`. Yeni adres eklemek kullanıcı kararıdır. Yalnız il koordinatı gönderilir; kullanıcı verisi gönderilmez.
- **Ayet ve hadis modelden üretilmez.** Metinler kaynaktan birebir çekilir (`scripts/fetch-texts.mjs`); düzeltme, kısaltma, yeniden yazım yok.
- `kuran.diyanet.gov.tr` API'sine dokunulmaz (şifreli yanıt verir). Diyanet hadis sitesi kazınmaz.
- Kandil/bayram tablosu (`src/lib/holy.ts`) her yıl Diyanet takvimiyle güncellenir.
- Gerçek kişisel veri, token ve parola repoya, teste ve loga girmez; testler sentetik veri kullanır.
- Otomatik başlatma yalnız `HKCU\...\Run`; sistem geneli ayar değiştirilmez.

## Kapı
`npm test` (Vitest), `npm run build` (tsc + vite), `cargo check` (src-tauri). Geliştirme sırasında yalnız etkilenen testler; tam kapı commit öncesi bir kez.

## İş akışı
- Görev başına tek dal ve tek PR; commit'ler biriktirilir, tek push. **PR hedefi ≤400 satır**, kesin tavan 1000 (test, üretilmiş ve kilit dosya ayrı sayılır).
- Yüksek riskli değişiklikte (ağ çıkışı, otomatik başlatma, WebView2 bayrakları) commit öncesi Codex `review`/`adversarial` zorunludur. Yapan ve denetleyen aynı ajan olmaz.
- CI az koşar: `.github/workflows/check.yml` yalnız `pull_request` ve `workflow_dispatch` ile tetiklenir. Yineleme yerelde yapılır.
- Kanıtsız (komut + çıktı) "bitti" denmez. Ekranda doğrulanmayan davranış `docs/ozel/DURUM.md` (yerel, git dışı)'de "doğrulanmadı" diye işaretlenir.
