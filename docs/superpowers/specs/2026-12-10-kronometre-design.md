# Tasarım — Yüzen kronometre (butonla açılan küçük widget)

- Tarih: 2026-12-10
- Branch: `feat/kronometre`
- Durum: Kullanıcı onayladı (2026-12-10); açık/kapalı kararı tasarım içinde kapatıldı
- İlgili: `src/app/AppShell.tsx`, `src/components/layout/`

## 1. Amaç ve neden

Arkadaşlar siteye kronometre istiyor. Kullanım: ders çalışırken süreyi
görmek/tutmak; deneme süresini saymak ya da Pomodoro değildir (kapsam dışı).

## 2. Karar: site açılışında açık panel değil, butonla açılan widget

- Siteye girince sayaç **kendiliğinden başlamaz**; planına bakmak için giren
  kişinin süresi yanlışlıkla dolmasın.
- Her zaman açık büyük panel mobilde ekranı kapatır. Bunun yerine sağ altta
  küçük bir düğme (pill) durur: `⏱ 00:00:00`.
- Düğmeye dokununca panel açılır: **Başlat / Duraklat** ve **Sıfırla**.
- Kronometre çalışıyorsa panel kapalıyken bile düğmede canlı süre ve çalışan
  göstergesi görünür; paneli kapatmak sayacı durdurmaz.
- Kullanıcı sayacı çalışır bırakıp çıkarsa, geri döndüğünde düğme kaldığı
  yerden saydığını gösterir (saat farkından hesaplanır). Bu, telefon
  kronometresinin davranışıdır; istenirse sonra değiştirilir.

## 3. Davranış

- Biçim: `HH:MM:SS` (saat 99'u geçebilir, negatif olmaz), `tabular-nums`.
- Başlat: `startedAt = şimdi`; Duraklat: geçen süre `accumulated`'a eklenir,
  `startedAt` temizlenir; Sıfırla: ikisi de 0/temiz, durmuş hâle döner.
- Gösterim ~250 ms'de bir yenilenir ama süre `Date.now()` farkından hesaplanır;
  sekme uyursa bile sapma birikmez. Her saniye ekran okuyucuya duyurulmaz.
- Kalıcılık: `localStorage` anahtarı `zirve-standalone-stopwatch-v1`,
  değer `{ accumulatedMs: number, startedAtMs: number | null }`.
  Bozuk/eksik değer → `00:00:00`, durmuş. Depolama yoksa (gizli sekme vb.)
  sayaç yalnızca oturum boyunca çalışır, hata gösterilmez.

## 4. Yerleşim ve kapsam

- Yalnızca giriş yapmış alanda görünür: `AppShell` içine konur (oturum
  ekranlarında yok). Yeni rota/menü öğesi yok; alt navigasyon 5 öğede kalır.
- Konum: sabit, sağ altta; mobilde alt menünün üstünde, masaüstünde sağ altta.
- Erişilebilirlik: düğmelerde açık `aria-label`, panelde `aria-expanded`;
  dokunma hedefi en az 44px (mevcut desen).

## 5. Kapsam dışı / değişmeyenler

- Veritabanı, Dexie şeması, API, senkron, migration: **değişmez.** Sayaç
  yalnızca bu cihazda yaşar, cihazlar arası eşitlenmez, günlük çalışma
  süresine yazılmaz.
- Pomodoro/geri sayım, tur (lap), ses/bildirim, deneme içi süre: yok.

## 6. Dosyalar

- Yeni: `src/components/layout/StopwatchWidget.tsx`
  (`formatStopwatch(ms)` saf yardımcı + `StopwatchWidget`)
- Yeni test: `src/components/layout/StopwatchWidget.test.tsx`
- Değişir: `src/app/AppShell.tsx` (widget'ı render eder)
- Test: `src/app/AppShell.test.tsx`'ye düğmenin giriş alanında göründüğü
  tek bir kontrol eklenir.

## 7. Doğrulama

Önce başarısız testler (TDD): başlamadan saymaz; başlat→65 sn→`00:01:05`;
duraklat dondurur; devam ettirir; sıfırla 0'a döner; kayıtlı çalışan durum
(30 sn birikmiş + 90 sn önce başlamış) açılışta `00:02:00` gösterir;
bozuk kayıt `00:00:00` açılır.

Sonra: hedefli Vitest → `npm run typecheck` → `npm run test:run` →
`npm run build` (dist bu adımda commit edilmez; yayın adımı ayrıca onaylanır).
