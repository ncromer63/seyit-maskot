# Görev kartı: Seyit Maskot (masaüstü yardımcı)

Windows 11 için hafif masaüstü maskotu. Kırmızı fesli, pala bıyıklı, sevimli bir Osmanlı askeri (Çanakkale askeri havası) ekranda durur; namaz vakitlerini bildirir, günlük işleri ve yaklaşan görevleri hatırlatır.

## Kullanıcı netleştirmeleri (2026-12-15)
- Görevleri kullanıcı kendisi yazar; her gün farklı olabilir. Ana akış tarihli tek seferlik görevdir: görev ekleme formu hızlı olmalı (başlık yaz + Enter → bugüne eklenir; tarih/saat isteğe bağlı). Tekrar seçeneği ikincil, varsayılan "yok". Karakter kendisi görev önermez.
- "Claude ikonu gibi" = davranış: ekranda yaşayan, dolaşan, sürüklenen yardımcı.
- Karakter yalnız konuşma balonu ve Windows bildirimiyle "konuşur". Ses yok: bildirimler sessiz (toast sesi kapalı), uygulama hiçbir ses çalmaz.
- "En baştan başlamalı" = Windows açılınca kendiliğinden başlar.

### Ek netleştirmeler (2. tur)
- **Geciken görevler:** günü geçmiş, yapılmamış tek seferlik görev bugüne taşınmaz; Bugün sekmesinde ayrı kırmızı "Geciken" bölümünde durur (oradan tamamlanabilir ya da silinebilir).
- **Haftalık puantaj:** hafta Pazartesi–Pazar. Haftanın her görev-günü bir kalemdir: günü içinde tamamlanan 1 puan, geç tamamlanan 0,5, yapılmayan (günü geçmiş) 0. Puan = ortalama × 100 (0–100, kalem yoksa "—"). Bugünün henüz bitmemiş görevleri puanı düşürmez. Bugün sekmesinin üstünde "Bu hafta: 82 puan" + geçen hafta karşılaştırması; geçmiş haftaların puanı store'da saklanır. Maskot puana göre tepki verir (≥80 mutlu, 50–79 normal, <50 üzgün yüz + balonda "Geciken işlerin birikti!"). Saf fonksiyon + Vitest testi.
- **Görev hatırlatma varsayılanı:** saatli görevde 10 dk önce + saatinde (ikisi de varsayılan açık, eklerken değişir).
- **Maskot boyutu:** karakter ~120 px boy (balon hariç); mascot penceresi buna göre küçültülür (~150×190). Ayarlarda boyut: küçük 80 / orta 120 / büyük 180.

### 3. tur (kullanıcı, 2026-12-15 19:15) — ÖNCELİKLİ, eskisiyle çelişirse bu geçerli
- **Görseller:** maskot Gemini PNG'leri, `src/mascot/assets/`: normal, happy, sad (var) + walk1, walk2 (yandan, sağa bakan, iki yürüme karesi), pray (dua), surprised (şaşkın), yawn (esneme), dangle (havada sallanan), read (elinde liste okuyor). Hepsi alt-orta hizalı, aynı ölçek.
- **Kendi kendine hareket:** gezinme varsayılan açık; 20–60 sn'de bir rastgele sağa ya da sola 80–300 px yürür (walk1/walk2 ~180 ms aralıkla dönüşümlü, sola giderken scaleX(-1)), durunca normal'e döner. Boşta arada rastgele esner (yawn 2 sn), uzun boşlukta (5 dk fare yoksa) esneme sıklaşır. Sürüklerken/balon açıkken gezinme durur.
- **Görev çubuğu sınırı:** maskot daima monitörün çalışma alanı (work area, görev çubuğu hariç) içinde kalır; ayağı görev çubuğunun hemen üstüne basar. Yerçekimi: sürükleme bırakılınca pencere aşağıya, çalışma alanının tabanına "düşer" (kısa yumuşak düşüş + küçük sekme), yani havada kalmaz; yatay konum serbest. Asla görev çubuğunun altına inemez ve ekran dışına çıkamaz (sağ/sol kenara kısıtla). Çok monitörde pencerenin bulunduğu monitörün work area'sı.
- **Karagöz gibi sürükleme:** sürüklerken dangle pozu; görsel tepeden (fesin üstü) pivotla sarkaç gibi sallanır: yatay hızla orantılı eğim (±25°), yön değişince sekme, hafif yay gecikmesi (spring), gölge oyunu tiyatrosu gibi kesik/oynak hareket. Bırakınca düşüş + yerine oturma, sonra normal.
- **Tıklama davranışı:** tek tık → balonda sıradaki namaz vakti ve kalan süre ("İkindi 15:12 — 42 dk kaldı"), 6 sn; çift tık → balonda en yakın görev(ler), read pozu ile ("Sıradaki vazife: X — 14:00", yoksa "Bugün vazife yok, maşallah!"), 6 sn. Tek/çift tık ayrımı ~250 ms gecikmeyle. Sürükleme tık sayılmaz.
- **Sağ tık menüsü:** "Vazife ekle", "Bugün", "Ayarlar", ayraç, "Gezinme: açık/kapalı", "Gizle", "Çıkış". Vazife ekle → panel açılır, Görevler sekmesi, başlık kutusu odaklı. Ayarlar → panel Ayarlar sekmesi.
- **Bildirim anları:** namaz vaktinde pray pozu + balon; 30 dk önce surprised pozu + zıplama; görev hatırlatmada read pozu.
- **Osmanlı temalı panel:** Seyit'e uygun arayüz. Kâğıt/parşömen zemin (CSS doku/gradient, dış görsel yok), lacivert-bordo-altın palet, çini/geometrik desenli ince kenar süsü (CSS/inline SVG), başlıklarda serif yazı (sistem fontu: "Georgia"/"Palatino Linotype"), sekme isimleri: "Bugün", "Vazifeler", "Ayarlar". Üstte küçük Seyit yüzü + selam cümlesi ("Hayırlı akşamlar efendim"). Puan "Haftalık Karne: 82/100" mühür/rozet görünümünde. Lucide ikonları kalsın. Okunaklılık ve kontrast korunur.

### 4. tur (kullanıcı, 19:25)
- **Namaz tiki:** Bugün sekmesinde her vaktin yanında "Kılındı" onay kutusu (Güneş hariç, 5 vakit). Tarihe göre saklanır. Karnede ayrı satır: "Namaz: 31/35" (haftalık kılınan/vakti geçmiş 5 vakit). Görev puanından bağımsız gösterilir; ana puan görevlerden. Vakit girdikten sonra tiklenebilir. Maskot tiklenince happy pozu + "Allah kabul etsin!" balonu.
- **Görev tiki:** zaten var; tiklenince happy + "Eline sağlık!" balonu.
- **Ayet / hadis:** günde 3 kez (09:00–21:00 arası, aralarında en az 3 saat, güne göre sabit tohumlu rastgele saat) balon + sessiz bildirim: "Günün ayeti" / "Günün hadisi", read pozu. Panel Bugün sekmesinde "Günün sözü" kartı (son gösterilen). Aynı metin 60 gün tekrar etmez.
  - **Metinler modelden ÜRETİLMEZ, uydurulmaz.** Yalnız kaynaktan birebir alınır, betikle (`scripts/fetch-texts.mjs`) çekilip `src/data/ayetler.json` ve `src/data/hadisler.json` olarak repo'ya yazılır; uygulama çevrimdışı çalışır.
  - Ayet: `risan/quran-json` (CC-BY-SA 4.0, Türkçe Diyanet meali; npm `quran-json` ya da jsdelivr CDN `https://cdn.jsdelivr.net/npm/quran-json@3.1.2/dist/chapters/tr/{n}.json` — sürümü/yolu doğrula). Elle seçilmiş ~120 kısa, bağımsız anlamlı ayet listesi (sure:ayet) betikte; metin kaynaktan. Kaynak satırı: "Bakara 2:286 — Diyanet meali".
  - Hadis: HadeethEnc Türkçe (`https://hadeethenc.com/api/v1/` — `categories/roots/?language=tr`, `hadeeths/list/?language=tr&category_id=..&per_page=..`, `hadeeths/one/?language=tr&id=..`); kısa (≤300 karakter) olanlar, ~150 tane; alanlar: metin, kaynak/derece (attribution, grade). Uç noktaları curl ile doğrula; çalışmazsa Hugging Face `quranlab/hadith` `hadeethenc-tr`.
  - Lisans/kaynak bilgisi `docs/KAYNAKLAR.md`'ye.

## Yığın (sabit)
- Tauri 2 + Vite + düz TypeScript (React yok; küçük kalsın).
- Eklentiler: `tauri-plugin-store` (kalıcı veri), `tauri-plugin-notification`, `tauri-plugin-autostart`, `tauri-plugin-single-instance`, `tauri-plugin-http` (ya da webview `fetch`), tepsi ikonu (`tray-icon` özelliği).
- Namaz hesabı: npm `adhan` (`CalculationMethod.Turkey()`) çevrimdışı yedek; çevrimiçiyse Aladhan API `method=13` (Diyanet) ile aylık takvim çekilip store'da önbelleğe alınır.
- Uygulama adı "Seyit", identifier `com.omer.seyitmaskot`.
- Arayüz dili Türkçe, kod tanımlayıcıları İngilizce.

## Pencereler
1. **mascot** (açılışta görünür): şeffaf, çerçevesiz, `alwaysOnTop`, `skipTaskbar`, gölgesiz, ~180×230, yeniden boyutlanmaz. İlk konum: birincil ekranın sağ altı (görev çubuğunun üstü). Son konum store'a yazılır, açılışta geri yüklenir (ekran dışındaysa sağ alta düzelt).
   - **Sürükleme:** fareyle tutup bırakılan yere gider (`startDragging`). Sürüklerken karakter sallanır/ayakları havada animasyonu.
   - **Tıklama** (sürüklemeden bırakma): `panel` penceresini aç/kapat.
   - **Sağ tık:** küçük menü — Panel, Gezinmeyi aç/kapat, Gizle, Çıkış.
   - **Konuşma balonu:** karakterin üstünde; bildirim anlarında ve fare üstüne gelince "Sonraki vakit: İkindi 15:12 (42 dk)" + en yakın görev. Balon pencere boyutu içinde kalmalı (gerekirse pencere üst kısmı balon için ayrılır; saydam alan tıklamayı kesmemeli mümkünse — Windows'ta `setIgnoreCursorEvents` ile balon gizliyken değil, basitçe pencereyi küçük tut).
   - **Boşta animasyon:** göz kırpma (3–6 sn rastgele), arada bıyık burma, hafif nefes. **Gezinme** (ayardan açılır, varsayılan açık): birkaç dakikada bir ekranın alt kenarında yürüyerek kısa mesafe gider (pencereyi `setPosition` ile adım adım kaydır, yürüme animasyonu, yöne göre ayna).
   - **Bildirim anı:** zıplar, balon açılır, 10 sn kalır.
2. **panel** (gizli başlar, maskota tıklayınca açılır): normal küçük pencere ~380×560, başlık "Seyit", kapatınca gizlenir (uygulama kapanmaz). Sekmeler:
   - **Bugün:** bugünün 6 vakti (İmsak, Güneş, Öğle, İkindi, Akşam, Yatsı), sıradaki vurgulu + geri sayım; bugünün görevleri (onay kutusu ile tamamla); "Yaklaşanlar" (önümüzdeki 7 gün).
   - **Görevler:** görev ekle: başlık (zorunlu), tarih (varsayılan bugün), saat (isteğe bağlı), tekrar: yok / her gün / hafta içi / haftalık (gün seç), hatırlatma: yok / tam saatinde / 10 dk önce / 30 dk önce. Liste: düzenle, sil. Tekrarlı görevlerin tamamlanması güne göre tutulur (bugün tamamlandı ≠ yarın tamamlandı).
   - **Ayarlar:** il (81 il açılır listesi, gömülü koordinatlarla) + isteğe bağlı ilçe metni; namaz bildirimi: 30 dk önce + vakitte (varsayılan, ikisi ayrı aç/kapat); Güneş vakti için bildirim varsayılan kapalı; bilgisayar açılınca başlat (varsayılan açık); gezinme aç/kapat.
   - İlk açılışta il seçilmemişse panel kendiliğinden açılır ve Ayarlar sekmesine gider; maskot balonunda "Selamün aleyküm! Önce şehrini seç." der.

## Davranış
- **Açılışta başlama:** ilk çalıştırmada autostart etkinleştirilir. Tek örnek: ikinci kez açılırsa mevcut maskot öne gelir.
- **Günaydın özeti:** uygulama her gün ilk açıldığında (ya da gün değişince) bildirim + balon: "Hayırlı sabahlar! Bugün N işin var: …" ve sıradaki vakit.
- **Zamanlayıcı:** mascot penceresinde her 20 sn kontrol. Gönderilen bildirimler store'da anahtarla (`prayer:2026-12-15:asr:30`, `task:<id>:<tarih>:<offset>`) işaretlenir; aynı bildirim iki kez gitmez; bilgisayar uykudan dönünce geçmiş (5 dk'dan eski) bildirimler atılmaz.
- **Namaz verisi:** il/ilçe değişince ya da ay değişince Aladhan `GET https://api.aladhan.com/v1/calendar/{yıl}/{ay}?latitude=..&longitude=..&method=13` (ilçe girildiyse `calendarByAddress` ile `address=<ilçe>, <il>, Türkiye`). Hata/çevrimdışı → adhan Turkey yöntemiyle il koordinatından hesapla. Kaynak Ayarlar'da küçük yazıyla gösterilir ("Diyanet (Aladhan)" / "Çevrimdışı hesap").
- **Bildirim metinleri:** "İkindi vaktine 30 dakika kaldı (15:12)", "İkindi vakti girdi. Haydi namaza!", görev: "Hatırlatma: <başlık> (14:00)".
- **Tepsi ikonu:** maskot yüzü; menü: Paneli aç, Maskotu göster/gizle, Çıkış.

## Maskot çizimi (SVG, kodla çizilir; dış görsel kullanılmaz)
- Sevimli çizgi film oranı: büyük kafa, küçük gövde. Kırmızı fes (koyu kırmızı #B3261E tonları, siyah püskül sallanır), kalın siyah pala bıyık (uçları kıvrık, burma animasyonu), kalın kaşlar, iri sevimli gözler, pembe yanaklar, haki/kahverengi asker ceketi (düğmeli, fişeklik kayışı), koyu pantolon, çizme. Gerçek bir kişinin portresi değil; özgün karakter.
- Animasyonlar CSS/SMIL ile: kırpma, nefes, bıyık burma, püskül sallanması, yürüme (bacak), zıplama, sürüklenirken sallanma. Yön değişince `scaleX(-1)`.
- Tepsi ve uygulama ikonu bu karakterin yüzünden üretilir (`tauri icon` ile 1024 PNG'den).

## Kabul ölçütleri
1. `npm run tauri dev` hatasız açılır; maskot sağ altta şeffaf arka planla görünür, sürüklenir, bırakılan yerde kalır, yeniden açılışta orada başlar.
2. Tıklayınca panel açılır; görev eklenir, uygulama kapatılıp açılınca görev durur.
3. Ayarlar'da il seçilince bugünün vakitleri gelir; çevrimdışıyken de vakit gösterir.
4. Saat ayarlı bir görev ve (test için) zamanlayıcı yolu bir bildirim üretir; aynı bildirim tekrar gelmez.
5. `npm run tauri build` başarılı; release exe çalışır; autostart kaydı (HKCU\...\Run) release exe'yi gösterir.
6. Zamanlama/tekrar/bildirim-anahtarı mantığı saf fonksiyonlarda (`src/lib/*.ts`) ve Vitest birim testleriyle (tekrar kuralları, gün değişimi, tekrar bildirim engeli, sıradaki vakit hesabı).
7. Boşta RAM makul (WebView2 dahil ~<150 MB toplam).

## Sınırlar
- Proje klasörü dışına yazma yok (Tauri'nin AppData store'u hariç). Sistem ayarı değiştirme yok; autostart yalnız uygulamanın kendi HKCU Run kaydı.
- Ağ çıkışı yalnız `api.aladhan.com`. Telemetri yok.
- git: `main` dalında yerel commit'ler; push yok (uzak depo yok).
