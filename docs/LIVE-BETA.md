# Canlı Kapalı Beta — 10 Kişilik Yayın Runbook'u

Amaç: staging/subdomain olmadan, `zirveacademy.com` üzerinde davet kodlu
kapalı beta. Veri Natro MariaDB'de (Türkiye) kalır; Supabase/yurt dışı servis
yoktur. Hukukçu onayı bu ölçek için zorunlu değildir; temel aydınlatma/rıza,
silme ve veri indirme akışları uygulamada vardır.

## 0. Ön koşullar

- PHP 8.4 + MariaDB 10.6 (mevcut cPanel).
- `zirveacademy.com` HTTPS/AutoSSL.
- cPanel'de bir MySQL veritabanı ve kullanıcı.
- `no-reply@zirveacademy.com` e-posta hesabı + SMTP bilgileri.
- Bir davet kodu (aşağıda örnek: `ZIRVE-BETA-2026`).

## 1. Veritabanı

cPanel → **MySQL Databases**:

1. Mevcut `u2964068_db385` **boşsa** onu kullanabilirsin. Doluysa yeni bir DB
   oluştur (plan izin veriyorsa).
2. Bir kullanıcı oluştur (ör. `u2964068_kocluk`) ve güçlü bir şifre belirle.
3. Kullanıcıyı DB'ye **All Privileges** ile ekle.
4. Not al: DB adı, kullanıcı adı, şifre. Şifreyi sohbete yazma; doğrudan
   config dosyasına koy.

## 2. E-posta / SMTP

Natro'da e-posta cPanel'in **Email Accounts** bölümünde değil, Natro'nun
**E-posta Sitesi Yönetimi / XMail** panelindedir. Orada `no-reply@zirveacademy.com`
hesabını oluştur. cPanel'de "Connect Devices" olmasa da XMail'in standart
ayarları şunlardır:

- Host: `mail.kurumsaleposta.com`
- Port: `465` (SSL) veya `587` (STARTTLS)
- Kullanıcı: `no-reply@zirveacademy.com` (tam adres)
- Şifre: XMail'de belirlediğin e-posta şifresi

`mail.zirveacademy.com` kullanma; alan adının MX kayıtları
`mx-01.kurumsaleposta.com` / `mx-02.kurumsaleposta.com` ve SMTP sunucusu
`mail.kurumsaleposta.com`.

SPF/DKIM kayıtlarının cPanel'de açık olduğunu kontrol et. Şifre sıfırlama
e-postasını kendi Gmail/Outlook adresine göndererek test et.

## 3. Config dosyası (public_html DIŞINDA)

cPanel → File Manager → `/home/u2964068/` → **kocluk-config.php** oluştur.
İçeriği aşağıdaki gibi düzenle; gerçek şifreleri sadece bu dosyaya yaz:

```php
<?php
declare(strict_types=1);

return [
    'app' => [
        'env' => 'production',
        'base_url' => 'https://zirveacademy.com',
    ],
    'app_url' => 'https://zirveacademy.com',
    'db' => [
        'host' => 'localhost',
        'port' => 3306,
        'database' => 'u2964068_db385',
        'username' => 'u2964068_kocluk',
        'password' => 'BURAYA_DB_SIFRESI',
    ],
    'session' => [
        'cookie_name' => '__Host-kocluk_session',
        'secure' => true,
    ],
    'invite_code' => 'ZIRVE-BETA-2026',
    'mail' => [
        'host' => 'mail.kurumsaleposta.com',
        'port' => 465,
        'username' => 'no-reply@zirveacademy.com',
        'password' => 'BURAYA_MAIL_SIFRESI',
        'encryption' => 'ssl',
        'from_address' => 'no-reply@zirveacademy.com',
        'from_name' => 'Zirve Akademi',
    ],
    'privacy_version' => '2026-12-05',
    // Günlük Web Push; ayrıntı ve VAPID üretimi README'deki
    // "Günlük bildirim (Web Push)" bölümünde.
    'push' => [
        'private_key_file' => '/home/u2964068/kocluk-vapid.pem',
        'subject' => 'https://zirveacademy.com',
    ],
    'backup' => [
        'dir' => '/home/u2964068/kocluk-backups',
        'offsite_dir' => '',
        'keep_days' => 14,
    ],
    'maintenance' => [
        'change_log_days' => 90,
        'rate_limit_hours' => 24,
    ],
    'sync' => [
        'full_max_bytes' => 20 * 1024 * 1024,
    ],
];
```

Dosya izni: **600** (`-rw-------`). `public_html` içine koyma.

## 4. Deploy (kod hazır olduğunda)

1. Repoda `npm run build` ile `dist/` üretilir ve commit edilir.
2. cPanel → **Git Version Control** → mevcut repo → **Update from Remote** →
   **Deploy HEAD Commit**.
3. `.cpanel.yml` `dist/` ve `api/` klasörlerini `public_html` altına kopyalar;
   gerçek config'e dokunmaz.

Deploy sonrası:
- `https://zirveacademy.com/` açılmalı.
- `https://zirveacademy.com/api/health` → `{"ok":true,...}` dönmeli.
- Giriş ekranı gelmeli; kayıt için davet kodu istenmeli.

## 5. Migration

cPanel → **Cron Jobs** ile bir kez:

```
/usr/local/bin/php /home/u2964068/public_html/api/bin/migrate.php >> /home/u2964068/kocluk-migrate.log 2>&1
```

`php` yolu farklıysa cPanel Terminal'de `which php` ile bul. Migration
idempotenttir; tekrar çalışması zarar vermez. Logda hata varsa dur.

## 6. Cron'lar

Günlük yedek (03:00):

```
/usr/local/bin/php /home/u2964068/public_html/api/bin/backup.php >> /home/u2964068/kocluk-backup.log 2>&1
```

Günlük bakım (04:00):

```
/usr/local/bin/php /home/u2964068/public_html/api/bin/maintenance.php >> /home/u2964068/kocluk-maintenance.log 2>&1
```

Yedekler `/home/u2964068/kocluk-backups/` altında, `public_html` dışında.
İlk yedekten sonra haftada bir dosyayı bilgisayarına indir.

## 7. Telefon + bilgisayar testi

1. Telefondan `https://zirveacademy.com` → **Kayıt ol** → davet kodu.
2. Onboarding'i tamamla; sayfayı yenile → onboarding tekrar gelmemeli.
3. Telefonda kitap ekle; bilgisayarda aynı hesapla gir → kitap görünmeli.
4. Bilgisayarda görev tikle; telefonda görünmeli.
5. Telefonda uçak modu → tikle → interneti aç → senkronu doğrula.
6. Çıkış/giriş; veri kalmalı.
7. Telefonda “Ana ekrana ekle” ile PWA açılışını dene.

### Günlük bildirim (varsayılan kapalı)

Bildirimler **varsayılan olarak kapalıdır**. İsteyen öğrenci **Ayarlar →
Bildirimler → Her gün sınav geri sayımı** anahtarını açar ve **Bildirim
saati**ni seçer (varsayılan **20:00**). Saat yalnızca "20:00" gibi gösterilir;
arayüzde "TSİ" etiketi yoktur, zamanlama arka planda Türkiye saatine göre
yapılır.

- **iPhone/iPad:** Önce Safari'de **Paylaş → Ana Ekrana Ekle**; bildirim
  yalnızca kurulu uygulamada ve iOS 16.4+ sürümde çalışır. Safari sekmesinde
  anahtar kapalıdır ve uygulama bunu açıklar.
- **Android/Chrome ve masaüstü:** Kurulu uygulamada veya sekmede çalışır.
- **"Örnek bildirim göster":** Yalnızca o cihazda gösterir; sunucudan test
  push'u gönderilmez.
- **Metin:** Başlık `{sınav adı} için {N} gün kaldı`, gövde "Bugünkü planına
  bir göz at."; sınav günü başlık "Bugün sınav günü. Başarılar!", gövde sınav
  adı. Metin cihazda üretilir.
- **Kapatma:** Anahtar kapatılınca cihaz aboneliği silinir; çıkışta ve hesap
  değişiminde de eski hesabın bildirimi kesilir.

## 8. Geri dönüş

- Deploy öncesi mevcut `public_html` ve DB yedeğini al.
- Sorun olursa cPanel Git'te önceki commit'i deploy et; DB'yi yedekten geri yükle.
- Kullanıcı verisi varsa önce `api/bin/backup.php` ile yedek al.

## 9. KVKK minimal

- Gizlilik/aydınlatma sayfası ve kayıt rıza kutusu açık.
- Davet kodu kapalı; herkes kayıt olamaz.
- Veri indirme ve hesap silme çalışır.
- 18 yaş altı arkadaşlar için veli bilgisi/izni notu ekle (metin).
- Özel nitelikli veri toplama; fotoğraflar cihazda kalsın.
- Beta sonrası, uygulama herkese açılacaksa hukukçuya danış.
