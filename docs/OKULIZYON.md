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
- Video yoksa, okunamazsa veya uygun kare bulunmazsa deneme yine kaydedilir. Fotoğraf eşitlemesi varsayılan olarak açıktır. Denemeler Zirve’nin normal eşitlemesini kullanır.
- Eklenti Okulizyon parolasını veya çerezlerini istemez. Sınav bağlantıları ve video adresleri Zirve’ye gönderilmez. Yalnızca erişim ve kullanım iznin olan içeriklerle kullan.

## Eklentisiz aktarım

iPhone, iPad veya başka bir cihazda Okulizyon sınav detayını aç. Ders başlığından genel Toplam satırının sonuna kadar seçip kopyala. Zirve’de Denemeler → Okulizyon’dan yapıştır ile tabloyu gir. Sonuçları kontrol et, adı ve tarihi tamamla, sonra kaydet. Yıldız işaretli derslerin tamamı, gösterilmeyen dersler ile toplam boş sayısı birebir eşleştiği için boş kabul edilmiştir.

Her seferinde bir tam deneme aktarılır. Pano otomatik okunmaz. Ham metin gönderilmez. Video bağlantıları kopyalanan tabloda bulunmadığından yanlış fotoğraflarını deneme detayından ayrıca ekleyebilirsin.

## Firefox ve Safari

1.0.2 sürümünde iki ayrı test paketi bulunur. ZIP dosyaları telefona doğrudan kurulmaz.

- Firefox masaüstünde `about:debugging#/runtime/this-firefox` sayfasından geçici eklenti yükleme seçeneğiyle Firefox ZIP’ini seç. Firefox yeniden başladığında geçici kurulum sonlanır.
- Firefox Android için Firefox ZIP’ini [Mozilla geliştirici merkezinde](https://addons.mozilla.org/developers/) imzalat. Mağaza dışında dağıtım için de imzalı XPI gerekir. [Mozilla kurulum yönergesi](https://extensionworkshop.com/documentation/publish/install-self-distributed/)
- Mac’te [Safari geçici test yönergesini](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension) izle. iPhone ve iPad dağıtımı için Apple Developer üyeliğiyle [App Store Connect paketleyicisine](https://developer.apple.com/documentation/safariservices/packaging-and-distributing-safari-web-extensions-with-app-store-connect) Safari ZIP’ini yükle. TestFlight ile gerçek cihazda doğrula.
- İki sitede de aynı tarayıcıda oturum aç. Yalnızca gerekli sitelere erişim ver. Aktarım sekmesini açık tut. Çözüm videolarının erişim izni, iOS bellek sınırları ve arka plan sekmelerinin duraklatılması gerçek cihazlarda ayrıca sınanmalıdır.

## Yerel testler

- `node scripts/package-okulizyon.mjs` ortak kaynaklardan üç ZIP üretir. Firefox ve Safari testleri için bu komutu Playwright testlerinden sonra tekrar çalıştır.
- `npx web-ext lint -s test-results/packages/firefox` Mozilla paketini denetler.
- `node scripts/okulizyon-smoke.mjs firefox` geçici masaüstü Firefox profilinde örnek videoyla tekli ve toplu aktarımı sınar. Playwright Firefox, FFmpeg, selenium-webdriver ve GECKODRIVER değişkeninde geckodriver yolu gerekir.
- `node scripts/okulizyon-smoke.mjs safari` WebKit motorunda dokunmatik paneli taklit edilmiş eklenti mesajlarıyla sınar. Apple’ın eklenti çalışma ortamını içermez.

- `node scripts/okulizyon-smoke.mjs` Chromium ve FFmpeg ile yerel örnek sayfaları, seçimi, tarih eşleştirmeyi ve örnek videodan kare almayı sınar.
- `npx vitest run src/features/okulizyon` kayıt ve tekrar kontrolünü çalıştırır.
- `npx playwright test tests/e2e/okulizyon.spec.ts` yerel test hesabında fotoğraf kaydını ve deneme eşitlemesini sınar.

## Yanlış Defteri fotoğraflarının eşitlenmesi

Dağıtımda önce normal migration komutuyla `api/migrations/009_photo_sync.sql` tablosunu oluştur. API ve uygulamayı birlikte güncelle. Mozilla mağazasında fotoğrafların hiçbir zaman yüklenmediğini söyleyen eski açıklamayı da güncelle.

- Eşitleme aynı hesapla giriş yapılan cihazlarda otomatik başlar. Ayarlar → Veriler → Yanlış Defteri fotoğraflarını eşitle seçeneğiyle cihaz bazında kapatılır. İlk aktarım sırasında uygulamayı açık tut. Ayarı kapatmak mevcut kopyaları silmez.
- Her fotoğraf için JPEG, küçük önizleme ve soru bilgileri tek istekte gönderilir. İstek sınırı 6 MiB, hesap başına kodlanmış içerik sınırı 1 GiB ve silinenler dahil toplam 20.000 kimliktir. Not ve çizelge ekleri kapsam dışıdır.
- Aynı fotoğraf eşzamanlı düzenlenirse sunucunun önce kabul ettiği sürüm korunur. Silme önceliklidir. Yerel verileri sıfırlamak sunucudaki fotoğrafları silmez. Tam arşiv için tüm fotoğraflar indirildikten sonra ZIP yedeği al.
