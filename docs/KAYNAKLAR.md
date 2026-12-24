# Kaynaklar ve lisanslar

Uygulamadaki ayet ve hadis metinleri modelden ÜRETİLMEZ; `scripts/fetch-texts.mjs` ile kaynaktan birebir çekilip
`src/data/ayetler.json` ve `src/data/hadisler.json` dosyalarına yazılır (uygulama çevrimdışı çalışır).
Yeniden üretmek için: `node scripts/fetch-texts.mjs [ayet|hadis]`. Ağ çıkışı yalnız `cdn.jsdelivr.net` ve `hadeethenc.com`.

## Ayetler (236 adet)
- Kaynak: [risan/quran-json](https://github.com/risan/quran-json) 3.1.2, jsdelivr üzerinden
  (`https://cdn.jsdelivr.net/npm/quran-json@3.1.2/dist/chapters/tr/{sure}.json`).
- Türkçe çeviri: paketin README'sine göre "Turkish Directorate of Religious Affairs" (Diyanet İşleri Başkanlığı meali),
  tanzil.net/trans/tr.diyanet kaynaklı. Uygulamada kaynak satırı: "Bakara 2:286 — Diyanet İşleri Başkanlığı meali".
- Lisans: paketin `package.json` alanı CC-BY-4.0 (görev kartında CC-BY-SA 4.0 yazıyordu; paket meta verisi esas alındı).
  Atıf: risan/quran-json; Türkçe metin tanzil.net / Diyanet İşleri Başkanlığı.
- Ayet SEÇİMİ (sure:ayet listesi) betikte elle yazılmış bir referans listesidir; metni kaynaktan gelir. 300 karakterden
  uzun olanlar otomatik elenir. Metin kaynakta olduğu gibi saklanır (ayet sonu noktalama/tırnak dahil değiştirilmez).
- kuran.diyanet.gov.tr API'sine dokunulmadı (şifreli yanıt veriyor).

## Hadisler (150 adet)
- Kaynak: [HadeethEnc](https://hadeethenc.com) API v1, dil `tr`
  (`/hadeeths/list/?language=tr&category_id=5` = "Faziletler ve Adaplar", `/hadeeths/one/?language=tr&id=..`).
- Süzgeç: derecesi Sahih/Hasen içeren, metni <= 300 karakter. Alanlar: `text` (hadeeth), `attribution` (kaynak/ravi
  bilgisi), `grade` (derece) kaynaktan olduğu gibi; kaynak satırı "HadeethEnc — <attribution> — <grade>".
- Lisans: HadeethEnc içeriği için sitenin kullanım koşulları geçerlidir (https://hadeethenc.com); uygulama içerikte değişiklik yapmaz.
- Diyanet hadis sitesi için açık veri bulunmadığından kazınmadı.

## Herkese açık kullanım notu (2026-12-24)
- Ayet meali: Tanzil çevirileri yalnız ticari olmayan kullanım içindir (TensorFlow Datasets'teki Tanzil sayfasından; Diyanet'in kendi koşulu doğrulanmadı). Uygulama ücretli dağıtılacaksa Diyanet'ten izin alınmalıdır.
- Hadis: HadeethEnc'in yeniden yayımlama koşulu doğrulanmadı.
