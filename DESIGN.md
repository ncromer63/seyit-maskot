# Seyit tasarım kararları

- **Hedef:** Bugün ekranında kullanıcı 3 saniyede sıradaki vakti görür, tek dokunuşla namazı işaretler, tek satırla vazife yazar.
- **Kimlik:** Osmanlı; lacivert üst bölüm, krem gövde, altın vurgu, bordo başlık, turkuaz bilgi. Koyu temada üst bölüm krem, gövde lacivert olur (yerler değişir). Renkler `src/panel/panel.css` başındaki değişkenlerdedir; ekrana sabit renk yazılmaz.
- **İmza öğe:** vakit kemerleri. Dolu kemer kılındı, kesik çizgili kemer vakti girmedi demektir.
- **Motifler:** başlıkta Selçuklu geçme yıldızı, altında zencerek bordür, vakit kemerlerinde taç kapı, bölüm başlığında lale, boş ekranda şemse. Hepsi yerel SVG maskesidir, rengini temadan alır; yazının ve formun arkasına desen konmaz (başlıkta yalnız sağa doğru, hafif). Kart köşelerinde rumî köşebent, sayfa sonunda hatime süsü, telefonda alt çubuğun üstünde zencerek.
- **Hareket:** yalnız kullanıcının dokunuşuna cevap verir: seçili sekmenin kemeri kayar, ekran o yönden gelir, kılınan vaktin kemeri dolar. En çok 0,45 sn, yalnız transform/opacity/clip-path; "hareketi azalt" ayarında kapanır. Sürekli dönen animasyon yok.
- **Yazı:** başlık ve sayılar serif, denetimler sans; en küçük metin 13 px.
- **Dokunma:** telefonda en az 44 px hedef, sekmeler altta. İşaretleme düğmeleri her zaman görünür.
- **Az tıklama:** seyrek işlemler satırdaki "…" altında yazılı düğmedir. Silme sormaz, "Geri al" sunar.
- **Yükleme:** Defter gibi ağır bölümler açılınca yüklenir; panel kapanınca pencere yok edilir (RAM).
