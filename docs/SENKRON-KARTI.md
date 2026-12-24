# Görev kartı: Telefon erişimi (Supabase senkron + PWA)

Karar (kullanıcı, 2026-12-16): Supabase. Telefonda maskot YOK; yalnız Seyit penceresi (panel) bir PWA olarak.

## Amaç
- Bilgisayar kapalıyken telefondan: vazifeleri görme, ekleme, tikleme; namaz tiki; su; odak süresi görme; kaza/karne/özel günler görme.
- Bilgisayardaki Seyit açılınca değişiklikleri alır, kendi değişikliklerini gönderir.

## Mimari
1. **Veritabanı (Supabase Postgres)** — `supabase/schema.sql` (kullanıcı SQL Editor'da çalıştırır):
   - Tablo `seyit_kv(user_id uuid references auth.users not null default auth.uid(), key text not null, value jsonb not null, updated_at timestamptz not null default now(), primary key(user_id,key))`.
   - RLS açık; politika: `user_id = auth.uid()` için select/insert/update/delete. Başka hiçbir tablo/izin yok.
   - Senkron edilen anahtarlar: tasks, prayerDone, water, focusLog, kaza, kazaAsked, kazaLogged, specialDays, weekScores, settings (yalnız taşınabilir alanlar: userName, honorific, waterGoal, waterMl, focusMin, breakMin, longBreakMin, ramadanMode, province, district).
   - YEREL KALAN: sent, wordHistory, mottoHistory, lastWord, focusSession, pencere konumu, autostart, maskot ayarları.
2. **Birleştirme (çakışma) — saf modül `src/sync/merge.ts` + testler:**
   - tasks: id bazında birleştir; her task'a `updatedAt` (ms) alanı eklenir (yoksa 0); büyük olan kazanır; silme için `deleted: true` mezar taşı (30 gün sonra temizlenir); `done` haritası tarih bazında birleşir (birleşim; tik kaldırma için o tarihe `false`/null + zaman damgası gerekiyorsa `doneAt` haritası).
   - prayerDone, water, focusLog, kazaLogged, kazaAsked: tarih/anahtar bazında birleşim; çakışmada son yazan (kayıt içi `t` damgası).
   - kaza sayaçları: anahtar başına son yazan (damgalı).
   - settings/specialDays/weekScores: anahtar başına son yazan.
3. **İstemci `src/sync/client.ts`** — SDK YOK (RAM): doğrudan `fetch`:
   - Auth: GoTrue e-posta OTP (`POST /auth/v1/otp` {email, create_user:true}, `POST /auth/v1/verify` {type:'email', email, token}); access+refresh token yerel store'da; süresi dolunca `/auth/v1/token?grant_type=refresh_token`.
   - Veri: PostgREST `GET /rest/v1/seyit_kv?select=key,value,updated_at` ve `POST /rest/v1/seyit_kv` (Prefer: resolution=merge-duplicates) — header `apikey` + `Authorization: Bearer <access>`.
   - 10 sn zaman aşımı (AbortController), hata sessiz, yeniden deneme üstel (1, 2, 5, 10 dk).
   - Yanıt şekli doğrulanır; doğrulanmayan değer yazılmaz.
4. **Bilgisayar (Tauri)**:
   - Ayarlar'da "Telefonla eşle" kartı: e-posta → kod → "Bağlandı (e-posta)". "Bağlantıyı kes".
   - Senkron: açılışta, her yerel değişiklikten 5 sn sonra (debounce), ve 5 dk'da bir çekme. Yalnız giriş yapılmışsa.
   - Tauri http eklentisi kapsamına `https://<PROJE>.supabase.co/*` eklenir (proje URL'si build zamanında `.env.local`'dan: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`). CSP `connect-src`'e aynı alan adı.
   - Anahtar yoksa senkron özelliği gizlenir (uygulama aynen çalışır).
5. **Telefon (PWA)**:
   - Yeni giriş `mobile.html` + `src/mobile/main.ts`: panelin render kodunu yeniden kullan; Tauri API'leri yerine bir **depolama adaptörü** (`src/platform/`): `tauri` (store/event/invoke) ve `web` (localStorage + Supabase). Panel kodu doğrudan `@tauri-apps/*` çağırmaz, adaptörü çağırır.
   - Telefonda olmayanlar: maskot olayları, autostart, yedekleme dosyası, global kısayol. Namaz vakitleri: web'de api.aladhan.com'dan doğrudan (aynı modül).
   - `manifest.webmanifest` (ad "Seyit", ikon 192/512 — `docs/maskot/yeni/icon-src.png`'den), `sw.js` (yalnız uygulama kabuğunu önbelleğe al; veri ağdan), çevrimdışıyken yerel kopya + kuyruk.
   - Mobil yerleşim: alt sekme çubuğu (Bugün, Vazifeler, Namaz, Odak, Tercihler), büyük dokunma alanları (≥44 px), aynı Osmanlı teması.
   - Yayın: ayrı PUBLIC depo `ncromer63/seyit-web` yalnız derlenmiş `dist-mobile/` içerir, GitHub Pages. (Anon anahtar tasarım gereği herkese açıktır; güvenlik RLS + giriştedir.) Kaynak kod özel depoda kalır.
6. **Testler**: merge.ts (çakışma senaryoları: iki cihaz aynı task'ı farklı zamanda değiştirir; tik/tik kaldırma; silme mezar taşı), client.ts (sahte fetch ile şekil doğrulama, token yenileme), adaptör sözleşmesi.
7. **RAM**: masaüstüne SDK yok, yalnız küçük fetch modülü; ölçüm <100 MB.

## Kullanıcı adımları (asistan yapmaz)
- supabase.com'da hesap + proje aç, SQL Editor'da `supabase/schema.sql`'i çalıştır, Authentication → Email OTP açık, Site URL = PWA adresi.
- Proje URL ve anon key'i `.env.local` dosyasına kendisi yazar (sohbete yapıştırmaz).
