# Optimizasyon değerlendirmesi (2026-12-16)

Kaynaklar: Gemini (Antigravity, gemini-4-neon-high) ve GPT (Codex `second`, kodu okuyarak). Kazanç rakamları modellerin tahminidir, ölçülmedi. Karar Claude'un; her uygulanan madde RAM ölçümü ve testle doğrulanır.

## Masaüstü (RAM tavanı 100 MB, ölçülen ~78 MB)

| Öneri | Kaynak | Artı | Eksi / risk | Karar |
|---|---|---|---|---|
| WebView2 `SetMemoryUsageTargetLevel(LOW)` | Gemini | ~10–25 MB | Kısa GC takılmaları | Zaten var |
| Panel isteğe bağlı oluşturulsun, kapanınca yok edilsin | Gemini | Panel kapalıyken 15–35 MB | Açılışta ~0,3 sn | Var; kapanışta yok edildiği doğrulanacak |
| Ek tarayıcı bayrakları (`--disable-background-networking`, Translate/SmartScreen kapalı) | Gemini | Arka plan CPU/RAM düşer | Yok denecek kadar az | **Uygula** |
| V8 yığınını 32 MB ile sınırla | Gemini | Birkaç MB | Aşılırsa çökme | Reddedildi (çökme riski) |
| PNG kareleri sprite sheet + CSS `steps()` | Gemini | Animasyon CPU'su | Kareler ~1 sn'de bir değişiyor, kazanç küçük; büyük yeniden yazım | Reddedildi |
| İmleç yoklaması uyarlanabilir (gizliyken / fare dururken seyrek) | Gemini + GPT | Boşta CPU ~0, daha az uyanma | İlk harekette ≤250 ms gecikme | **Uygula** |
| Şeffaf pencereyi maskot boyutuna sıkıştır | Gemini | GPU/DWM belleği | Balon taşarsa pencere büyümeli | Ölç, sonra karar |
| Gizliyken WebView2 `TrySuspend` | Gemini | Boşta CPU 0 | JS zamanlayıcıları durur: namaz/su hatırlatmaları kaçar | Reddedildi |
| Maskotu yerel Win32 penceresinde çiz | Gemini | RAM ~10 MB'a iner | Tam yeniden yazım, HTML/CSS kaybı | Reddedildi (şimdilik) |
| Çok alanlı işlemlerde tek `save()` | GPT | Daha az disk yazımı | Kayıt sırası korunmalı | **Uygula** |
| Panel `reload()` çağrılarını birleştir | GPT | Daha az IPC ve çizim | Bayat veri riski | **Uygula** |
| Panelde yalnız değişen DOM'u güncelle | GPT | Daha az GC, odak korunur | Karmaşıklık | Sonraki tur |
| Maskot hesaplarını olaya göre önbellekle | GPT | Daha az IPC | Gece yarısı kaçmamalı | **Uygula** |
| Alfa maskeleri bit dizisi | GPT | Maske belleği 1/8 | Küçük kazanç | **Uygula** (düşük öncelik) |

## Telefon (PWA) hızı

| Öneri | Kaynak | Karar |
|---|---|---|
| Service worker: uygulama kabuğu cache-first, veri yerelden hemen + arkada tazele | Gemini + GPT | **Uygula** |
| Mobil için ayrı giriş ve derleme; Tauri modülleri ve maskot görselleri pakete girmez | GPT | **Uygula** |
| Supabase adresine `preconnect`, dar `?select=` sorgusu | Gemini | **Uygula** |
| İlk ekranı yerel veriyle çiz, vakitleri sonra tamamla | GPT | **Uygula** |
| `adhan` parçası da önbellekte; sürümlü atomik güncelleme | GPT | **Uygula** |
| Aynı ay için vakit isteğini tek Promise'te birleştir | GPT | **Uygula** |
| Sistem fontu, satır içi SVG, kritik CSS satır içi | Gemini | **Uygula** |
| Navigation preload | Gemini | Uygula (desteklenmeyen tarayıcıda yok sayılır) |
| İkincil sekmeleri `import()` ile böl | Gemini | Paket küçükse gerek yok; ölçülünce karar |
| Senkron: değişen anahtarlar + sunucu zamanlı imleç | GPT | Senkron kartında var, doğrulanacak |

## Arayüz

| Öneri | Kaynak | Karar |
|---|---|---|
| Tik, ikon ve su düğmelerinde dokunma alanı ≥44 px (mobil) | GPT | **Uygula** |
| Odak yalnız açık ekleme/düzenlemede taşınsın (mobilde klavye gereksiz açılmaz) | GPT | **Uygula** |
| Boş başlık / geçersiz saat için alanın yanında hata | GPT | **Uygula** |
| Silmeden sonra kısa "Geri al" | GPT | **Uygula** |
| Mobilde `dvh` ve klavye açıkken kullanılabilir yükseklik | GPT | **Uygula** |
