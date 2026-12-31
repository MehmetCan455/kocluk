# Zirve, Gemini, ChatGPT ve Claude

Zirve modele istek göndermez ve model API anahtarı istemez. Her öğrenci kendi Zirve hesabıyla izin verir.

## Bağlantı

1. Sunucu ve arayüz yayımlandıktan sonra Gemini web → Özelleştir → Bağlayıcılar → + Özel veya [ChatGPT Eklentiler](https://developers.openai.com/plugins/deploy/connect-chatgpt) → + → Özel MCP sunucusu ekle menüsüne gir. Claude için [Özelleştir → Bağlayıcılar](https://claude.ai/customize/connectors) → Ekle → Özel bağlayıcı ekle yolunu kullan. Seçenek hesap ve çalışma alanına göre değişebilir.
2. Ad olarak Zirve Akademi, adres olarak https://zirveacademy.com/mcp gir. ChatGPT için OAuth ve dinamik istemci kaydını kullan. Claude kendini otomatik kaydeder, gelişmiş ayarları boş bırak. Ücretsiz Claude planında tek özel bağlayıcı eklenebilir. Zirve alan adını, uygulamayı ve e-postanı kontrol et.
3. Kutuyu boş bırakırsan son beş denemenin ders sonuçları ve haftalık görevler okunabilir. Tek kutu görev ekleme, kaynakları ve ilerlemeyi okuma, deneme geçmişi, deneme ve sayfa ekleme, görev ve konu tamamlama, görev taşıma, silme ve geri alma ile sınav tarihini okuma izinlerini birlikte açar. Eski bağlantılar kendiliğinden yeni yetki almaz.
4. Yeni sohbette gerekirse @ ile Zirve’yi seç. Bağlantıları Ayarlar → Hesap → Yapay zekâ asistanları üzerinden topluca kaldırabilirsin. Bu işlem sohbet geçmişini silmez.

## Sonuç belgesiyle çalışma

Kimlik alanlarını kapattığın sonuç PDF’ini veya fotoğrafını belge okuyabilen sohbete yükle. “Bu denemeyi kontrol et, onaylayınca Zirve’ye kaydet” yaz. Belgeyi asistan okur. Zirve’ye ad, tarih, alan, varsa branş ve ders bazında doğru, yanlış ve boş sayıları gönderilir. Sadece net veya toplu fen ve sosyal puanı bulunan tam denemelerde ders kırılımını paylaş.

zirve_deneme_kontrol kayıt oluşturmadan doğrular. zirve_deneme_ekle aynı denetimleri tekrarlar ve sonuçları tek işlemde kaydeder. Asistana öğrenciden doğrulama istemesi söylenir. Yazma izni açıkken Zirve’de ayrıca onay ekranı açılmaz. Tam TYT, tek alanlı AYT ve on branş seçeneği desteklenir. Tam deneme için derslerin önceden eşitlenmiş olması gerekir.

zirve_deneme_gecmisi belirtilen güne kadar en son 20 kaydı getirir. zirve_kitaplik aktif kitapları ve kaydedilen en yüksek sayfayı, zirve_konu_durumu tamamlanan ve bekleyen konuları listeler. zirve_sayfa_ekle okunan aralığı kaydeder. zirve_konu_tamamla bir konuyu, zirve_gorev_tamamla programdaki tek bir görevi tamamlandı olarak işaretler. Sayfa zinciri bulunan satırları Zirve’de tamamla. Kitap görevini tamamlamak ilgili sayfaları da kaydeder.

zirve_net_gelisimi aynı türdeki son 10 denemenin net değişimini, zirve_calisma_ozeti en çok 92 günlük aralıkta görev, sayfa ve konu özetini verir. İkisi de düzey 3 ile açılır.

zirve_sinav_takvimi, zirve_gorev_tasi, zirve_gorev_sil ve zirve_gorev_geri_al yalnızca düzey 4 bağlantılarda görünür. Eski bağlantıların yeniden izin vermesi gerekir. Taşıma dolu güne yazmaz ve tamamlanmış görevi taşımaz. Silme kaydedilmiş sayfaları korur. Geri alma, görevden gelen sayfa veya tekrar kaydını kaldırır. Sayfa zinciri bulunan satırlar yalnızca Zirve’de düzenlenir.

## Beceriler ve elle aktarım

1. Zirve → Ayarlar → Hesap → Yapay zekâ asistanları bölümünden istediğin beceriyi indir. [Gemini web](https://gemini.google.com/app) → Beceriler → Oluştur → Yükle ile her SKILL.md dosyasını ayrı yükle. Dosya adının SKILL.md olarak kalmasına dikkat et. Seçenek yoksa dosyanın talimat bölümünü sohbete yapıştır.
2. Deneme analizi için son beş denemeyi özetle, metni incele ve yalnızca paylaşacağın satırları Gemini’ye kopyala. Özet ad, not, tarih, fotoğraf veya hesap kimliği içermez. Sonuç görsellerinde kişisel alanları kırp.
3. “Son denemelerime göre gelecek pazartesiden itibaren beş gün, günde 45 dakika çalışacağım. Zirve program taslağı çıkar.” veya “Bu AYT sayısal sonuçlarını Zirve deneme taslağına çevir.” diye sor.
4. Taslağı kopyalayıp aynı ekrana yapıştır. Tarihleri, dersleri ve açık hesabı kontrol et. Onayla ve kaydet düğmesi mevcut kayıt akışını kullanır. Aynı isim ve tarihte deneme veya aynı ders satırında dolu gün varsa işlemi durdurur. Taslak bağlantısı tarayıcı geçmişinde görünebilir. Başkalarıyla paylaşma.

## Görev kaynakları

Kaynak izniyle zirve_kaynaklar aracına ders adını gönder. Konu tekrarı için topic ve topicId, kitap için book, userBookId, fromPage ve toPage, diğer görevler için free ve task kullanılır. Konu ve kitap anahtarları kullanıcıya özeldir. Yanlışlar ekranındaki konu dağılımı yalnızca cihazda hesaplanır.

Paylaşılan kitaplar eşitlenmez. Katalog güncellendiğinde node scripts/study-books.mjs ile api/src/study-books.json dosyasını da üret. Mevcut can_add alanı 0 okuma, 1 görev ekleme, 2 görev ekleme ve kaynaklar, 3 genişletilmiş çalışma izni, 4 program düzenleme ve sınav tarihi anlamına gelir.

## Sunucu ve doğrulama

[Google özel uygulama koşulları](https://support.google.com/gemini/answer/17209137) ve [beceri kurulumu](https://support.google.com/gemini/answer/17094296) değişebilir. Menü ve bağlantı desteğini her hesapta dene. MCP olmadan JSON aktarımı çalışır.

Önce ayrı test veritabanında api/bin/migrate.php ile 008_mcp.sql dahil geçişleri uygula. Kod bu tabloları hesap silme ve şifre değişiminde de kullanır. Natro için aynı dalın güncel dist derlemesi ve PHP kodu birlikte gerekir. app_url HTTPS kökü olmalı. .cpanel.yml dağıtımda deploy/zirve-mcp.htaccess kurallarını mevcut kök dosyanın başına bir kez ekler. Önce mevcut yönlendirmelerle uyumluluğunu kontrol et. Önceki servis çalışanı etkinse güncelle ve sayfayı yeniden aç.

ChatGPT OAuth ayarlarını otomatik bulamazsa Gelişmiş OAuth ayarlarını aç. Dinamik istemci kaydı (DCR) seç. Alanlar gösteriliyorsa aşağıdaki değerleri kullan. İstemci sırrını veya Zirve parolanı bu forma yazma.

| Alan | Değer |
| --- | --- |
| Sağlayıcı (issuer) | `https://zirveacademy.com` |
| Yetkilendirme | `https://zirveacademy.com/api/mcp/authorize` |
| Token | `https://zirveacademy.com/api/mcp/token` |
| İstemci kaydı | `https://zirveacademy.com/api/mcp/register` |
| Kapsam | `zirve.study` |
| PKCE | `S256` |

GET, HEAD ve POST /mcp kimliksiz çağrıda 401 ve WWW-Authenticate döndürür. /.well-known/oauth-protected-resource/mcp ve /.well-known/oauth-authorization-server JSON olmalı. [Google OAuth](https://developers.google.com/connected-apps/mcp/oauth) için dinamik istemci kaydı ve PKCE S256 kullanılır. Google ve [ChatGPT dönüş adresleri](https://developers.openai.com/apps-sdk/build/auth/) ile [Claude dönüş adresi](https://claude.com/docs/connectors/building/authentication) kayıt sırasında filtrelenir ve birebir eşleşir. Claude için yalnızca claude.ai ve claude.com üzerindeki /api/mcp/auth_callback kabul edilir. Yerel port kullanan Claude Code OAuth dönüşü desteklenmez. Kod 2 dakika, erişim 1 saat, dönen yenileme anahtarı 30 gün geçerlidir. İzin ve kaldırma işlemleri Zirve oturumu ile CSRF doğrulaması gerektirir.

zirve_son_denemeler ve zirve_programim araçları hesap kimliğini yalnızca erişim anahtarından alır. Eşitlenmemiş cihaz verileri görünmez. Ek izin varsa zirve_gorev_ekle aynı işlemde 1–200 görev ekler. zirve_plan da 200 görev kabul eder. Aynı gün ve derse tek görev eklenir. zirve_programim her çağrıda 7 günlük bir aralık okur. Çakışma tüm işlemi iptal eder. Kayıtlar bir sonraki eşitlemede cihazlara gelir. Eski bağlantılar tam deneme taslağını Zirve üzerinden onaylayabilir.

Streamable HTTP, JSON-RPC 2.0, 2025-11-25. Mevcut genel IP kotası geçerlidir. Ayrı POST /api/mcp yolu anonimdir ve sadece şu üç hesapsız aracı sunar. zirve_net doğru eksi yanlış/4 hesabı yapar. zirve_plan ve zirve_deneme kaydedilmemiş taslağı URL parçası olarak döndürür. Tam TYT ve tek alanlı tam AYT desteklenir.

Yerel kontroller için npm run typecheck, npm run test:run -- src/features/gemini ve npm run test:e2e -- tests/e2e/gemini.spec.ts kullanılır. PHP tarafında yalnızca izole test veritabanıyla api/vendor/bin/phpunit -c api/phpunit.xml --filter StudyMcpTest çalıştırılır.
