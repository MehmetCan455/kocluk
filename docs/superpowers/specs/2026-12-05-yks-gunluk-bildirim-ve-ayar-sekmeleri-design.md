# Tasarım — Günlük YKS geri sayım bildirimi ve ayar sekmeleri

- Tarih: 2026-12-05
- Durum: Onaylandı (2026-12-05)
- Kapsam: `src/features/settings/`, `src/features/notifications/`, `src/features/account/`,
  `public/push-sw.js`, `vite.config.ts`, `api/` (yeni migration, uçlar, cron)
- İlgili kararlar: Web Push (sunucu + cron), cihaz başına abonelik, bildirim metni cihazda

## 1. Amaç ve neden

Öğrenci uygulamayı ana ekrana kuruyor ama her gün açmayı unutabiliyor. Amaç, uygulama
kapalıyken bile günde bir kez "sınava kaç gün kaldı" bildirimi göstermek. Bildirim
varsayılan olarak **kapalı**; öğrenci Ayarlar → Bildirimler'den açar ve saatini seçer.
Tüm zamanlama arka planda **Türkiye saati (Europe/Istanbul)** ile yapılır; arayüzde
"TSİ" etiketi gösterilmez.

İkinci iş: Ayarlar sayfası 10 ayrı kart halinde çok uzadı. Ayarlar, yalnızca ilgili
bölümü gösteren sekmelere ayrılacak.

## 2. Hedefler

- Ayarlar → Bildirimler'de "Her gün YKS geri sayımı" anahtarı; varsayılan kapalı.
- Açıldığında cihaz başına Web Push aboneliği; uygulama kapalıyken günde bir bildirim.
- Bildirim saati seçimi (varsayılan 20:00). Saat yalnızca "20:00" gibi gösterilir;
  "TSİ" etiketi arayüzde yazılmaz. Zamanlama arka planda Europe/Istanbul'a göre yapılır.
- Bildirim metni: başlık `Zirve`, gövde `{examName} için {N} gün kaldı. Bugünkü planına bir göz at.`; sınav günü başlık `Zirve`, gövde `Bugün sınav günü. Başarılar! {examName}`.
- Ayarlar sayfasını sekmelere ayırmak: Hesap, Güvenlik, Sınav, Bildirimler, Veriler,
  Uygulama. Yalnızca seçili sekmenin içeriği DOM'da ve görünür olacak.
- Mevcut PWA kurulumu, çevrimdışı açılış ve sürüm güncelleme bildirimi bozulmayacak.
- Sunucu tarafında üçüncü taraf servis, Firebase veya ücretli bağımlılık olmayacak.

## 3. Kapsam dışı

- Öğrenciye serbest metinli duyuru gönderme veya koç paneli.
- E-posta/SMS hatırlatması.
- Bildirime tıklama dışında eylem butonları (örn. "Planı aç", "Ertele").
- Birden çok sınav tarihi veya ders bazlı hatırlatmalar.
- Bildirim istatistikleri/analitik.
- VAPID anahtar rotasyonu (anahtar değişirse kullanıcı bildirimi yeniden açar).
- Sunucudan gönderilen test bildirimi; yalnızca cihazda "örnek bildirim" önizlemesi var.

## 4. Kısıtlar

- iPhone/iPad'de Web Push yalnızca **ana ekrana eklenmiş** uygulamada ve iOS 16.4+ ile
  çalışır. Safari sekmesinde `Notification` tanımsızdır. Arayüz bunu açıklar.
- Android Chrome/Edge'de kurulu uygulamada ve sekmede çalışır; Windows masaüstünde çalışır.
- Her push görünür bir bildirim üretmek zorundadır (özellikle iOS). Service worker her
  durumda `showNotification()` çağırmalı; hata yolunda bile.
- İzin isteği kullanıcı tıklamasından doğrudan tetiklenmeli. Bu yüzden VAPID public key
  sayfa açılışında önceden yüklenir; toggle tıklamasında ilk iş izin istemektir.
- Mevcut API PHP 8.4 + MariaDB 10.6; yeni bağımlılık yok. cPanel'de saatlik cron var.
- Yerelde PHP yok; PHP testleri CI'da çalışır. Yerelde Vitest, `tsc -b`, Vite build ve
  Playwright çalıştırılabilir.
- `vite-plugin-pwa` şu an `generateSW` + `registerType: 'prompt'`. Bu korunacak.

## 5. Yaklaşımlar

### A — Sunucu taraflı Web Push + cron (seçilen)

Sunucu, abonelikleri saklar; saatlik cron Türkiye saatine göre o saatte bildirim isteyen
cihazlara **payload'sız** push yollar. Metin cihazda, son senkronlanan sınav tarihinden
hesaplanır. Uygulama kapalıyken de çalışır. Maliyet: 1 tablo, 3 uç, VAPID anahtarı,
saatlik cron. Üçüncü taraf yok.

### B — Uygulama açılınca yerel bildirim

Sunucu yok; yalnızca uygulama açıldığında `showNotification`. "Her gün" davranışını
karşılamaz. Reddedildi.

### C — E-posta hatırlatması

Mevcut SMTP ile günlük e-posta. Ana ekran bildirimi değil; öğrenciler e-postaya seyrek
bakar. Reddedildi.

## 6. Bildirim davranışı

### 6.1 Zamanlama

- Kullanıcı saat seçer: `0..23`, tam saat. Varsayılan **20**.
- Sunucu cron'u her saat başı :05'te çalışır. UTC saatine 3 ekleyip Europe/Istanbul
  saatini ve tarihini hesaplar (Türkiye 2016'dan beri kalıcı UTC+3, DST yok).
- `hour = seçilen saat` ve `last_sent_on < bugün` olan aboneliklere push gider.
- Başarılı gönderimden sonra `last_sent_on = bugün` yazılır; aynı gün ikinci kez
  gönderilmez.
- `exam_date` geçmişse o abonelik atlanır (sınav sonrası bildirim yağmuru olmaz).
- **TTL = bir sonraki TSİ gece yarısına kalan saniye** (en az 1). Böylece D günü
  için gönderilen push, D+1 gününe sarkamaz. Cihaz 20:00'de çevrimdışıysa 23:59'a
  kadar gelirse o günün bildirimi gelir; gece yarısından sonra gelirse push servisi
  mesajı düşürür. Ertesi günün bildirimi kendi saatinde gelir.
- `Topic: yks-daily` ile aynı konudaki bekleyen mesajlar birleştirilir; cihaz uzun
  süre çevrimdışıysa eski mesajlar birikmez, en güncel olan kalır.
- Push servisi kabul ettiği bir mesajı yeniden bağlanmada tekrar teslim etmez; aynı
  gün içinde interneti açıp kapatmak yeni/ikinci bir bildirim üretmez.
- Cron saatliktir; 20:05'te sunucu kapalıysa o gün için telafi yoktur. Bu bilinçli
  basitliktir.

### 6.2 Metin

Service worker, `zirve-notify` IndexedDB'sindeki `{ examName, examDate, userId }`
kaydını okur. Bugünü Europe/Istanbul'da `en-CA` formatında alır ve gün farkını
`Date.UTC(y, m-1, d)` üzerinden hesaplar (DST'den etkilenmez).

- `N > 0`: başlık `Zirve`, gövde `{examName} için {N} gün kaldı. Bugünkü planına bir göz at.`
- `N = 0`: başlık `Zirve`, gövde `Bugün sınav günü. Başarılar! {examName}`
- `N < 0`: başlık `YKS geri sayımı`, gövde `Sınav tarihi geçmiş görünüyor;
  Ayarlar'dan güncelle.`
- Kayıt yok/geçersiz: başlık `YKS geri sayımı`, gövde `Sınav tarihini Ayarlar'dan güncelle.`
- Her durumda `showNotification()` çağrılır; `tag: 'yks-daily'` ile aynı bildirim
  değiştirilir, birikmez.
- Tıklama: açık bir pencere varsa ona odaklanır, yoksa uygulama kapsamında yeni pencere
  açar (`clients.openWindow(self.registration.scope)`).
- İkon: `pwa-192x192.png` (kapsama göre çözülür).

### 6.3 Cihazda tutulan yapılandırma

`notifyDailyEnabled` ve `notifyDailyHour` **cihaz ayarıdır**; `ACCOUNT_SETTINGS`
listesine girmez, sunucuya senkronlanmaz. Böylece bir cihazda açmak diğerini etkilemez.
Abonelik zaten cihaz başınadır.

Ayrıca `zirve-notify` adlı küçük IndexedDB veritabanı (store: `config`, key: `exam`)
şu kaydı tutar:

```ts
{ userId: string; examName: string; examDate: string; updatedAt: string }
```

Bu kayıt SettingsProvider yüklendiğinde ve sınav adı/tarihi değiştiğinde yazılır.
Service worker aynı veritabanını okur; böylece push payload'ı şifrelemeye gerek kalmaz
ve push servisi sınav bilgisini görmez.

## 7. İstemci tasarımı

### 7.1 Ayarlar sekmeleri

Mevcut `src/components/ui/Tabs.tsx` kullanılır (rol, klavye okları, Home/End hazır).

Sıra ve içerik:

| Sekme | İçerik |
|---|---|
| Hesap | Profil (yerel ad), Hesap (görünen ad + e-posta), Oturum (çıkış) |
| Güvenlik | Şifre değiştir, Veriler ve gizlilik (veri indirme, KVKK linki, hesap silme) |
| Sınav | Sınav adı, sınav tarihi, AYT alanı, ders görünürlüğü, denemelerde geometri |
| Bildirimler | Günlük geri sayım anahtarı, saat seçimi, örnek bildirim |
| Veriler | Yedekleme, depolama, sorun giderme/yerel veri temizleme, senkron durumu, eski veriler |
| Uygulama | Vurgu rengi, uygulamayı kur rehberi |

- Varsayılan sekme: **Hesap**.
- Sekme durumu `useState` ile tutulur; URL'ye yazılmaz.
- Yalnızca aktif sekmenin `tabpanel` içeriği render edilir.
- `SettingsPage` başlığı ve açıklaması kalır; sekmeler başlığın altında.
- `AccountPanel` tek parça kalmayacak; şu parçalara ayrılacak:
  - `AccountIdentityCard` — görünen ad + e-posta
  - `AccountSessionCard` — çıkış
  - `AccountSecurityPanel` — şifre + gizlilik/veri + hesap silme
  - `LegacyTransferSection` ve `SyncStatus` Veriler sekmesine taşınır
- Mevcut testler ilgili sekmeyi açacak şekilde güncellenir; test yardımcısı
  `openSettingsTab(name)` eklenir.

### 7.2 Bildirim ayarı bileşeni

Yeni dosyalar:

- `src/features/notifications/message.ts` — gün farkı ve bildirim metni (saf fonksiyonlar)
- `src/features/notifications/push.ts` — izin, abone ol/çık, VAPID anahtarı, API çağrıları
- `src/features/notifications/notifyConfig.ts` — `zirve-notify` IndexedDB yazma/okuma
- `src/features/notifications/NotificationSettings.tsx` — Ayarlar kartı
- `src/features/notifications/NotificationSync.tsx` — uygulama açılışında aboneliği tazeleme
- `src/features/settings/SettingsTabs.tsx` — sekme tanımları (veya SettingsPage içinde)

`NotificationSettings` durumları:

1. **Desteklenmiyor**: `Notification` yok veya `PushManager` yok → anahtar kapalı,
   açıklama: "Bu tarayıcı bildirimi desteklemiyor."
2. **iPhone'da kurulmamış**: iOS + standalone değil → anahtar kapalı, açıklama:
   "iPhone'da bildirim için önce Paylaş → Ana Ekrana Ekle."
3. **Sunucu yapılandırılmamış**: `GET /api/notifications/config` `enabled: false` →
   anahtar kapalı, açıklama: "Sunucuda bildirim yapılandırılmadı."
4. **İzin reddedilmiş**: `Notification.permission === 'denied'` → anahtar kapalı,
   açıklama: "Bildirim izni tarayıcı ayarlarından kapatılmış."
5. **Kapalı / açık**: normal durum.
6. **Durum okunamadı**: `GET /api/notifications/config` ağ/5xx hatası verdi. Yerel
   anahtar durumu korunur; "Bildirim durumu kontrol edilemedi." + "Tekrar dene"
   gösterilir. Anahtar açıksa kapatmaya izin verilir (yerel `unsubscribe`); kapalıysa
   açma, config gelene kadar devre dışıdır. Bu durum "sunucuda yapılandırılmadı" ile
   karıştırılmaz. Config, `online` olayında ve "Tekrar dene" ile yeniden okunur.

Akış:

- Sayfa açılışında config ve mevcut abonelik önceden okunur (izin istemek için değil).
- Açma tıklaması:
  1. `Notification.requestPermission()` doğrudan tıklama işleyicisinde çağrılır.
  2. `granted` değilse anahtar kapalı kalır, uygun mesaj gösterilir.
  3. `navigator.serviceWorker.ready` beklenir (10 sn zaman aşımı).
  4. `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })`.
  5. `POST /api/notifications/subscribe` `{ endpoint, hour, examDate }`.
  6. Ancak 5 başarılıysa `notifyDailyEnabled: true` yazılır.
- Saat değişimi: `PATCH` yok; aynı `subscribe` ucu upsert eder. Yerel ayar hemen
  yazılır; istek başarısızsa "Saat kaydedilemedi; bağlantı gelince yeniden denenecek"
  uyarısı gösterilir ve `NotificationSync` bir sonraki açılışta tekrar dener.
- Kapatma: `subscription.unsubscribe()` + `POST /api/notifications/unsubscribe`;
  sunucu isteği başarısız olsa bile yerel anahtar kapatılır. Ölü uç 410 döndüğünde
  cron satırı siler.
- "Örnek bildirim göster" düğmesi: `registration.showNotification()` ile aynı metni
  gösterir; açıklamada "Yalnızca bu cihazda gösterilir, sunucudan gelmez." yazar.
- İzin `granted` ama abonelik yoksa (ör. tarayıcı verisi temizlendi) açılışta yeniden
  abone olunur ve sunucuya upsert edilir.

`NotificationSync` (`AuthProvider` içinde, `AuthGate`'in dışında; hem oturum açık
hem kapalı ekranlarda mount kalır):

- `notifyDailyEnabled` ve izin `granted` ise mevcut aboneliği alır; yoksa oluşturur.
- `examDate`, `examName`, `hour` ve `endpoint` ile `subscribe` ucunu upsert eder.
- `zirve-notify` kaydını günceller.
- İzin artık `granted` değilse `notifyDailyEnabled: false` yapar ve aboneliği temizler.
- Çıkışta, oturum düşünce veya hesap silinince (`signOutLocally`) yerel aboneliği
  kaldırır (`subscription.unsubscribe()`) ve `zirve-notify` kaydını siler. Sunucu
  satırı sonraki push denemesinde 410 alıp silinir. Böylece aynı cihazda başka hesaba
  geçince eski hesabın bildirimi gitmez. `AuthGate` dışında mount edildiği için hesap
  silme ekranındaki `signOutLocally()` yolunu da yakalar.
- `zirve-notify` kaydındaki `userId` oturumdaki kullanıcıdan farklıysa abonelik
  temizlenir (hesap değişimi güvenliği); yeni kullanıcının ayarı açıksa ve izin varsa
  yeniden abone olunur.
- `examDate`, `examName` veya `hour` değiştiğinde `zirve-notify` hemen güncellenir;
  sunucu upsert'i 2 sn debounce ile yapılır. İstek başarısızsa yerel değer korunur ve
  bir sonraki açılışta/`online` olayında tekrar denenir.
- Yerel veri temizleme sayfayı yeniler; DB'de `notifyDailyEnabled` varsayılana döner.
  `NotificationSync` açılışta abonelik varsa kaldırır ve `zirve-notify` kaydını siler.
- Yedek geri yükleme sonrası bildirim anahtarı **kapalıya zorlanır** ve varsa abonelik
  temizlenir; başka cihazdan gelen bir yedek sessizce bildirim açamaz. Bu, geri
  yükleme yolunda `notifyDailyEnabled: false` yazılarak yapılır; `notifyDailyHour`
  korunabilir.

### 7.3 Service worker

`vite.config.ts` içinde `workbox.importScripts: ['push-sw.js']` eklenir. `public/push-sw.js`
klasik service worker betiğidir; `generateSW` çıktısının başına import edilir. Böylece
mevcut ön bellekleme, çevrimdışı açılış ve güncelleme istemi aynen korunur.
`push-sw.js` şunları yapar:

- `push` → `event.waitUntil(...)`; IndexedDB'den kayıt okur, metni üretir,
  `showNotification()` çağırır. `event.data` yoktur; okunmaz.
- `notificationclick` → `clients.matchAll` + `focus()` veya `openWindow()`.
- Hata durumunda bile genel bir bildirim gösterir (iOS sessiz push cezası yok).
- `public/push-sw.js` içindeki gün hesabı `src/features/notifications/message.ts` ile
  aynı kuralları kullanır; bu bilinçli bir kopyadır çünkü SW paketlenmez. İki tarafta
  da aynı örnekler test edilir.

### 7.4 Yeni ayarlar

`AppSettings`:

```ts
notifyDailyEnabled: boolean; // varsayılan false
notifyDailyHour: number;     // varsayılan 20
```

`DEFAULT_SETTINGS` ve `getSettings()` mevcut birleştirme sayesinde eski kayıtlarda bu
alanlar varsayılanla gelir. Dexie şema sürümü artmaz. `ACCOUNT_SETTINGS` listesine
eklenmez; senkron gönderiminde yer almaz.

Yedekleme şeması (`src/db/backup.ts` → `SETTING_VALUE_SCHEMAS`) `keyof AppSettings`
ile eşleştiği için iki yeni anahtar oraya da eklenir:
`notifyDailyEnabled: z.boolean()`, `notifyDailyHour: z.number().int().min(0).max(23)`.
Aksi halde yeni ayarları içeren bir yedek "Bilinmeyen ayar anahtarı" diye reddedilir.

## 8. Sunucu tasarımı

### 8.1 Veri modeli — `007_push_subscriptions.sql`

```sql
CREATE TABLE IF NOT EXISTS `push_subscriptions` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` CHAR(36) NOT NULL,
    `endpoint` VARCHAR(1024) NOT NULL,
    `endpoint_hash` CHAR(64) NOT NULL,
    `hour` TINYINT UNSIGNED NOT NULL DEFAULT 20,
    `exam_date` DATE NULL,
    `last_sent_on` DATE NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_push_endpoint` (`endpoint_hash`),
    KEY `idx_push_due` (`hour`, `last_sent_on`),
    KEY `idx_push_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

- `endpoint_hash = sha256(endpoint)`; `VARCHAR(1024)` üzerinde doğrudan unique index
  yerine hash kullanılır.
- `p256dh` ve `auth` **saklanmaz**: payload'sız push için gerekmez; KVKK veri
  minimizasyonu.
- `exam_date` yalnızca sınav geçtikten sonra gönderimi durdurmak için kullanılır.
- Kullanıcı silinince `push_subscriptions` satırları da silinir (aşağıda).

### 8.2 Uçlar

`GET /api/notifications/config` (oturum gerekir, CSRF yok)

```json
{ "enabled": true, "publicKey": "B...", "timezone": "Europe/Istanbul" }
```

- Public key, yapılandırmadaki private key'den türetilir; ayrı public key saklanmaz.
- Private key dosyası yok/okunamıyorsa `{ "enabled": false, "publicKey": null, ... }`.

`POST /api/notifications/subscribe` (oturum + CSRF)

Gövde: `{ "endpoint": "https://...", "hour": 20, "examDate": "2027-06-19" }`

- `endpoint`: https, port yok/443, kullanıcı bilgisi yok, host allowlist'te.
- Allowlist (suffix): `fcm.googleapis.com`, `push.services.mozilla.com`,
  `updates.push.services.mozilla.com`, `web.push.apple.com`,
  `push.samsungosp.com`, `notify.windows.com`, `wns2-*.notify.windows.com`.
  Bilinmeyen host → `validation_failed` (SSRF koruması).
- `hour`: 0–23 tam sayı. `examDate`: `YYYY-MM-DD`, geçerli tarih.
- Upsert: `endpoint_hash` çakışırsa `user_id`, `hour`, `exam_date` güncellenir;
  `last_sent_on` korunur.
- Yanıt: `{ "ok": true }`.

`POST /api/notifications/unsubscribe` (oturum + CSRF)

Gövde: `{ "endpoint": "https://..." }` → `{ "ok": true }`. Satır yoksa da 200.

Rate limit: genel saatlik limit yeterli; ek bucket yok.

### 8.3 Sınıflar

- `api/src/Push/PushEndpoint.php` — URL doğrulama + allowlist + hash.
- `api/src/Push/Vapid.php` — private key dosyası, public key türetme, ES256 JWT,
  DER → raw (r||s) imza dönüşümü, `Authorization: vapid t=..., k=...`.
- `api/src/Push/PushSender.php` — arayüz: `send(string $endpoint): PushSendResult`.
- `api/src/Push/CurlPushSender.php` — cURL POST; `TTL` = TSİ gece yarısına kalan
  saniye (en az 1), `Topic: yks-daily`, `Urgency: normal`, gövde yok,
  `Content-Encoding` yok. 201/202 başarı; 404/410/403 kalıcı ölü; 429/5xx geçici.
- `api/src/Push/PushSubscriptionService.php` — subscribe/unsubscribe, due listesi,
  `markSent`, `delete`, `deleteForUser`.
- `api/src/Push/PushScheduler.php` — saf seçim mantığı: verilen `DateTimeImmutable`
  ve saat için gönderilecek satırlar; `PushSender` ile gönderir; sonuçları sayaç
  olarak döner. Testlerde fake sender ve sabit saat kullanılır.

### 8.4 Cron

`api/bin/notifications.php`:

```
Kullanım: php api/bin/notifications.php [--dry-run] [--hour=N]
```

- `PHP_SAPI !== 'cli'` → 404.
- `ConfigFile::path()` + `ConfigGuard::assertSafe()` + `Database::connect()`;
  `migrate.php` ile aynı desen.
- Europe/Istanbul saatini ve tarihini hesaplar; `--hour` test/elle çalıştırma içindir.
- `PushScheduler` ile due abonelikleri gönderir.
- Log: yalnızca toplam sayaçlar (`sent`, `gone`, `failed`, `skipped`); endpoint veya
  kullanıcı bilgisi yazılmaz.
- Çıkış kodları: 0 başarı, 1 çalışma hatası, 2 kullanım hatası.

cPanel cron (saatlik, :05):

```
5 * * * * KOCLUK_CONFIG=/home/u2964068/kocluk-config.php \
  /usr/local/bin/php /home/u2964068/public_html/api/bin/notifications.php \
  >> /home/u2964068/kocluk-backups/notifications.log 2>&1
```

### 8.5 Yapılandırma

`api/config.example.php` içine:

```php
'push' => [
    // VAPID private key PEM; public_html dışında, 0600.
    'private_key_file' => getenv('VAPID_PRIVATE_KEY_FILE')
        ?: '/home/u2964068/kocluk-vapid.pem',
    // `mailto:` yerine site adresi: push servisine e-posta adresi gitmez.
    'subject' => getenv('VAPID_SUBJECT') ?: 'https://zirveacademy.com',
],
```

Anahtar üretimi (sunucuda, bir kez):

```bash
openssl ecparam -genkey -name prime256v1 -noout -out /home/u2964068/kocluk-vapid.pem
chmod 600 /home/u2964068/kocluk-vapid.pem
```

Public key çalışma anında private key'den türetilir; ayrıca kopyalanmaz.

### 8.6 Hesap silme ve dışa aktarma

- `AccountService::delete()` içinde `push_subscriptions` satırları kullanıcı için
  silinir (mevcut tablo silme bloğuna eklenir).
- `AccountService::export()` çıktısına `pushSubscriptions` bölümü eklenir:
  `endpoint`, `hour`, `examDate`, `lastSentOn`, `createdAt`. `formatVersion` 3 olur.
  `endpoint` bir yetki URL'sidir; yalnızca hesap sahibine indirilir.
- `AccountTest` beklentileri buna göre güncellenir.

## 9. Güvenlik ve gizlilik

- Push payload'ı yok; push servisi (Google/Apple/Mozilla) yalnızca "bir şey oldu"
  sinyalini görür. Sınav adı/tarihi cihazda kalır.
- Abonelik ucu SSRF'e karşı allowlist ile doğrulanır; yalnızca https ve bilinen push
  servisleri.
- VAPID private key `public_html` dışında, 0600; repoda yok.
- `subscribe`/`unsubscribe` oturum + CSRF ister; `config` oturum ister.
- Cron logunda kişisel veri yok.
- Çıkışta ve hesap değişiminde abonelik temizlenir; aynı cihazda eski hesabın
  bildirimi gitmez.
- `last_sent_on` ile günlük tekrar engellenir.

### 9.1 KVKK aydınlatma metni

Mevcut `PrivacyPage.tsx` "üçüncü taraf alıcı yok" ve "yurt dışına aktarım yok" diyor.
Web Push, abonelik ucunu (cihaz tarayıcısının ürettiği yetki URL'si) Google/Apple/
Mozilla push servislerine iletir; bu servisler yurt dışındadır. Bildirim içeriği
gönderilmez, yalnızca boş bir push isteği gider. Buna rağmen:

- "Alıcılar ve yurt dışı aktarım" bölümüne push servisleri eklenmeli.
- "Hakların" bölümündeki "Ayarlar → Hesap" yönlendirmesi yeni sekmelerle
  "Ayarlar → Güvenlik" olmalı.
- `api/config.example.php` içindeki `privacy_version` yeni tarihe çekilmeli
  (öneri: `2026-12-05`) ve `AuthTest` beklentileri güncellenmeli.

Bu metin hukuki bir beyandır; kullanıcı 2026-12-05'te güncellenmesini onayladı.
`PrivacyPage.tsx` metni ve `api/config.example.php` içindeki varsayılan sürüm
güncellenecek; `AuthTest`/`AccountTest` beklentileri yeni sürüme çekilecek. Ayrıca
VAPID `sub` alanı `mailto:` yerine `https://zirveacademy.com` olacak; böylece push
servisine e-posta adresi de gitmez.

## 10. Hata durumları

| Durum | Davranış |
|---|---|
| Sunucuda VAPID yok | UI'da anahtar kapalı + "Sunucuda bildirim yapılandırılmadı." |
| İzin reddedildi | Anahtar kapalı + tarayıcı ayarları açıklaması; tekrar istem yok |
| iPhone'da kurulmamış | Anahtar kapalı + ana ekrana ekleme yönlendirmesi |
| Abone olma isteği başarısız | Anahtar kapalı kalır; hata mesajı; yerel ayar yazılmaz |
| Saat güncellemesi başarısız | Yerel saat yazılır; uyarı gösterilir; sonraki açılışta tekrar denenir |
| Abonelik sunucuda yok | Açılışta `subscribe` upsert ile yeniden oluşturulur |
| Push 404/410/403 | Cron satırı siler; kullanıcıya bildirim gitmez |
| Push 429/5xx | `last_sent_on` yazılmaz; ertesi gün tekrar denenir |
| Sınav tarihi geçmiş | Cron o aboneliği atlar; SW yine de güvenli metin gösterir |
| Sınav tarihi yok/bozuk | SW genel "YKS geri sayımı" bildirimi gösterir |
| Cihaz gece yarısından sonra çevrimiçi oldu | Bekleyen push TTL nedeniyle düşer; dünün bildirimi gelmez; bugünün bildirimi kendi saatinde gelir |
| Aynı gün internet açılıp kapandı | Push servisi aynı mesajı yeniden teslim etmez; sunucu `last_sent_on` ile günde bir kez gönderir |

## 11. Test planı

### Vitest

- `message.test.ts`: gün farkı (bugün, yarın, geçmiş, geçersiz tarih), TSİ sınırı
  (UTC 20:59 → TSİ ertesi gün), metin üretimi.
- `push.test.ts`: base64url → Uint8Array, izin akışı, subscribe/unsubscribe çağrıları,
  API hatalarında yerel ayarın yazılmaması, saat güncellemesi.
- `NotificationSettings.test.tsx`: varsayılan kapalı; desteklenmeyen tarayıcı;
  iOS kurulmamış; izin reddi; başarılı açma; örnek bildirim; sunucu kapalı; config
  okunamadığında yerel durumun korunması ve kapatmanın çalışması.
- `notificationLifecycle.test.tsx`: çıkış, `signOutLocally` (hesap silme), yerel veri
  temizleme sonrası yeniden açılış, yedek geri yükleme ve `userId` değişiminde
  aboneliğin ve `zirve-notify` kaydının temizlenmesi; sınav tarihi değişince sunucu
  upsert'inin debounce ile yapılması.
- `settingsTabs.test.tsx`: altı sekme, klavye gezinmesi, yalnızca aktif panelin
  görünmesi, varsayılan Hesap.
- Mevcut `settings.test.tsx` ve `account.test.tsx`: ilgili sekmeyi açacak şekilde
  güncellenir. `account.test.tsx` içindeki eski veri/senkron testleri Veriler
  sekmesine taşınır.
- `push-sw.test.ts` (VM/Node): `public/push-sw.js` içindeki saf fonksiyonlar
  `self` stub'ı ile yüklenip gün/metin örnekleri doğrulanır. Mümkün değilse bu
  dosya için yalnızca manuel kontrol + kod incelemesi; o zaman `message.ts`
  testleri referans kabul edilir.

### PHPUnit (CI)

- `PushEndpointTest`: allowlist, https, port, kullanıcı bilgisi, hash.
- `VapidTest`: ES256 imza doğrulama (openssl ile), DER → raw, `aud`/`sub`/`exp`.
- `PushSubscriptionTest`: subscribe upsert, saat/examDate güncelleme, kullanıcı
  izolasyonu, unsubscribe idempotency, CSRF/oturum zorunluluğu.
- `PushSchedulerTest`: saat seçimi, `last_sent_on` dedupe, geçmiş examDate atlama,
  gone/failed sayaçları, `--dry-run`.
- `PushTtlTest`: TSİ gece yarısına kalan TTL (23:59 → 60 sn alt sınırı, 00:05 → ~24
  saat), TTL'in D+1'e sarkmaması; yaz saati olmadığı için sabit UTC+3.
- `AccountTest`: push satırlarının export edilmesi ve hesap silinince silinmesi.
- Migration testi: 007 uygulanır, tekrar çalıştırılabilir.

### Playwright

- Ayarlar sekmeleri: her sekme açılır, yalnızca ilgili başlık görünür.
- Bildirim anahtarı varsayılan kapalı; tarayıcı izni verilmişken açma denemesi
  (push servisi olmadığı için hata yolu) kullanıcıya görünür mesaj verir.
- Mevcut `pwa.spec.ts` aynen geçer: manifest, çevrimdışı açılış, güncelleme.
- Manuel: gerçek Android cihaz + kurulu iPhone'da (iOS 16.4+) bildirim alma,
  saat değiştirme, kapatma, çıkışta kesilme.

## 12. Uygulama sırası

1. Migration 007 + `PushEndpoint`/`Vapid`/`PushSubscriptionService`/`PushScheduler`
   ve PHPUnit testleri.
2. `App.php` uçları + `config.example.php` + `api/bin/notifications.php`.
3. İstemci: ayar alanları, `message.ts`, `push.ts`, `notifyConfig.ts`.
4. `NotificationSettings` + `NotificationSync` + SettingsProvider entegrasyonu.
5. Ayarlar sekmeleri ve `AccountPanel` bölünmesi; test güncellemeleri.
6. `public/push-sw.js` + `vite.config.ts` importScripts.
7. Build, Vitest, typecheck, Playwright; `dist/` commit.
8. Dokümantasyon: `README.md` (VAPID + cron), `PROGRESS.md` oturum kaydı,
   `docs/LIVE-BETA.md` kullanıcıya duyuru notu.

## 13. Dağıtım sırası

1. Sunucuda VAPID private key dosyasını oluştur (`0600`), config'e `push` bloğunu ekle.
2. Migration 007'yi çalıştır (`php api/bin/migrate.php`).
3. Yeni API'yi ve `api/bin/notifications.php` dosyasını deploy et.
4. Saatlik cron'u ekle; `--dry-run` ile bir kez elle çalıştır.
5. İstemci build'ini (`dist/`) deploy et.
6. `GET /api/notifications/config` yanıtını ve bir test cihazında abonelik akışını
   doğrula.
7. Geri alma: cron'u kaldır; istemciyi geri al; migration geri alınmaz (tablo
   kullanılmadan kalabilir).

## 14. Builder'a bırakılanlar

- Sekme bileşeninin mobilde yatay kaydırma davranışı ve odak halkası mevcut `Tabs`
  ile yeterli; ek görsel ayar gerekmez.
- `push-sw.js` içindeki IndexedDB yardımcı fonksiyonlarının tam biçimi.
- cURL zaman aşımı ve yeniden deneme ayrıntıları (öneri: bağlanma 5 sn, toplam 10 sn,
  tek deneme).
- Test dosyalarının yerleşimi mevcut klasör düzenine uyar.
- Hata metinlerinin son hali; mevcut Türkçe üslup korunur.

## 15. Kararlar ve onay

Kullanıcı tarafından onaylananlar:

- Web Push (A) yaklaşımı ve altı sekmeli ayar düzeni.
- Bildirim saati kullanıcı tarafından seçilebilir, varsayılan **20:00**. Yalnızca tam
  saat desteklenir (cron saatlik). Saat 00:00 seçilirse bildirim gece yarısı gelir.
  Arayüzde "TSİ" yazılmaz; zamanlama arka planda Europe/Istanbul'a göre yapılır.
- Bekleyen bildirim **TSİ gece yarısında düşer**; dünün bildirimi ertesi gün gelmez.
  Aynı gün içinde yeniden bağlanmak ikinci bir bildirim üretmez.
- Varsayılan sekme **Hesap**.
- "Örnek bildirim" yalnızca cihazda gösterilir; sunucudan test push'u yok.
- **KVKK metni güncellenecek:** push servisleri alıcı/yurt dışı aktarım olarak
  eklenecek, "Ayarlar → Hesap" yönlendirmesi "Ayarlar → Güvenlik" olacak,
  `privacy_version` `2026-12-05` yapılacak. VAPID `sub` alanı e-posta yerine
  `https://zirveacademy.com` olacak.

Builder tarafından kararlaştırılanlar (itiraz edilebilir):

- Bildirim anahtarı cihaz başına; sunucuya senkronlanmaz.
- Çıkış/hesap silme/hesap değişimi/yerel sıfırlama/yedek geri yükleme yollarında
  abonelik ve `zirve-notify` temizlenir; yedekten gelen bildirim anahtarı kapalıya
  zorlanır.
- Config okunamazsa yerel anahtar korunur; kapatmaya izin verilir, açma config gelene
  kadar kapalıdır.
- Sınav tarihi değişince `zirve-notify` hemen, sunucu upsert'i 2 sn debounce ile
  güncellenir.
- `N < 0` için "Sınav tarihi geçmiş görünüyor" metni kullanılır.

Onay bekleyen tek konu kalmadı; doküman onaylandığında plana geçilir.
