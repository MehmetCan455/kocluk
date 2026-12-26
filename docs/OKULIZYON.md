# Okulizyon’dan Zirve’ye

Bu sürüm, Zirve’deki aktarım desteği yayımlandıktan sonra çalışır. Önce aynı tarayıcı profilinde Zirve hesabına giriş yap ve ilk kurulumu bitir. Özellikle ortak bilgisayarlarda hangi hesabın açık olduğunu kontrol et.

1. ZIP’i kalıcı bir klasöre çıkar veya doğrudan projenin okulizyon klasörünü kullan.
2. Brave’de brave://extensions, Chrome’da chrome://extensions veya Edge’de edge://extensions sayfasını aç.
3. Geliştirici modunu aç. Paketlenmemiş öğe yükle seçeneğiyle manifest.json dosyasının bulunduğu klasörü seç.
4. Okulizyon öğrenci ekranında Sınav Sonuçları sayfasını yenile. Sağ alttaki **Zirve’ye toplu aktar** düğmesinden istediğin denemeleri işaretle. Tek deneme için Göster ile detaya gir ve **Zirve’ye aktar** düğmesini kullan.
5. İşlem bitene kadar Zirve aktarımı sekmesini ön planda tut. Başka sekmeye geçersen aktarım duraklayabilir. Sonucu Zirve’nin Denemeler ve Yanlışlar ekranlarında incele. Eşitleme uyarısı varsa Zirve’de senkron durumunu kontrol et.

## Kapsam

- Tam TYT ve 80 soruluk AYT toplamlarını denetler. Ders yapısı tanınmazsa, tarih kesin olarak eşleşmezse veya toplamlar uyuşmazsa kaydı durdurur. Tekli aktarımda tarih belirsizse listeden seç.
- Aynı ad, tarih ve türdeki kayıt korunur. Sonuçlar eşleşirse eksik fotoğraflar yeniden denenir. Fotoğraf eşleştirmesi ders ve notun başındaki soru numarasını kullanır.
- Her yanlış için erişilebilir Okulizyon video oynatıcısını açar. Desteklenen Orbim sunucusundan video geçici olarak belleğe alınır. Veri tüketimi yüksek olabilir. İlk 4,5 saniyede açık zemin ve baskı ayrıntısı arar. Giriş, yazı veya çözüm bulunan kareler seçilebilir. Görselleri gözden geçir.
- Video yoksa, okunamazsa veya uygun kare bulunmazsa deneme yine kaydedilir. Fotoğraflar o cihazdaki tarayıcı profilinde ilgili hesapta kalır. Denemeler Zirve’nin normal eşitlemesini kullanır.
- Eklenti Okulizyon parolasını veya çerezlerini istemez. Sınav bağlantıları ve video adresleri Zirve’ye gönderilmez. Yalnızca erişim ve kullanım iznin olan içeriklerle kullan.

## Yerel testler

- `node scripts/okulizyon-smoke.mjs` Chromium ve FFmpeg ile yerel örnek sayfaları, seçimi, tarih eşleştirmeyi ve örnek videodan kare almayı sınar.
- `npx vitest run src/features/okulizyon` kayıt ve tekrar kontrolünü çalıştırır.
- `npx playwright test tests/e2e/okulizyon.spec.ts` yerel test hesabında fotoğraf kaydını ve deneme eşitlemesini sınar.
