# Zirve ve Gemini

Öğrenci kendi Gemini hesabını kullanır. Zirve Google API anahtarı almaz, modele istek göndermez. Uygulamanın PHP tarafı hesap verisi okumayan üç araç sağlar. Bu sürümde OAuth, otomatik hesap eşleme, uzaktan kayıt veya silme yoktur.

## Öğrenci kurulumu

1. Zirve → Ayarlar → Hesap → Gemini ile çalış bölümünden istediğin beceriyi indir. [Gemini web](https://gemini.google.com/app) → Beceriler → Oluştur → Yükle ile her SKILL.md dosyasını ayrı yükle. Dosya adının SKILL.md olarak kalmasına dikkat et. Seçenek yoksa dosyanın talimat bölümünü sohbete yapıştır.
2. Deneme analizi için son beş denemeyi özetle, metni incele ve yalnızca paylaşacağın satırları Gemini’ye kopyala. Özet ad, not, tarih, fotoğraf veya hesap kimliği içermez. Sonuç görsellerinde kişisel alanları kırp.
3. “Son denemelerime göre gelecek pazartesiden itibaren beş gün, günde 45 dakika çalışacağım. Zirve program taslağı çıkar.” veya “Bu AYT sayısal sonuçlarını Zirve deneme taslağına çevir.” diye sor.
4. Taslağı kopyalayıp aynı ekrana yapıştır. Tarihleri, dersleri ve açık hesabı kontrol et. Onayla ve kaydet düğmesi mevcut kayıt akışını kullanır. Aynı isim ve tarihte deneme veya aynı ders satırında dolu gün varsa işlemi durdurur. Taslak bağlantısı tarayıcı geçmişinde görünebilir. Başkalarıyla paylaşma.

## MCP seçeneği

[Google özel uygulama koşulları](https://support.google.com/gemini/answer/17209137) ve [beceri kurulumu](https://support.google.com/gemini/answer/17094296) değişebilir. Özel uygulama için ABD, İngilizce, kişisel Google hesabı, açık geçmiş ve 18 yaş koşulları var. Beceriler ayrı bir özelliktir. MCP olmadan JSON aktarımı çalışır.

Bu dalın web derlemesi ve PHP kodu aynı HTTPS alan adına dağıtıldıktan sonra desteklenen hesapta Gemini web → Settings → Connected Apps → Custom apps bölümüne site kökü ve /api/mcp yolunu gir. Canlı dağıtım bu çalışmaya dahil değil. Natro için güncel dist derlemesi gerekir. app_url doğru HTTPS kök adresini göstermeli. Açık bir Zirve oturumu ile bağlantıyı tarayıcıda aç. Oturum açma yönlendirmesinde taslak kaybolursa JSON'u yapıştır.

Streamable HTTP, JSON-RPC 2.0, 2025-11-25. POST /api/mcp mevcut genel IP kotasına tabidir. Oturum çerezi kullanılmaz. Araçlar kimlik, hesap seçimi veya uzak URL kabul etmez. zirve_net doğru eksi yanlış/4 hesabı yapar. zirve_plan ve zirve_deneme kaydedilmemiş taslağı URL parçası olarak döndürür. Ders katalog doğrulaması ve kesin kayıt kullanıcının tarayıcısında gerçekleşir. Tam TYT ve tek alanlı tam AYT desteklenir. Branş denemesi aktarılmaz. Bir taslak en fazla yedi görev içerebilir.

Yerel kontroller için npm run typecheck, npm run test:run -- src/features/gemini ve npm run test:e2e -- tests/e2e/gemini.spec.ts kullanılır. PHP tarafında yalnızca izole test veritabanıyla api/vendor/bin/phpunit -c api/phpunit.xml --filter StudyMcpTest çalıştırılır.
