# Günlük YKS Geri Sayım Bildirimi ve Ayar Sekmeleri — Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Öğrenciye her gün seçtiği saatte, uygulama kapalıyken bile "sınava kaç gün kaldı" bildirimi gönderen; Ayarlar sayfasını altı sekmeye bölen; KVKK metnini push servislerine göre güncelleyen bir dilim.

**Architecture:** İstemci Vite + React PWA olarak kalır. `public/push-sw.js` mevcut Workbox service worker'ına `importScripts` ile eklenir; push payload'sızdır, bildirim metni cihazda `zirve-notify` IndexedDB'sinden üretilir. PHP API abonelikleri `push_subscriptions` tablosunda tutar; saatlik cron, TSİ saatine göre VAPID imzalı boş push gönderir. TTL her zaman TSİ gece yarısına kadardır, böylece dünün bildirimi bugüne sarkmaz.

**Tech Stack:** React 19, TypeScript 7, Vite 8, vite-plugin-pwa 2 (generateSW), Dexie 4, Vitest 5, Playwright, PHP 8.4, MariaDB 10.6, cURL/OpenSSL.

**Spec:** `docs/superpowers/specs/2026-12-05-yks-gunluk-bildirim-ve-ayar-sekmeleri-design.md`

## Global Constraints

- Varsayılan bildirim kapalı; varsayılan saat 20:00; yalnızca tam saat (0–23).
- Zamanlama arka planda `Europe/Istanbul`; arayüzde **"TSİ" yazılmaz**.
- Push payload'sız; sınav adı/tarihi push servisine gitmez.
- TTL = bir sonraki TSİ gece yarısına kalan saniye, en az 1. D günü push'u D+1'e sarkamaz.
- `Topic: yks-daily`; aynı gün içinde yeniden bağlanma ikinci bildirim üretmez.
- Bildirim anahtarı cihaz ayarıdır; `ACCOUNT_SETTINGS` listesine girmez, sunucuya senkronlanmaz.
- Yeni npm/Composer bağımlılığı yok; Node >= 22.22.2, PHP >= 8.4.
- VAPID private key `public_html` dışında, `0600`; repoda yok. VAPID `sub` = `https://zirveacademy.com`.
- Push endpoint allowlist dışındaki hostlar reddedilir (SSRF).
- Yerelde PHP yok; PHPUnit yalnızca CI'da çalışır. Yerelde `npm run typecheck`, `npm run test:run`, `npm run build`, Playwright çalıştırılır.
- Mevcut PWA manifesti, çevrimdışı açılış ve `registerType: 'prompt'` davranışı korunur.
- Mevcut Türkçe üslup ve dosya düzeni korunur. `dist/` deploy için commit edilir.
- Commit mesajları `feat:`, `fix:`, `test:`, `docs:` ile İngilizce; kullanıcı metinleri Türkçe.

## Review Focus

1. **Çevrimdışı config okuma:** `GET /api/notifications/config` başarısız olduğunda anahtar "sunucuda yok" diye kapanmamalı; açıksa kapatılabilmeli, kapalıysa config gelene kadar açılamamalı.
2. **Gece yarısı sınırı:** 23:59'da gönderilen push ertesi gün teslim edilmemeli; TTL ve `last_sent_on` birlikte çalışmalı.
3. **Abonelik yaşam döngüsü:** Çıkış, `signOutLocally` (hesap silme), hesap değişimi, yerel veri temizleme ve yedek geri yükleme sonrası canlı abonelik kalmamalı.
4. **iOS/izin kenarı:** iOS'ta kurulmamış uygulama, izin reddi ve izin isteminin kullanıcı tıklaması dışında tetiklenmesi engellenmeli.
5. **Sekme bölünmesi:** Yalnızca aktif panel DOM'da olmalı; mevcut ayar kontrolleri erişilebilir adlarını kaybetmemeli, iki panel aynı id'yi üretmemeli.

---

## Dosya Yapısı

**Yeni — sunucu**
- `api/migrations/007_push_subscriptions.sql`
- `api/src/Push/PushEndpoint.php`
- `api/src/Push/Vapid.php`
- `api/src/Push/PushSubscriptionService.php`
- `api/src/Push/PushSendResult.php`
- `api/src/Push/PushSender.php`
- `api/src/Push/CurlPushSender.php`
- `api/src/Push/PushTtl.php`
- `api/src/Push/PushScheduler.php`
- `api/bin/notifications.php`
- `api/tests/Unit/PushEndpointTest.php`
- `api/tests/Unit/VapidTest.php`
- `api/tests/Unit/PushTtlTest.php`
- `api/tests/Integration/PushSubscriptionTest.php`
- `api/tests/Integration/PushSchedulerTest.php`

**Yeni — istemci**
- `src/features/notifications/message.ts`
- `src/features/notifications/message.test.ts`
- `src/features/notifications/notifyConfig.ts`
- `src/features/notifications/notifyConfig.test.ts`
- `src/features/notifications/push.ts`
- `src/features/notifications/push.test.ts`
- `src/features/notifications/NotificationSettings.tsx`
- `src/features/notifications/NotificationSettings.test.tsx`
- `src/features/notifications/NotificationSync.tsx`
- `src/features/notifications/NotificationSync.test.tsx`
- `src/features/notifications/NotificationSession.tsx`
- `src/features/notifications/NotificationSession.test.tsx`
- `src/features/notifications/pushSw.test.ts`
- `src/features/account/AccountIdentityCard.tsx`
- `src/features/account/AccountSessionCard.tsx`
- `src/features/account/AccountSecurityPanel.tsx`
- `src/features/account/LegacyTransferSection.tsx`
- `src/features/settings/SettingsTabs.test.tsx`
- `src/test/settingsTab.ts`
- `public/push-sw.js`

**Değişecek**
- `src/domain/types.ts`, `src/db/repositories.ts`, `src/db/backup.ts`, `src/db/backup.test.ts`
- `src/App.tsx`, `src/features/auth/AuthGate.tsx`
- `src/features/settings/SettingsPage.tsx`, `src/features/settings/settings.test.tsx`
- `src/features/account/AccountPanel.tsx` (silinecek), `src/features/account/account.test.tsx`
- `src/features/account/PrivacyPage.tsx`
- `vite.config.ts`, `tests/e2e/pwa.spec.ts`
- `api/src/App.php`, `api/src/Account/AccountService.php`, `api/config.example.php`
- `api/tests/Support/ApiTestCase.php`, `api/tests/Integration/AuthTest.php`, `api/tests/Integration/AccountTest.php`
- `README.md`, `PROGRESS.md`, `docs/LIVE-BETA.md`, `docs/SECURITY-CHECKLIST.md`

---

### Task 1: Push tablosu, endpoint doğrulama ve VAPID

**Files:**
- Create: `api/migrations/007_push_subscriptions.sql`
- Create: `api/src/Push/PushEndpoint.php`
- Create: `api/src/Push/Vapid.php`
- Test: `api/tests/Unit/PushEndpointTest.php`
- Test: `api/tests/Unit/VapidTest.php`
- Modify: `api/tests/Integration/MigrationTest.php`

**Interfaces:**
- Produces: `PushEndpoint::assertValid(mixed $endpoint): string` (normalize + allowlist; `ApiException('validation_failed', ..., 422)` fırlatır)
- Produces: `PushEndpoint::hash(string $endpoint): string` (sha256 hex)
- Produces: `Vapid::fromFile(string $path, string $subject): self`
- Produces: `Vapid::publicKey(): string` (base64url, 87 karakter)
- Produces: `Vapid::authorizationFor(string $endpoint, ?DateTimeImmutable $now = null): string`
- Produces: `Vapid::base64Url(string $binary): string`

- [ ] **Step 1: Migration dosyasını yaz**

`api/migrations/007_push_subscriptions.sql`:

```sql
-- Web Push abonelikleri (payload'sız günlük geri sayım).
-- endpoint VARCHAR(1024) üzerinde doğrudan unique index yerine sha256 hash
-- kullanılır; MariaDB index boyutu ve utf8mb4 maliyeti nedeniyle.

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

- [ ] **Step 2: Migration testini yaz**

`api/tests/Integration/MigrationTest.php` içine, mevcut migration testi deseniyle:

```php
public function test_push_subscriptions_table_is_created_and_reapplied(): void
{
    $columns = TestDatabase::database()->fetchAll('SHOW COLUMNS FROM `push_subscriptions`');
    $names = array_column($columns, 'Field');

    self::assertContains('user_id', $names);
    self::assertContains('endpoint_hash', $names);
    self::assertContains('hour', $names);
    self::assertContains('last_sent_on', $names);

    // İkinci çalıştırma hata vermez.
    self::assertSame([], TestDatabase::migrate());
}
```

Run: `api/vendor/bin/phpunit --filter push_subscriptions_table` (PHP varsa) veya CI.
Expected: FAIL — tablo/`migrate` beklentisi karşılanmıyor.

- [ ] **Step 3: `PushEndpoint` testini yaz**

`api/tests/Unit/PushEndpointTest.php`:

```php
public function test_accepts_known_push_hosts_and_hashes_endpoint(): void
{
    $endpoint = 'https://fcm.googleapis.com/wp/abc123';

    self::assertSame($endpoint, PushEndpoint::assertValid($endpoint));
    self::assertSame(hash('sha256', $endpoint), PushEndpoint::hash($endpoint));
}

public function test_rejects_http_unknown_host_userinfo_and_bad_port(): void
{
    foreach ([
        'http://fcm.googleapis.com/wp/1',
        'https://evil.example.com/push',
        'https://user:pass@fcm.googleapis.com/wp/1',
        'https://fcm.googleapis.com:8443/wp/1',
    ] as $endpoint) {
        try {
            PushEndpoint::assertValid($endpoint);
            self::fail('Reddedilmeliydi: ' . $endpoint);
        } catch (ApiException $error) {
            self::assertSame('validation_failed', $error->errorCode);
        }
    }
}
```

- [ ] **Step 4: `PushEndpoint` uygula**

`api/src/Push/PushEndpoint.php`:

```php
final class PushEndpoint
{
    private const ALLOWED_HOSTS = [
        'fcm.googleapis.com',
        'updates.push.services.mozilla.com',
        'push.services.mozilla.com',
        'web.push.apple.com',
        'push.samsungosp.com',
        'notify.windows.com',
    ];

    public static function assertValid(mixed $endpoint): string
    {
        if (!is_string($endpoint)) {
            throw self::invalid();
        }

        $endpoint = trim($endpoint);

        if ($endpoint === '' || strlen($endpoint) > 1024) {
            throw self::invalid();
        }

        $parts = parse_url($endpoint);

        if (!is_array($parts)
            || ($parts['scheme'] ?? '') !== 'https'
            || !isset($parts['host'])
            || isset($parts['user'])
            || isset($parts['pass'])
        ) {
            throw self::invalid();
        }

        $port = $parts['port'] ?? null;

        if ($port !== null && $port !== 443) {
            throw self::invalid();
        }

        $host = strtolower((string) $parts['host']);
        $allowed = in_array($host, self::ALLOWED_HOSTS, true)
            || str_ends_with($host, '.notify.windows.com');

        if (!$allowed) {
            throw self::invalid();
        }

        return $endpoint;
    }

    public static function hash(string $endpoint): string
    {
        return hash('sha256', $endpoint);
    }

    private static function invalid(): ApiException
    {
        return new ApiException(
            'validation_failed',
            'Bildirim aboneliği adresi geçersiz.',
            422,
        );
    }
}
```

- [ ] **Step 5: `Vapid` testini yaz**

`api/tests/Unit/VapidTest.php` (geçici PEM üretir, imzayı openssl ile doğrular):

```php
private function vapid(): Vapid
{
    $key = openssl_pkey_new([
        'curve_name' => 'prime256v1',
        'private_key_type' => OPENSSL_KEYTYPE_EC,
    ]);
    self::assertNotFalse($key);
    self::assertTrue(openssl_pkey_export($key, $pem));
    $path = tempnam(sys_get_temp_dir(), 'vapid-');
    self::assertIsString($path);
    file_put_contents($path, $pem);
    $this->files[] = $path;

    return Vapid::fromFile($path, 'https://zirveacademy.com');
}

public function test_public_key_is_a_65_byte_uncompressed_point(): void
{
    $raw = Vapid::decodeBase64Url($this->vapid()->publicKey());

    self::assertSame(65, strlen($raw));
    self::assertSame("\x04", $raw[0]);
}

public function test_authorization_header_carries_valid_es256_jwt(): void
{
    $header = $this->vapid()->authorizationFor(
        'https://fcm.googleapis.com/wp/abc',
        new DateTimeImmutable('2026-12-05T12:00:00+00:00'),
    );

    self::assertMatchesRegularExpression('/^vapid t=[^,]+, k=[A-Za-z0-9_-]+$/', $header);
    [$jwt] = explode(',', substr($header, strlen('vapid t=')), 2);
    [$h, $p, $s] = explode('.', $jwt);

    self::assertSame(
        ['typ' => 'JWT', 'alg' => 'ES256'],
        json_decode(Vapid::decodeBase64Url($h), true, 512, JSON_THROW_ON_ERROR),
    );

    $claims = json_decode(Vapid::decodeBase64Url($p), true, 512, JSON_THROW_ON_ERROR);
    self::assertSame('https://fcm.googleapis.com', $claims['aud']);
    self::assertSame('https://zirveacademy.com', $claims['sub']);
    self::assertSame(1796472000 + 43200, $claims['exp']);

    // Raw r||s imzası 64 bayttır.
    self::assertSame(64, strlen(Vapid::decodeBase64Url($s)));
}
```

Not: `Vapid::decodeBase64Url` test için public statik yardımcıdır; üretimde de kullanılır.

- [ ] **Step 6: `Vapid` uygula**

`api/src/Push/Vapid.php`:

```php
final class Vapid
{
    private ?string $publicKey = null;

    private function __construct(
        private readonly string $privateKeyPem,
        private readonly string $subject,
    ) {
        if (!str_starts_with($subject, 'mailto:')
            && !str_starts_with($subject, 'https://')
        ) {
            throw new RuntimeException('VAPID subject mailto: veya https:// olmalı.');
        }
    }

    public static function fromFile(string $path, string $subject): self
    {
        $pem = @file_get_contents($path);

        if (!is_string($pem) || $pem === '') {
            throw new RuntimeException('VAPID private key okunamadı: ' . $path);
        }

        return new self($pem, $subject);
    }

    public function publicKey(): string
    {
        if ($this->publicKey !== null) {
            return $this->publicKey;
        }

        $key = openssl_pkey_get_private($this->privateKeyPem);

        if ($key === false) {
            throw new RuntimeException('VAPID private key çözülemedi.');
        }

        $details = openssl_pkey_get_details($key);

        if (!is_array($details) || !isset($details['ec']['x'], $details['ec']['y'])) {
            throw new RuntimeException('VAPID anahtarı EC P-256 değil.');
        }

        $x = str_pad((string) $details['ec']['x'], 32, "\0", STR_PAD_LEFT);
        $y = str_pad((string) $details['ec']['y'], 32, "\0", STR_PAD_LEFT);

        return $this->publicKey = self::base64Url("\x04" . $x . $y);
    }

    public function authorizationFor(
        string $endpoint,
        ?DateTimeImmutable $now = null,
    ): string {
        $parts = parse_url($endpoint);

        if (!is_array($parts) || !isset($parts['scheme'], $parts['host'])) {
            throw new RuntimeException('Push endpoint çözülemedi.');
        }

        $audience = $parts['scheme'] . '://' . $parts['host'];
        if (isset($parts['port'])) {
            $audience .= ':' . $parts['port'];
        }

        $header = self::base64Url(json_encode(
            ['typ' => 'JWT', 'alg' => 'ES256'],
            JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES,
        ));
        $payload = self::base64Url(json_encode([
            'aud' => $audience,
            'exp' => ($now ?? new DateTimeImmutable('now'))->getTimestamp() + 43200,
            'sub' => $this->subject,
        ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES));

        $input = $header . '.' . $payload;
        $key = openssl_pkey_get_private($this->privateKeyPem);

        if ($key === false || !openssl_sign($input, $der, $key, OPENSSL_ALGO_SHA256)) {
            throw new RuntimeException('VAPID imzası oluşturulamadı.');
        }

        return 'vapid t=' . $input . '.' . self::base64Url(self::derToRaw($der))
            . ', k=' . $this->publicKey();
    }

    public static function base64Url(string $binary): string
    {
        return rtrim(strtr(base64_encode($binary), '+/', '-_'), '=');
    }

    public static function decodeBase64Url(string $value): string
    {
        $padded = str_pad(strtr($value, '-_', '+/'), (int) ceil(strlen($value) / 4) * 4, '=');

        return (string) base64_decode($padded, true);
    }

    private static function derToRaw(string $der): string
    {
        $offset = 2;
        if ((ord($der[1]) & 0x80) !== 0) {
            $offset += ord($der[1]) & 0x7f;
        }

        $raw = '';

        for ($i = 0; $i < 2; $i++) {
            $length = ord($der[$offset + 1]);
            $integer = substr($der, $offset + 2, $length);
            $raw .= str_pad(ltrim($integer, "\0"), 32, "\0", STR_PAD_LEFT);
            $offset += 2 + $length;
        }

        return $raw;
    }
}
```

- [ ] **Step 7: Testleri çalıştır**

Run: `api/vendor/bin/phpunit tests/Unit/PushEndpointTest.php tests/Unit/VapidTest.php`
Expected: PASS (PHP varsa). Yerelde PHP yoksa CI'ya bırak ve bunu not et.

- [ ] **Step 8: Commit**

```bash
git add api/migrations/007_push_subscriptions.sql api/src/Push/PushEndpoint.php api/src/Push/Vapid.php api/tests/Unit/PushEndpointTest.php api/tests/Unit/VapidTest.php api/tests/Integration/MigrationTest.php
git commit -m "feat: add push subscription table and vapid primitives"
```

---

### Task 2: Abonelik servisi ve API uçları

**Files:**
- Create: `api/src/Push/PushSubscriptionService.php`
- Modify: `api/src/App.php`
- Modify: `api/config.example.php`
- Test: `api/tests/Integration/PushSubscriptionTest.php`

**Interfaces:**
- Consumes: `PushEndpoint`, `Vapid`
- Produces: `PushSubscriptionService::__construct(Database $db, ?Vapid $vapid)`
- Produces: `config(): array{enabled:bool, publicKey:?string, timezone:string}`
- Produces: `subscribe(string $userId, mixed $endpoint, mixed $hour, mixed $examDate): void`
- Produces: `unsubscribe(string $userId, mixed $endpoint): void`
- Produces: `dueForHour(int $hour, string $today): list<array{id:int, userId:string, endpoint:string}>`
- Produces: `markSent(int $id, string $today): void`
- Produces: `delete(int $id): void`
- Produces: `deleteForUser(string $userId): void`
- Produces: `rowsForUser(string $userId): list<array<string,mixed>>`
- Routes: `GET /api/notifications/config`, `POST /api/notifications/subscribe`, `POST /api/notifications/unsubscribe`

- [ ] **Step 1: Entegrasyon testini yaz**

`api/tests/Integration/PushSubscriptionTest.php` (önce geçici VAPID anahtarı kuran bir `setUp`):

```php
final class PushSubscriptionTest extends ApiTestCase
{
    private string $vapidFile;

    protected function setUp(): void
    {
        parent::setUp();
        $key = openssl_pkey_new([
            'curve_name' => 'prime256v1',
            'private_key_type' => OPENSSL_KEYTYPE_EC,
        ]);
        openssl_pkey_export($key, $pem);
        $this->vapidFile = (string) tempnam(sys_get_temp_dir(), 'vapid-');
        file_put_contents($this->vapidFile, $pem);
    }

    protected function tearDown(): void
    {
        @unlink($this->vapidFile);
    }

    private function appWithPush(): App
    {
        return $this->app(['push' => [
            'private_key_file' => $this->vapidFile,
            'subject' => 'https://zirveacademy.com',
        ]]);
    }

    public function test_config_returns_public_key_and_timezone(): void
    {
        $response = $this->register();
        $jar = $this->jar($response);

        $config = $this->payload($this->appWithPush()->handle(
            Request::create('GET', '/api/notifications/config', [], '', $jar),
        ));

        self::assertTrue($config['enabled']);
        self::assertMatchesRegularExpression('/^[A-Za-z0-9_-]{87}$/', $config['publicKey']);
        self::assertSame('Europe/Istanbul', $config['timezone']);
    }

    public function test_subscribe_upserts_and_unsubscribe_is_idempotent(): void
    {
        $registration = $this->register();
        $jar = $this->jar($registration);
        $csrf = $this->csrf($registration);
        $endpoint = 'https://fcm.googleapis.com/wp/abc';

        $first = $this->post('/api/notifications/subscribe', [
            'endpoint' => $endpoint,
            'hour' => 20,
            'examDate' => '2027-06-19',
        ], ['X-CSRF-Token' => $csrf], $jar, $this->appWithPush());
        self::assertSame(200, $first->status());

        $second = $this->post('/api/notifications/subscribe', [
            'endpoint' => $endpoint,
            'hour' => 21,
            'examDate' => '2027-06-20',
        ], ['X-CSRF-Token' => $csrf], $jar, $this->appWithPush());
        self::assertSame(200, $second->status());
        self::assertSame(1, $this->countRows('push_subscriptions'));

        $row = TestDatabase::database()->fetchOne(
            'SELECT `hour`, `exam_date` FROM `push_subscriptions` WHERE `endpoint_hash` = ?',
            [hash('sha256', $endpoint)],
        );
        self::assertSame(21, (int) $row['hour']);
        self::assertSame('2027-06-20', $row['exam_date']);

        $delete = $this->post('/api/notifications/unsubscribe', [
            'endpoint' => $endpoint,
        ], ['X-CSRF-Token' => $csrf], $jar, $this->appWithPush());
        self::assertSame(200, $delete->status());
        self::assertSame(0, $this->countRows('push_subscriptions'));

        $again = $this->post('/api/notifications/unsubscribe', [
            'endpoint' => $endpoint,
        ], ['X-CSRF-Token' => $csrf], $jar, $this->appWithPush());
        self::assertSame(200, $again->status());
    }

    public function test_rejects_unknown_host_and_bad_hour(): void
    {
        $registration = $this->register();
        $jar = $this->jar($registration);
        $csrf = $this->csrf($registration);

        foreach ([
            ['endpoint' => 'https://evil.example.com/push', 'hour' => 20],
            ['endpoint' => 'https://fcm.googleapis.com/wp/abc', 'hour' => 24],
        ] as $payload) {
            $response = $this->post(
                '/api/notifications/subscribe',
                $payload + ['examDate' => '2027-06-19'],
                ['X-CSRF-Token' => $csrf],
                $jar,
                $this->appWithPush(),
            );
            self::assertSame(422, $response->status());
            self::assertSame('validation_failed', $this->payload($response)['error']['code']);
        }
    }

    public function test_requires_session_and_csrf(): void
    {
        $payload = [
            'endpoint' => 'https://fcm.googleapis.com/wp/abc',
            'hour' => 20,
            'examDate' => '2027-06-19',
        ];

        self::assertSame(401, $this->post(
            '/api/notifications/subscribe',
            $payload,
            [],
            [],
            $this->appWithPush(),
        )->status());

        $registration = $this->register();
        $jar = $this->jar($registration);

        self::assertSame(403, $this->post(
            '/api/notifications/subscribe',
            $payload,
            [],
            $jar,
            $this->appWithPush(),
        )->status());
    }

    public function test_config_is_disabled_without_a_private_key(): void
    {
        $response = $this->register();
        $jar = $this->jar($response);

        $config = $this->payload($this->app()->handle(
            Request::create('GET', '/api/notifications/config', [], '', $jar),
        ));

        self::assertFalse($config['enabled']);
        self::assertNull($config['publicKey']);
        self::assertSame('Europe/Istanbul', $config['timezone']);
    }
}
```

- [ ] **Step 2: Testin başarısız olduğunu doğrula**

Run: `api/vendor/bin/phpunit --filter PushSubscriptionTest`
Expected: FAIL — route/class yok.

- [ ] **Step 3: Servisi uygula**

`api/src/Push/PushSubscriptionService.php`:

```php
final class PushSubscriptionService
{
    private const TIMEZONE = 'Europe/Istanbul';

    public function __construct(
        private readonly Database $database,
        private readonly ?Vapid $vapid,
    ) {
    }

    /** @return array{enabled:bool, publicKey:?string, timezone:string} */
    public function config(): array
    {
        return [
            'enabled' => $this->vapid !== null,
            'publicKey' => $this->vapid?->publicKey(),
            'timezone' => self::TIMEZONE,
        ];
    }

    public function subscribe(
        string $userId,
        mixed $endpoint,
        mixed $hour,
        mixed $examDate,
    ): void {
        if ($this->vapid === null) {
            throw new ApiException(
                'push_not_configured',
                'Bildirimler sunucuda yapılandırılmadı.',
                503,
            );
        }

        $endpoint = PushEndpoint::assertValid($endpoint);
        $hour = self::assertHour($hour);
        $examDate = self::assertExamDate($examDate);

        $this->database->execute(
            'INSERT INTO `push_subscriptions`'
            . ' (`user_id`, `endpoint`, `endpoint_hash`, `hour`, `exam_date`)'
            . ' VALUES (?, ?, ?, ?, ?)'
            . ' ON DUPLICATE KEY UPDATE `user_id` = VALUES(`user_id`),'
            . ' `endpoint` = VALUES(`endpoint`), `hour` = VALUES(`hour`),'
            . ' `exam_date` = VALUES(`exam_date`)',
            [$userId, $endpoint, PushEndpoint::hash($endpoint), $hour, $examDate],
        );
    }

    public function unsubscribe(string $userId, mixed $endpoint): void
    {
        $endpoint = PushEndpoint::assertValid($endpoint);

        $this->database->execute(
            'DELETE FROM `push_subscriptions`'
            . ' WHERE `user_id` = ? AND `endpoint_hash` = ?',
            [$userId, PushEndpoint::hash($endpoint)],
        );
    }

    /** @return list<array{id:int, userId:string, endpoint:string}> */
    public function dueForHour(int $hour, string $today): array
    {
        $rows = $this->database->fetchAll(
            'SELECT `id`, `user_id`, `endpoint` FROM `push_subscriptions`'
            . ' WHERE `hour` = ?'
            . ' AND (`last_sent_on` IS NULL OR `last_sent_on` < ?)'
            . ' AND (`exam_date` IS NULL OR `exam_date` >= ?)'
            . ' ORDER BY `id`',
            [$hour, $today, $today],
        );

        return array_map(static fn (array $row): array => [
            'id' => (int) $row['id'],
            'userId' => (string) $row['user_id'],
            'endpoint' => (string) $row['endpoint'],
        ], $rows);
    }

    public function markSent(int $id, string $today): void
    {
        $this->database->execute(
            'UPDATE `push_subscriptions` SET `last_sent_on` = ? WHERE `id` = ?',
            [$today, $id],
        );
    }

    public function delete(int $id): void
    {
        $this->database->execute('DELETE FROM `push_subscriptions` WHERE `id` = ?', [$id]);
    }

    public function deleteForUser(string $userId): void
    {
        $this->database->execute(
            'DELETE FROM `push_subscriptions` WHERE `user_id` = ?',
            [$userId],
        );
    }

    /** @return list<array<string,mixed>> */
    public function rowsForUser(string $userId): array
    {
        return $this->database->fetchAll(
            'SELECT `endpoint`, `hour`, `exam_date`, `last_sent_on`, `created_at`'
            . ' FROM `push_subscriptions` WHERE `user_id` = ? ORDER BY `created_at`',
            [$userId],
        );
    }

    private static function assertHour(mixed $value): int
    {
        if (!is_int($value) || $value < 0 || $value > 23) {
            throw new ApiException('validation_failed', 'Bildirim saati geçersiz.', 422);
        }

        return $value;
    }

    private static function assertExamDate(mixed $value): ?string
    {
        if ($value === null) {
            return null;
        }

        if (!is_string($value)) {
            throw new ApiException('validation_failed', 'Sınav tarihi geçersiz.', 422);
        }

        $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);

        if ($date === false || $date->format('Y-m-d') !== $value) {
            throw new ApiException('validation_failed', 'Sınav tarihi geçersiz.', 422);
        }

        return $value;
    }
}
```

- [ ] **Step 4: `App` uçlarını ekle**

`api/src/App.php` constructor'ına:

```php
$this->addRoute('GET', '/api/notifications/config', $this->notificationsConfig(...));
$this->addRoute('POST', '/api/notifications/subscribe', $this->notificationsSubscribe(...));
$this->addRoute('POST', '/api/notifications/unsubscribe', $this->notificationsUnsubscribe(...));
```

Handler'lar:

```php
private function notificationsConfig(Request $request): Response
{
    $this->currentSession($request);

    return Response::json($this->push()->config());
}

private function notificationsSubscribe(Request $request): Response
{
    $session = $this->currentSession($request);
    $input = $request->json();

    $this->push()->subscribe(
        $session['userId'],
        $input['endpoint'] ?? null,
        $input['hour'] ?? null,
        $input['examDate'] ?? null,
    );

    return Response::json(['ok' => true]);
}

private function notificationsUnsubscribe(Request $request): Response
{
    $session = $this->currentSession($request);
    $input = $request->json();

    $this->push()->unsubscribe($session['userId'], $input['endpoint'] ?? null);

    return Response::json(['ok' => true]);
}

private function push(): PushSubscriptionService
{
    return new PushSubscriptionService($this->database(), $this->vapid());
}

private function vapid(): ?Vapid
{
    $push = is_array($this->config['push'] ?? null) ? $this->config['push'] : [];
    $file = $push['private_key_file'] ?? null;

    if (!is_string($file) || $file === '' || !is_file($file)) {
        return null;
    }

    $subject = is_string($push['subject'] ?? null) && $push['subject'] !== ''
        ? $push['subject']
        : 'https://zirveacademy.com';

    try {
        $vapid = Vapid::fromFile($file, $subject);
        $vapid->publicKey(); // anahtarın gerçekten EC P-256 olduğunu doğrula

        return $vapid;
    } catch (Throwable $error) {
        error_log('VAPID yapılandırması okunamadı: ' . $error->getMessage());

        return null;
    }
}
```

`use` bloğuna `Kocluk\Api\Push\PushSubscriptionService` ve `Kocluk\Api\Push\Vapid` ekle.

- [ ] **Step 5: `config.example.php` push bloğunu ekle**

```php
    // Web Push (günlük geri sayım). Private key public_html dışında olmalı.
    'push' => [
        'private_key_file' => getenv('VAPID_PRIVATE_KEY_FILE')
            ?: '/home/u2964068/kocluk-vapid.pem',
        'subject' => getenv('VAPID_SUBJECT') ?: 'https://zirveacademy.com',
    ],
```

- [ ] **Step 6: Testleri çalıştır**

Run: `api/vendor/bin/phpunit --filter PushSubscriptionTest`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add api/src/Push/PushSubscriptionService.php api/src/App.php api/config.example.php api/tests/Integration/PushSubscriptionTest.php
git commit -m "feat: expose push subscription api"
```

---

### Task 3: TTL, gönderici, zamanlayıcı ve cron

**Files:**
- Create: `api/src/Push/PushSendResult.php`
- Create: `api/src/Push/PushSender.php`
- Create: `api/src/Push/CurlPushSender.php`
- Create: `api/src/Push/PushTtl.php`
- Create: `api/src/Push/PushScheduler.php`
- Create: `api/bin/notifications.php`
- Test: `api/tests/Unit/PushTtlTest.php`
- Test: `api/tests/Integration/PushSchedulerTest.php`

**Interfaces:**
- Produces: `PushSendResult::__construct(bool $success, bool $gone, int $status)`
- Produces: `PushSender::send(string $endpoint): PushSendResult`
- Produces: `CurlPushSender::__construct(Vapid $vapid, ?Clock $clock = null)`
- Produces: `PushTtl::secondsUntilIstanbulMidnight(DateTimeImmutable $now): int`
- Produces: `PushScheduler::__construct(PushSubscriptionService $subscriptions, PushSender $sender)`
- Produces: `PushScheduler::run(DateTimeImmutable $now, int $hour, bool $dryRun = false): array{sent:int,gone:int,failed:int,skipped:int}`

- [ ] **Step 1: TTL testini yaz**

`api/tests/Unit/PushTtlTest.php`:

```php
public function test_ttl_ends_at_next_istanbul_midnight(): void
{
    $utc = new DateTimeZone('UTC');

    self::assertSame(30, PushTtl::secondsUntilIstanbulMidnight(
        new DateTimeImmutable('2026-12-05T20:59:30+00:00'),
    )); // TSİ 23:59:30 → 30 sn
    self::assertSame(3600, PushTtl::secondsUntilIstanbulMidnight(
        new DateTimeImmutable('2026-12-05T20:00:00+00:00'),
    )); // TSİ 23:00
    self::assertSame(86400, PushTtl::secondsUntilIstanbulMidnight(
        new DateTimeImmutable('2026-12-05T21:00:00+00:00'),
    )); // TSİ 00:00
}
```

- [ ] **Step 2: TTL ve gönderici iskeletini yaz, testi kırmızı gör**

Run: `api/vendor/bin/phpunit --filter PushTtlTest`
Expected: FAIL — class yok.

- [ ] **Step 3: `PushTtl`, `PushSendResult`, `PushSender`, `CurlPushSender` uygula**

`api/src/Push/PushTtl.php`:

```php
final class PushTtl
{
    public static function secondsUntilIstanbulMidnight(DateTimeImmutable $now): int
    {
        $istanbul = $now->setTimezone(new DateTimeZone('Europe/Istanbul'));
        $midnight = $istanbul->setTime(0, 0)->modify('+1 day');

        return max(1, $midnight->getTimestamp() - $istanbul->getTimestamp());
    }
}
```

`api/src/Push/PushSendResult.php`:

```php
final class PushSendResult
{
    public function __construct(
        public readonly bool $success,
        public readonly bool $gone,
        public readonly int $status,
    ) {
    }
}
```

`api/src/Push/PushSender.php`:

```php
interface PushSender
{
    public function send(string $endpoint): PushSendResult;
}
```

`api/src/Push/CurlPushSender.php`:

```php
final class CurlPushSender implements PushSender
{
    public function __construct(
        private readonly Vapid $vapid,
        private readonly ?Closure $now = null,
    ) {
    }

    public function send(string $endpoint): PushSendResult
    {
        $now = ($this->now ?? static fn (): DateTimeImmutable => new DateTimeImmutable('now'))();
        $ttl = PushTtl::secondsUntilIstanbulMidnight($now);

        $curl = curl_init($endpoint);

        if ($curl === false) {
            return new PushSendResult(false, false, 0);
        }

        curl_setopt_array($curl, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => '',
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_TIMEOUT => 10,
            CURLOPT_HTTPHEADER => [
                'Authorization: ' . $this->vapid->authorizationFor($endpoint, $now),
                'TTL: ' . $ttl,
                'Topic: yks-daily',
                'Urgency: normal',
            ],
        ]);

        $result = curl_exec($curl);

        if ($result === false) {
            curl_close($curl);

            return new PushSendResult(false, false, 0);
        }

        $status = (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
        curl_close($curl);

        if ($status === 201 || $status === 202) {
            return new PushSendResult(true, false, $status);
        }

        if (in_array($status, [403, 404, 410], true)) {
            return new PushSendResult(false, true, $status);
        }

        return new PushSendResult(false, false, $status);
    }
}
```

Not: `CurlPushSender`'da `Clock` sınıfı yerine `Closure` saat enjekte edilir; testte sabit zaman verilebilir. `DateTimeImmutable('now')` sunucu TZ'inden bağımsız çalışır.

- [ ] **Step 4: Zamanlayıcı testini yaz**

`api/tests/Integration/PushSchedulerTest.php`:

```php
final class PushSchedulerTest extends TestCase
{
    private Database $database;

    protected function setUp(): void
    {
        TestDatabase::reset();
        $this->database = TestDatabase::database();
    }

    private function service(): PushSubscriptionService
    {
        return new PushSubscriptionService($this->database, null);
    }

    private function row(string $id, int $hour, string $examDate, ?string $lastSent = null): void
    {
        $this->database->execute(
            'INSERT INTO `push_subscriptions`'
            . ' (`user_id`, `endpoint`, `endpoint_hash`, `hour`, `exam_date`, `last_sent_on`)'
            . ' VALUES (?, ?, ?, ?, ?, ?)',
            [$id, 'https://fcm.googleapis.com/wp/' . $id,
             hash('sha256', 'https://fcm.googleapis.com/wp/' . $id), $hour, $examDate, $lastSent],
        );
    }

    public function test_selects_only_due_row_and_marks_it_sent(): void
    {
        $this->row('due', 20, '2027-06-19');
        $this->row('other-hour', 21, '2027-06-19');
        $this->row('already-sent', 20, '2027-06-19', '2026-12-05');
        $this->row('past-exam', 20, '2026-12-04');

        $sender = new class implements PushSender {
            public array $sent = [];
            public function send(string $endpoint): PushSendResult
            {
                $this->sent[] = $endpoint;
                return new PushSendResult(true, false, 201);
            }
        };

        $counts = (new PushScheduler($this->service(), $sender))->run(
            new DateTimeImmutable('2026-12-05T17:05:00+00:00'), // TSİ 20:05
            20,
        );

        self::assertSame(1, $counts['sent']);
        self::assertSame(['https://fcm.googleapis.com/wp/due'], $sender->sent);
        self::assertSame(
            '2026-12-05',
            $this->database->fetchOne(
                'SELECT `last_sent_on` FROM `push_subscriptions` WHERE `user_id` = ?',
                ['due'],
            )['last_sent_on'],
        );
    }

    public function test_gone_row_is_deleted_and_dry_run_does_not_send(): void
    {
        $this->row('gone', 20, '2027-06-19');
        $this->row('dry', 20, '2027-06-19');

        $sender = new class implements PushSender {
            public int $calls = 0;
            public function send(string $endpoint): PushSendResult
            {
                $this->calls++;
                return new PushSendResult(false, true, 410);
            }
        };

        $scheduler = new PushScheduler($this->service(), $sender);

        $dry = $scheduler->run(new DateTimeImmutable('2026-12-05T17:05:00+00:00'), 20, true);
        self::assertSame(['sent' => 0, 'gone' => 0, 'failed' => 0, 'skipped' => 2], $dry);
        self::assertSame(0, $sender->calls);

        $real = $scheduler->run(new DateTimeImmutable('2026-12-05T17:05:00+00:00'), 20);
        self::assertSame(2, $real['gone']);
        self::assertSame(0, $this->countRows('push_subscriptions'));
    }

    private function countRows(string $table): int
    {
        return (int) $this->database->fetchOne(
            'SELECT COUNT(*) AS `total` FROM `' . $table . '`',
        )['total'];
    }
}
```

- [ ] **Step 5: `PushScheduler` uygula**

```php
final class PushScheduler
{
    public function __construct(
        private readonly PushSubscriptionService $subscriptions,
        private readonly PushSender $sender,
    ) {
    }

    /** @return array{sent:int, gone:int, failed:int, skipped:int} */
    public function run(DateTimeImmutable $now, int $hour, bool $dryRun = false): array
    {
        $today = $now->setTimezone(new DateTimeZone('Europe/Istanbul'))->format('Y-m-d');
        $counts = ['sent' => 0, 'gone' => 0, 'failed' => 0, 'skipped' => 0];

        foreach ($this->subscriptions->dueForHour($hour, $today) as $row) {
            if ($dryRun) {
                $counts['skipped']++;
                continue;
            }

            $result = $this->sender->send($row['endpoint']);

            if ($result->success) {
                $this->subscriptions->markSent($row['id'], $today);
                $counts['sent']++;
            } elseif ($result->gone) {
                $this->subscriptions->delete($row['id']);
                $counts['gone']++;
            } else {
                $counts['failed']++;
            }
        }

        return $counts;
    }
}
```

- [ ] **Step 6: Cron CLI'yı yaz**

`api/bin/notifications.php`:

```php
<?php

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit(1);
}

$root = dirname(__DIR__);
require $root . '/src/bootstrap.php';

$dryRun = in_array('--dry-run', $argv, true);
$hour = null;

foreach (array_slice($argv, 1) as $argument) {
    if (str_starts_with($argument, '--hour=')) {
        $hour = (int) substr($argument, strlen('--hour='));
        if ($hour < 0 || $hour > 23) {
            fwrite(STDERR, "--hour 0-23 olmalı.\n");
            exit(2);
        }
    } elseif ($argument !== '--dry-run') {
        fwrite(STDERR, "Bilinmeyen seçenek: $argument\n");
        exit(2);
    }
}

$configPath = \Kocluk\Api\Support\ConfigFile::path($root);
if ($configPath === null) {
    fwrite(STDERR, "config bulunamadı.\n");
    exit(1);
}

$config = require $configPath;
\Kocluk\Api\Support\ConfigGuard::assertSafe(
    $config,
    \Kocluk\Api\Support\ConfigFile::isStagingContext($root),
    $configPath,
);

$db = \Kocluk\Api\Db\Database::connect(is_array($config['db'] ?? null) ? $config['db'] : []);
$push = is_array($config['push'] ?? null) ? $config['push'] : [];
$keyFile = is_string($push['private_key_file'] ?? null) ? $push['private_key_file'] : '';
$subject = is_string($push['subject'] ?? null) && $push['subject'] !== ''
    ? $push['subject']
    : 'https://zirveacademy.com';

if ($keyFile === '' || !is_file($keyFile)) {
    fwrite(STDERR, "VAPID private key bulunamadı.\n");
    exit(1);
}

$vapid = \Kocluk\Api\Push\Vapid::fromFile($keyFile, $subject);
$subscriptions = new \Kocluk\Api\Push\PushSubscriptionService($db, $vapid);
$scheduler = new \Kocluk\Api\Push\PushScheduler(
    $subscriptions,
    new \Kocluk\Api\Push\CurlPushSender($vapid),
);

$now = \Kocluk\Api\Support\Clock::now();
$hour ??= (int) $now->setTimezone(new DateTimeZone('Europe/Istanbul'))->format('G');
$counts = $scheduler->run($now, $hour, $dryRun);

fwrite(STDOUT, json_encode($counts, JSON_THROW_ON_ERROR) . "\n");
exit(0);
```

- [ ] **Step 7: Testleri çalıştır**

Run: `api/vendor/bin/phpunit --filter 'PushTtlTest|PushSchedulerTest'`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add api/src/Push api/bin/notifications.php api/tests/Unit/PushTtlTest.php api/tests/Integration/PushSchedulerTest.php
git commit -m "feat: add push scheduler and hourly cron command"
```

---

### Task 4: Hesap verisi, dışa aktarma ve KVKK metni

**Files:**
- Modify: `api/src/Account/AccountService.php`
- Modify: `api/config.example.php`
- Modify: `src/features/account/PrivacyPage.tsx`
- Modify: `api/tests/Integration/AccountTest.php`
- Modify: `api/tests/Integration/AuthTest.php`
- Modify: `api/tests/Support/ApiTestCase.php`
- Modify: `src/features/account/account.test.tsx`

**Interfaces:**
- `AccountService::export()` → `formatVersion` 3; `tables['pushSubscriptions']`.
- `AccountService::delete()` → `push_subscriptions` satırları silinir.

- [ ] **Step 1: Hesap testlerini güncelle**

`ApiTestCase` varsayılan `privacy_version` = `2026-12-05`. `AuthTest` ve `AccountTest`
içindeki `2026-11-24` beklentilerini `2026-12-05` yap. `AccountTest` içindeki iki
`assertSame(2, $payload['formatVersion'])` beklentisini `3` yap.

`AccountTest` içine:

```php
public function test_export_and_delete_include_push_subscriptions(): void
{
    $alpha = $this->register();
    $alphaId = $this->userId($alpha);
    $endpoint = 'https://fcm.googleapis.com/wp/alpha';

    TestDatabase::database()->execute(
        'INSERT INTO `push_subscriptions`'
        . ' (`user_id`, `endpoint`, `endpoint_hash`, `hour`, `exam_date`)'
        . ' VALUES (?, ?, ?, 20, ?)',
        [$alphaId, $endpoint, hash('sha256', $endpoint), '2027-06-19'],
    );

    $payload = $this->payload($this->export($this->jar($alpha)));

    self::assertSame(3, $payload['formatVersion']);
    self::assertSame($endpoint, $payload['tables']['pushSubscriptions'][0]['endpoint']);
    self::assertSame(20, $payload['tables']['pushSubscriptions'][0]['hour']);
    self::assertSame('2027-06-19', $payload['tables']['pushSubscriptions'][0]['examDate']);

    $deleted = $this->deleteAccount(
        self::PASSWORD,
        ['X-CSRF-Token' => $this->csrf($alpha)],
        $this->jar($alpha),
    );
    self::assertSame(200, $deleted->status());
    self::assertSame(0, $this->countRows('push_subscriptions'));
}
```

- [ ] **Step 2: Testin kırmızı olduğunu gör**

Run: `api/vendor/bin/phpunit --filter push_subscriptions`
Expected: FAIL.

- [ ] **Step 3: `AccountService` uygula**

`export()` içindeki TableMap döngüsünden sonra:

```php
$tables['pushSubscriptions'] = array_map(
    static fn (array $row): array => [
        'endpoint' => (string) $row['endpoint'],
        'hour' => (int) $row['hour'],
        'examDate' => $row['exam_date'] !== null ? (string) $row['exam_date'] : null,
        'lastSentOn' => $row['last_sent_on'] !== null ? (string) $row['last_sent_on'] : null,
        'createdAt' => self::iso((string) $row['created_at']),
    ],
    $this->database->fetchAll(
        'SELECT `endpoint`, `hour`, `exam_date`, `last_sent_on`, `created_at`'
        . ' FROM `push_subscriptions` WHERE `user_id` = ? ORDER BY `created_at`',
        [$userId],
    ),
);
```

`formatVersion` 3 yap. `delete()` içinde `sessions` silmeden önce:

```php
$this->database->execute(
    'DELETE FROM `push_subscriptions` WHERE `user_id` = ?',
    [$userId],
);
```

- [ ] **Step 4: KVKK metnini güncelle**

`PrivacyPage.tsx`:

- Comment: "Settings → Güvenlik".
- "Alıcılar ve yurt dışı aktarım" body:
  ```
  'Veriler Türkiye’deki Natro sunucularında (İstanbul) barındırılır. Barındırma dışında verilerin paylaşıldığı bir reklam ağı, analitik hizmeti veya üçüncü taraf izleme aracı yoktur.',
  'Günlük geri sayım bildirimini açarsan, cihazının tarayıcısının ürettiği bildirim abonelik adresi Google (Chrome/Android), Apple (Safari/iPhone), Mozilla (Firefox) veya Microsoft (Edge) push servisine iletilir. Bildirim metni, sınav adı ve tarihi bu servislere gönderilmez; yalnızca boş bir "bildirim göster" isteği gider. Bu teknik veri yurt dışındaki push servislerine aktarılır.',
  'Bildirimi kapatırsan abonelik adresi silinir; push servisi yalnızca teknik iletim için kullanılır.',
  ```
- "Hakların" body: "Ayarlar → Güvenlik bölümünden indirebilirsin... yine aynı bölümden..."
- "Değişiklikler": "Son güncelleme: 5 Aralık 2026."
- `api/config.example.php` `privacy_version` default `2026-12-05`.

- [ ] **Step 5: İstemci testini güncelle**

`account.test.tsx` gizlilik testinde:
```ts
expect(await screen.findByText(/push servisine iletilir/)).toBeInTheDocument();
expect(screen.getByText(/Ayarlar → Güvenlik/)).toBeInTheDocument();
```

- [ ] **Step 6: Testleri çalıştır**

Run: `npm run test:run -- src/features/account/account.test.tsx`
Expected: PASS.
Run: `api/vendor/bin/phpunit --filter AccountTest` (PHP varsa) / CI.

- [ ] **Step 7: Commit**

```bash
git add api/src/Account/AccountService.php api/config.example.php src/features/account/PrivacyPage.tsx api/tests src/features/account/account.test.tsx
git commit -m "feat: include push data in account export and privacy notice"
```

---

### Task 5: İstemci ayarları, mesaj ve push yardımcıları

**Files:**
- Modify: `src/domain/types.ts`
- Modify: `src/db/repositories.ts`
- Modify: `src/db/backup.ts`
- Modify: `src/db/backup.test.ts`
- Create: `src/features/notifications/message.ts` + test
- Create: `src/features/notifications/notifyConfig.ts` + test
- Create: `src/features/notifications/push.ts` + test

**Interfaces:**
- `AppSettings` + `notifyDailyEnabled: boolean`, `notifyDailyHour: number`.
- `buildDailyMessage(config: {examName:string; examDate:string} | null, now: Date): {title:string; body:string}`
- `istanbulDateKey(now: Date): string`
- `daysUntilExam(examDate: string, now: Date): number | null`
- `NotifyConfig { userId: string; examName: string; examDate: string; updatedAt: string }`
- `readNotifyConfig()`, `writeNotifyConfig(config)`, `clearNotifyConfig()`
- `PushConfig { enabled: boolean; publicKey: string | null; timezone: string }`
- `fetchPushConfig()`, `pushSupport()`, `subscribePush(publicKey)`, `getPushSubscription()`, `unsubscribePush()`, `registerPushSubscription(input)`, `unregisterPushSubscription(input)`, `previewPushNotification(config)`
- `NOTIFY_DB_NAME = 'zirve-notify'`, `NOTIFY_STORE = 'config'`, `NOTIFY_KEY = 'exam'`

- [ ] **Step 1: Ayar alanlarını ve yedek şemasını ekle**

`src/domain/types.ts` `AppSettings` içine:

```ts
  /** Cihaz ayarı: günlük geri sayım bildirimi açık mı. */
  notifyDailyEnabled: boolean;
  /** Cihaz ayarı: bildirim saati, 0-23 (Europe/Istanbul). */
  notifyDailyHour: number;
```

`DEFAULT_SETTINGS`:

```ts
  notifyDailyEnabled: false,
  notifyDailyHour: 20,
```

`SETTING_VALUE_SCHEMAS`:

```ts
  notifyDailyEnabled: z.boolean(),
  notifyDailyHour: z.number().int().min(0).max(23),
```

`importBackup` içinde `db.settings.bulkPut(restored.settings);` sonrasına:

```ts
      // Bildirim anahtarı cihaz ayarıdır; başka cihazdan gelen yedek
      // kendiliğinden abonelik açmasın.
      await db.settings.delete('notifyDailyEnabled');
```

`backup.test.ts`'e:

```ts
test('yedekten gelen bildirim anahtarı kapalıya zorlanır', async () => {
  await patchSettings({ notifyDailyEnabled: true });
  const exported = await exportBackup();

  await resetDb();
  await importBackup(new File([exported], 'bildirim.zip'));

  expect((await getSettings()).notifyDailyEnabled).toBe(false);
});
```

- [ ] **Step 2: `message.ts` testini yaz**

```ts
test('TSİ gece yarısı sınırını kullanır', () => {
  expect(istanbulDateKey(new Date('2026-12-05T20:59:00Z'))).toBe('2026-12-05');
  expect(istanbulDateKey(new Date('2026-12-05T21:00:00Z'))).toBe('2026-12-06');
});

test('gün farkını ve metni üretir', () => {
  const now = new Date('2026-12-05T17:00:00Z');
  expect(daysUntilExam('2027-06-19', now)).toBe(196);
  expect(buildDailyMessage({ examName: 'YKS 2027', examDate: '2027-06-19' }, now))
    .toEqual({
      title: 'Zirve',
      body: 'YKS 2027 için 196 gün kaldı. Bugünkü planına bir göz at.',
    });
  expect(buildDailyMessage({ examName: 'YKS 2027', examDate: '2026-12-05' }, now).title)
    .toBe('Bugün sınav günü. Başarılar!');
  expect(buildDailyMessage({ examName: 'YKS 2027', examDate: '2026-12-04' }, now).body)
    .toBe('Sınav tarihi geçmiş görünüyor; Ayarlar\'dan güncelle.');
  expect(buildDailyMessage(null, now).title).toBe('YKS geri sayımı');
});
```

- [ ] **Step 3: `message.ts` uygula**

```ts
export interface DailyMessage {
  title: string;
  body: string;
}

const ISTANBUL = 'Europe/Istanbul';

export function istanbulDateKey(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ISTANBUL,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function daysUntilExam(examDate: string, now: Date): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(examDate);
  if (!match) return null;

  const today = istanbulDateKey(now).split('-').map(Number);
  const target = [Number(match[1]), Number(match[2]), Number(match[3])];
  const todayUtc = Date.UTC(today[0], today[1] - 1, today[2]);
  const targetUtc = Date.UTC(target[0], target[1] - 1, target[2]);

  if (!Number.isFinite(todayUtc) || !Number.isFinite(targetUtc)) return null;

  return Math.round((targetUtc - todayUtc) / 86_400_000);
}

export function buildDailyMessage(
  config: { examName: string; examDate: string } | null,
  now: Date,
): DailyMessage {
  if (!config) {
    return {
      title: 'YKS geri sayımı',
      body: 'Sınav tarihini Ayarlar’dan güncelle.',
    };
  }

  const days = daysUntilExam(config.examDate, now);

  if (days === null) {
    return {
      title: 'YKS geri sayımı',
      body: 'Sınav tarihini Ayarlar’dan güncelle.',
    };
  }
  if (days === 0) {
    return { title: 'Bugün sınav günü. Başarılar!', body: config.examName };
  }
  if (days < 0) {
    return {
      title: 'YKS geri sayımı',
      body: 'Sınav tarihi geçmiş görünüyor; Ayarlar’dan güncelle.',
    };
  }

  return {
    title: 'Zirve',
    body: `${config.examName} için ${days} gün kaldı. Bugünkü planına bir göz at.`,
  };
}
```

- [ ] **Step 4: `notifyConfig.ts` testini ve uygulamasını yaz**

Test `fake-indexeddb` ile: `writeNotifyConfig` → `readNotifyConfig` aynı kaydı döndürür; `clearNotifyConfig` sonrası `null`. `beforeEach` içinde `indexedDB.deleteDatabase(NOTIFY_DB_NAME)`.

Uygulama:

```ts
export const NOTIFY_DB_NAME = 'zirve-notify';
export const NOTIFY_STORE = 'config';
export const NOTIFY_KEY = 'exam';

export interface NotifyConfig {
  userId: string;
  examName: string;
  examDate: string;
  updatedAt: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NOTIFY_DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(NOTIFY_STORE, { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readNotifyConfig(): Promise<NotifyConfig | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(NOTIFY_STORE, 'readonly')
      .objectStore(NOTIFY_STORE).get(NOTIFY_KEY);
    request.onsuccess = () => {
      const row = request.result as { value?: NotifyConfig } | undefined;
      resolve(row?.value ?? null);
    };
    request.onerror = () => reject(request.error);
  });
}

export async function writeNotifyConfig(value: NotifyConfig): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const request = db.transaction(NOTIFY_STORE, 'readwrite')
      .objectStore(NOTIFY_STORE).put({ key: NOTIFY_KEY, value });
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

export async function clearNotifyConfig(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const request = db.transaction(NOTIFY_STORE, 'readwrite')
      .objectStore(NOTIFY_STORE).delete(NOTIFY_KEY);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}
```

- [ ] **Step 5: `push.ts` testini yaz**

Testlerde `navigator.serviceWorker` ve `window.Notification` stub'lanır; `installMockApi` ile:

- `GET /api/notifications/config` → `{enabled:true, publicKey:'B...', timezone:'Europe/Istanbul'}`.
- `POST /api/notifications/subscribe` → `{ok:true}`; çağrı gövdesi `{endpoint, hour, examDate}` ve `X-CSRF-Token`.
- `POST /api/notifications/unsubscribe` → `{ok:true}`.
- `pushSupport()` iOS + standalone değil → `'ios-install'`; `Notification` yok → `'unsupported'`; izin `denied` → `'permission-denied'`; aksi `'ok'`.
- `subscribePush(publicKey)` `pushManager.subscribe` çağrısında `userVisibleOnly: true` ve `applicationServerKey` Uint8Array.
- `fetchPushConfig` network error → `ApiError` (test `toThrow`).
- `previewPushNotification` `registration.showNotification` çağırır.

- [ ] **Step 6: `push.ts` uygula**

```ts
export interface PushConfig {
  enabled: boolean;
  publicKey: string | null;
  timezone: string;
}

export type PushSupport =
  | 'ok'
  | 'unsupported'
  | 'ios-install'
  | 'permission-denied';

export function urlBase64ToUint8Array(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/')
    .padEnd(Math.ceil(value.length / 4) * 4, '=');
  const raw = atob(padded);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

export function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function pushSupport(): PushSupport {
  if (!('Notification' in window) || !('serviceWorker' in navigator)
      || !('PushManager' in window)) {
    return isIos() && !isStandalone() ? 'ios-install' : 'unsupported';
  }
  if (isIos() && !isStandalone()) return 'ios-install';
  if (Notification.permission === 'denied') return 'permission-denied';
  return 'ok';
}

export async function fetchPushConfig(): Promise<PushConfig> {
  return api.get<PushConfig>('/api/notifications/config');
}

async function registration(): Promise<ServiceWorkerRegistration> {
  return navigator.serviceWorker.ready;
}

export async function getPushSubscription(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  return (await registration()).pushManager.getSubscription();
}

export async function subscribePush(publicKey: string): Promise<PushSubscription> {
  const reg = await registration();
  const existing = await reg.pushManager.getSubscription();
  if (existing) return existing;

  return reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(publicKey),
  });
}

export async function unsubscribePush(): Promise<boolean> {
  const subscription = await getPushSubscription();
  if (!subscription) return true;
  return subscription.unsubscribe();
}

export async function registerPushSubscription(input: {
  endpoint: string;
  hour: number;
  examDate: string;
  csrfToken?: string;
}): Promise<void> {
  await api.post('/api/notifications/subscribe', {
    endpoint: input.endpoint,
    hour: input.hour,
    examDate: input.examDate,
  }, input.csrfToken);
}

export async function unregisterPushSubscription(input: {
  endpoint: string;
  csrfToken?: string;
}): Promise<void> {
  await api.post('/api/notifications/unsubscribe', {
    endpoint: input.endpoint,
  }, input.csrfToken);
}

export async function previewPushNotification(config: NotifyConfig | null): Promise<void> {
  const reg = await registration();
  const message = buildDailyMessage(config, new Date());
  await reg.showNotification(message.title, {
    body: message.body,
    icon: `${import.meta.env.BASE_URL}pwa-192x192.png`,
    tag: 'yks-daily-preview',
  });
}
```

Not: `previewPushNotification` için `buildDailyMessage` import edilir. `api` import edilir.

- [ ] **Step 7: Testleri çalıştır**

Run: `npm run test:run -- src/features/notifications src/db/backup.test.ts`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/domain/types.ts src/db/repositories.ts src/db/backup.ts src/db/backup.test.ts src/features/notifications
git commit -m "feat: add notification settings and push client helpers"
```

---

### Task 6: Bildirim ayarı, senkron ve yaşam döngüsü

**Files:**
- Create: `src/features/notifications/NotificationSettings.tsx` + test
- Create: `src/features/notifications/NotificationSync.tsx` + test
- Create: `src/features/notifications/NotificationSession.tsx` + test
- Modify: `src/App.tsx`
- Modify: `src/features/auth/AuthGate.tsx`

**Interfaces:**
- `NotificationSettings()` — Ayarlar → Bildirimler kartı.
- `NotificationSync()` — signed-in ağaçta; `useAppSettings` ve `useAuth`.
- `NotificationSession()` — `AuthProvider` altında; `signedOut`da `teardownPush()`.

- [ ] **Step 1: Bileşen testlerini yaz**

`NotificationSettings.test.tsx` örnekleri (sekme Task 8'de geleceği için bileşeni
doğrudan bir sağlayıcı sarmalayıcısıyla render et):

```tsx
function renderSettings() {
  return render(
    <AuthProvider initialAuth={{ status: 'signedIn', user: TEST_AUTH_USER, csrfToken: 'test-csrf-token' }}>
      <SettingsProvider>
        <NotificationSettings />
      </SettingsProvider>
    </AuthProvider>,
  );
}

test('varsayılan kapalıdır ve sunucu kapalıysa açıklama gösterir', async () => {
  installMockApi({
    'GET /api/notifications/config': { body: { enabled: false, publicKey: null, timezone: 'Europe/Istanbul' } },
  });
  renderSettings();

  expect(await screen.findByRole('checkbox', { name: 'Her gün sınav geri sayımı' }))
    .not.toBeChecked();
  expect(screen.getByText('Sunucuda bildirim yapılandırılmadı.')).toBeInTheDocument();
});

test('izin verilince abone olur ve ayarı açar', async () => {
  const mock = installMockApi({
    'GET /api/notifications/config': { body: { enabled: true, publicKey: 'B'.repeat(87), timezone: 'Europe/Istanbul' } },
    'POST /api/notifications/subscribe': { body: { ok: true } },
  });
  const push = installPushMock({ permission: 'granted' });

  renderSettings();
  await userEvent.click(await screen.findByRole('checkbox', { name: 'Her gün sınav geri sayımı' }));

  await waitFor(async () => {
    expect((await getSettings()).notifyDailyEnabled).toBe(true);
  });
  expect(push.subscribe).toHaveBeenCalled();
  expect(mock.callsTo('POST', '/api/notifications/subscribe')[0].body).toMatchObject({
    hour: 20,
    examDate: '2027-06-19',
  });
});
```

`installPushMock` test yardımcısını `src/test/pushMock.ts` içinde oluştur;
`navigator.serviceWorker.ready` ve `window.Notification` stub'larını yönetir.
`NotificationSettings` bileşeni `SettingsPage`'e Task 8'de bağlanır; Task 6'da
doğrudan render edilir.

`NotificationSync.test.tsx`:

```tsx
test('açık ayarda aboneliği ve sunucu kaydını tazeler', async () => {
  await seedOnboarded(CURRICULUM, {
    notifyDailyEnabled: true,
    notifyDailyHour: 20,
  });
  const mock = installMockApi({
    'GET /api/notifications/config': { body: { enabled: true, publicKey: 'B'.repeat(87), timezone: 'Europe/Istanbul' } },
    'POST /api/notifications/subscribe': { body: { ok: true } },
  });
  installPushMock({ permission: 'granted', existing: false });

  renderApp('/ayarlar');

  await waitFor(() => {
    expect(mock.callsTo('POST', '/api/notifications/subscribe')).toHaveLength(1);
  });
});

test('sınav tarihi değişince 2 sn sonra sunucuya yazar', async () => {
  vi.useFakeTimers();
  // ... enabled + granted + mounted; patchSettings({ examDate: '2027-06-20' });
  await vi.advanceTimersByTimeAsync(2000);
  expect(mock.callsTo('POST', '/api/notifications/subscribe').at(-1)?.body)
    .toMatchObject({ examDate: '2027-06-20' });
});

test('izin düşünce ayarı kapatır ve aboneliği kaldırır', async () => {
  // enabled + seedOnboarded; installPushMock({ permission: 'denied' });
  // NotificationSync permission'ı görünce updateSettings({ notifyDailyEnabled: false })
  // ve unsubscribePush çağırır.
});
```

`NotificationSession.test.tsx`:

```tsx
test('çıkışta aboneliği ve zirve-notify kaydını temizler', async () => {
  // AuthProvider initialAuth signedIn; render <NotificationSession />;
  // rerender signedOut; expect unsubscribe + clearNotifyConfig.
});
```

- [ ] **Step 2: `NotificationSettings` uygula**

Kart yapısı:

```tsx
<Card className="space-y-5">
  <div className="space-y-1">
    <h2 className="text-base font-semibold">Bildirimler</h2>
    <p className="text-sm text-muted">
      Her gün sınava kalan günü gösteren bir bildirim al.
    </p>
  </div>

  <label className="flex min-h-11 items-center gap-3 ...">
    <input
      type="checkbox"
      checked={settings.notifyDailyEnabled}
      disabled={busy || support !== 'ok' || serverState !== 'ready'}
      onChange={(event) => void toggle(event.target.checked)}
    />
    <span>Her gün sınav geri sayımı</span>
  </label>

  <Field label="Bildirim saati" htmlFor="bildirim-saati">
    <select id="bildirim-saati" value={settings.notifyDailyHour} ...>
      {Array.from({ length: 24 }, (_, hour) => (
        <option key={hour} value={hour}>{String(hour).padStart(2, '0')}:00</option>
      ))}
    </select>
  </Field>

  <p className="text-sm text-muted">{statusText}</p>
  {settings.notifyDailyEnabled ? (
    <Button variant="secondary" onClick={() => void preview()}>
      Örnek bildirim göster
    </Button>
  ) : null}
</Card>
```

`toggle` sırası: `Notification.requestPermission()` → granted değilse dur;
`navigator.serviceWorker.ready` → `subscribePush(publicKey)`; `writeNotifyConfig`
(service worker hemen doğru metni görsün); `registerPushSubscription`
(`examDate: settings.examDate.slice(0, 10)`); `updateSettings`. Hata olursa
`setError` ve anahtar kapalı. Kapatmada
`unsubscribePush` + `unregisterPushSubscription` best-effort + `clearNotifyConfig`
+ `updateSettings(false)`.

Durum metinleri:
- `unsupported`: "Bu tarayıcı bildirimi desteklemiyor."
- `ios-install`: "iPhone'da bildirim için önce Paylaş → Ana Ekrana Ekle."
- `permission-denied`: "Bildirim izni tarayıcı ayarlarından kapatılmış."
- `server-disabled`: "Sunucuda bildirim yapılandırılmadı."
- `error`: "Bildirim durumu kontrol edilemedi." + "Tekrar dene" düğmesi.
- `ok/on`: "Bildirimler açık. Her gün 20:00'de bu cihaza gelir." (saat dinamik; "TSİ" yok)

- [ ] **Step 3: `NotificationSync` uygula**

Bileşen üç effect'ten oluşur; her birinin bağımlılıkları ayrıdır:

1. **Config yükleme** — `[status, retryKey]`: `fetchPushConfig()`; başarılıysa
   `config` state'ine yaz, `online` olayında tekrar dene. Hata config'i `null`
   bırakır; ayarı kapatmaz.
2. **Abonelik güvence** — `[loading, status, user?.id, config, notifyDailyEnabled,
   csrfToken, updateSettings, retryKey]`:
   - `readNotifyConfig()`; kayıt varsa ve `userId` farklıysa `teardownPush()`.
   - `notifyDailyEnabled === false` ise mevcut abonelik varsa `teardownPush()`.
   - `true` ise: `pushSupport() !== 'ok'` olduğunda bir kez
     `updateSettings({ notifyDailyEnabled: false })` + `teardownPush()` (ref ile
     tekrarı engelle); `config.enabled && publicKey` varsa
     `subscribePush(publicKey)` → `writeNotifyConfig(...)` →
     `registerPushSubscription({ endpoint, hour, examDate, csrfToken })`.
3. **Ayar değişikliği upsert** — `[examName, examDate, notifyDailyHour,
   notifyDailyEnabled, config, status, user?.id, csrfToken]`: 2 sn
   `setTimeout`; süre dolunca mevcut aboneliği al, `writeNotifyConfig` ve
   `registerPushSubscription` ile sunucuyu güncelle. Abonelik yoksa hiçbir şey
   yapma (güvence effect'i oluşturur). Hata `retryKey`'i artırır. İlk mount'ta
   çalışmasın: önceki değerleri `useRef` ile tut, yalnızca gerçek değişimde
   zamanlayıcı kur.

Not: `settings` nesnesinin tamamına bağımlılık verme; yukarıdaki alanları kullan.
`updateSettings` kimliği sabittir. İzin kaybı dışında `updateSettings` çağırma.
Sunucuya ve `zirve-notify` kaydına sınav tarihini **`settings.examDate.slice(0, 10)`**
olarak yaz; eski kayıtlarda tam ISO zaman damgası olabilir ve PHP tarafı `Y-m-d`
doğrular.

- [ ] **Step 4: `NotificationSession` uygula ve `App`'e ekle**

`App.tsx`:

```tsx
<AuthProvider>
  <NotificationSession />
  <AuthGate />
</AuthProvider>
```

`NotificationSession`:

```tsx
export function NotificationSession() {
  const { status, user } = useAuth();
  const userId = user?.id ?? null;

  useEffect(() => {
    if (status === 'signedOut') {
      void teardownPush();
    }
  }, [status, userId]);

  return null;
}
```

`teardownPush()` `push.ts` içinde:

```ts
export async function teardownPush(): Promise<void> {
  await unsubscribePush().catch(() => undefined);
  await clearNotifyConfig().catch(() => undefined);
}
```

- [ ] **Step 5: `AuthGate`'e `NotificationSync` ekle**

`SettingsProvider` içine, `AppShell`'in üstüne:

```tsx
<SettingsProvider>
  <NotificationSync />
  <AppShell>
    <AppRoutes />
  </AppShell>
</SettingsProvider>
```

- [ ] **Step 6: Testleri çalıştır**

Run: `npm run test:run -- src/features/notifications`
Expected: PASS.
Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/features/notifications src/App.tsx src/features/auth/AuthGate.tsx
git commit -m "feat: add notification settings and subscription lifecycle"
```

---

### Task 7: Service worker push handler ve build

**Files:**
- Create: `public/push-sw.js`
- Modify: `vite.config.ts`
- Create: `src/features/notifications/pushSw.test.ts`
- Modify: `tests/e2e/pwa.spec.ts`

**Interfaces:**
- `self.ZirvePush = { istanbulDateKey, daysUntilExam, buildDailyMessage }` (test/service seam)
- Push event: her durumda `showNotification`.
- Click event: `clients.matchAll` + `focus()` veya `openWindow(self.registration.scope)`.

- [ ] **Step 1: VM testini yaz**

`src/features/notifications/pushSw.test.ts` (`// @vitest-environment node`):

```ts
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, test } from 'vitest';

function load(): {
  istanbulDateKey: (now: Date) => string;
  daysUntilExam: (date: string, now: Date) => number | null;
  buildDailyMessage: (config: unknown, now: Date) => { title: string; body: string };
} {
  const listeners: Record<string, (event: unknown) => void> = {};
  const sandbox = {
    self: {
      addEventListener: (name: string, fn: (event: unknown) => void) => {
        listeners[name] = fn;
      },
      registration: { scope: 'https://zirveacademy.com/' },
      clients: { matchAll: async () => [] },
    },
    console,
    Date,
    Intl,
    indexedDB: { open: () => { throw new Error('testte IDB kullanılmaz'); } },
  };
  runInNewContext(readFileSync('public/push-sw.js', 'utf8'), sandbox);
  return (sandbox.self as unknown as { ZirvePush: ReturnType<typeof load> }).ZirvePush;
}

test('TSİ sınırı ve metin service worker tarafında da aynı', () => {
  const api = load();
  const now = new Date('2026-12-05T17:00:00Z');

  expect(api.istanbulDateKey(now)).toBe('2026-12-05');
  expect(api.daysUntilExam('2027-06-19', now)).toBe(196);
  expect(api.buildDailyMessage({ examName: 'YKS 2027', examDate: '2027-06-19' }, now))
    .toEqual({ title: 'Zirve', body: 'YKS 2027 için 196 gün kaldı. Bugünkü planına bir göz at.' });
});
```

- [ ] **Step 2: Testin kırmızı olduğunu gör**

Run: `npm run test:run -- src/features/notifications/pushSw.test.ts`
Expected: FAIL — dosya yok.

- [ ] **Step 3: `public/push-sw.js` uygula**

Dosya klasik SW betiğidir; TypeScript değil. İçinde:

- `const NOTIFY_DB_NAME = 'zirve-notify'; const NOTIFY_STORE = 'config'; const NOTIFY_KEY = 'exam';`
- `readNotifyConfig()`: IndexedDB open/get, hata → `null`.
- `istanbulDateKey(now)`, `daysUntilExam(examDate, now)`, `buildDailyMessage(config, now)` — `message.ts` ile aynı kurallar.
- `self.ZirvePush = { istanbulDateKey, daysUntilExam, buildDailyMessage };`
- `self.addEventListener('push', (event) => { event.waitUntil(handlePush()); });`
- `handlePush()`:
  ```js
  let config = null;
  try { config = await readNotifyConfig(); } catch {}
  const message = buildDailyMessage(config, new Date());
  try {
    await self.registration.showNotification(message.title, {
      body: message.body,
      icon: new URL('pwa-192x192.png', self.registration.scope).href,
      tag: 'yks-daily',
      data: { url: self.registration.scope },
    });
  } catch {
    await self.registration.showNotification('YKS geri sayımı', {
      body: 'Sınava kalan günü görmek için uygulamayı aç.',
      tag: 'yks-daily',
      data: { url: self.registration.scope },
    });
  }
  ```
- `notificationclick`:
  ```js
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const target = windows.find((client) => client.url.startsWith(self.registration.scope));
    if (target) { await target.focus(); return; }
    await self.clients.openWindow(self.registration.scope);
  })());
  ```
- Yorum: "Bu dosya kasıtlı olarak src dışında; generateSW çıktısına importScripts ile eklenir. Gün/metin kuralları message.ts ile aynı tutulmalı."

- [ ] **Step 4: `vite.config.ts` importScripts ekle**

`workbox` bloğuna:

```ts
          importScripts: ['push-sw.js'],
```

- [ ] **Step 5: Build ve SW içeriğini doğrula**

Run: `npm run build`
Expected: PASS.
Run:
```bash
node -e "const fs=require('fs');const s=fs.readFileSync('dist/sw.js','utf8');if(!s.includes('push-sw.js')){console.error('push-sw.js import edilmedi');process.exit(1)};console.log('push-sw.js import edildi')"
```
Expected: `push-sw.js import edildi`.

- [ ] **Step 6: PWA e2e'ye varlık kontrolü ekle**

`tests/e2e/pwa.spec.ts` ilk testin başına:

```ts
    const pushSw = await page.evaluate(() => fetch('/push-sw.js').then((r) => r.status));
    expect(pushSw).toBe(200);
```

Run: `npm run test:e2e -- tests/e2e/pwa.spec.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add public/push-sw.js vite.config.ts src/features/notifications/pushSw.test.ts tests/e2e/pwa.spec.ts
git commit -m "feat: handle push events in the service worker"
```

---

### Task 8: Ayarlar sekmeleri ve hesap panelinin bölünmesi

**Files:**
- Modify: `src/features/settings/SettingsPage.tsx`
- Create: `src/features/account/AccountIdentityCard.tsx`
- Create: `src/features/account/AccountSessionCard.tsx`
- Create: `src/features/account/AccountSecurityPanel.tsx`
- Create: `src/features/account/LegacyTransferSection.tsx`
- Delete: `src/features/account/AccountPanel.tsx`
- Create: `src/test/settingsTab.ts`
- Create: `src/features/settings/SettingsTabs.test.tsx`
- Modify: `src/features/settings/settings.test.tsx`
- Modify: `src/features/account/account.test.tsx`

**Interfaces:**
- `openSettingsTab(label: string): Promise<void>` test yardımcısı.
- Tab id'leri: `hesap`, `guvenlik`, `sinav`, `bildirimler`, `veriler`, `uygulama`; etiketler: `Hesap`, `Güvenlik`, `Sınav`, `Bildirimler`, `Veriler`, `Uygulama`.

- [ ] **Step 1: Sekme testini yaz**

`src/test/settingsTab.ts`:

```ts
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

export async function openSettingsTab(label: string): Promise<void> {
  await userEvent.click(await screen.findByRole('tab', { name: label }));
}
```

`SettingsTabs.test.tsx`:

```tsx
test('altı sekme vardır ve varsayılan Hesap açıktır', async () => {
  renderApp('/ayarlar');

  for (const label of ['Hesap', 'Güvenlik', 'Sınav', 'Bildirimler', 'Veriler', 'Uygulama']) {
    expect(await screen.findByRole('tab', { name: label })).toBeInTheDocument();
  }

  expect(screen.getByRole('tab', { name: 'Hesap' })).toHaveAttribute('aria-selected', 'true');
  expect(await screen.findByLabelText('Ad soyad')).toBeInTheDocument();
  expect(screen.queryByLabelText('Sınav tarihi')).not.toBeInTheDocument();
});

test('sekmeye tıklayınca yalnızca ilgili panel görünür', async () => {
  renderApp('/ayarlar');
  await openSettingsTab('Sınav');

  expect(await screen.findByLabelText('Sınav tarihi')).toBeInTheDocument();
  expect(screen.queryByLabelText('Ad soyad')).not.toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Sınav' })).toHaveAttribute('aria-selected', 'true');
});

test('klavye oku sekmeyi değiştirir', async () => {
  renderApp('/ayarlar');
  const hesap = await screen.findByRole('tab', { name: 'Hesap' });
  hesap.focus();
  await userEvent.keyboard('{ArrowRight}');

  expect(screen.getByRole('tab', { name: 'Güvenlik' })).toHaveAttribute('aria-selected', 'true');
});
```

- [ ] **Step 2: Testin kırmızı olduğunu gör**

Run: `npm run test:run -- src/features/settings/SettingsTabs.test.tsx`
Expected: FAIL — sekmeler yok.

- [ ] **Step 3: `AccountPanel`'i parçalara ayır**

- `AccountIdentityCard.tsx`: `AccountPanel`'in ilk `Card`'ı (Hesap, görünen ad, e-posta, kaydet). `${inputClass}`, `StatusMessage`, `messageClass`, `useAuth`, `api`, `refresh` aynen taşınır.
- `AccountSessionCard.tsx`: `Oturum` kartı (çıkış).
- `AccountSecurityPanel.tsx`: `Şifre değiştir` + `Veriler ve gizlilik` + `DeleteAccountModal`; `currentPassword/newPassword/repeatPassword`, `exportBusy`, `deleteOpen`, `dataMessage`, `passwordMessage` state'leri buraya taşınır.
- `LegacyTransferSection.tsx`: `AccountPanel.tsx` satır 351–548 arasındaki `LegacyTransferSection` fonksiyonu ve yardımcıları; `export function LegacyTransferSection`.
- `AccountPanel.tsx` silinir; başka import yok (kontrol: `rg "AccountPanel" src`).

- [ ] **Step 4: `SettingsPage`'i sekmelere bağla**

`SettingsPage` içinde:

```tsx
const TABS = [
  { id: 'hesap', label: 'Hesap' },
  { id: 'guvenlik', label: 'Güvenlik' },
  { id: 'sinav', label: 'Sınav' },
  { id: 'bildirimler', label: 'Bildirimler' },
  { id: 'veriler', label: 'Veriler' },
  { id: 'uygulama', label: 'Uygulama' },
] as const;

const [tab, setTab] = useState<(typeof TABS)[number]['id']>('hesap');
```

`<Tabs tabs={...} value={tab} onChange={...} />`; her `content`:

- Hesap: Profil kartı + `<AccountIdentityCard />` + `<AccountSessionCard />`.
- Güvenlik: `<AccountSecurityPanel />`.
- Sınav: Sınav kartı + Denemeler kartı + `<SubjectVisibility />`.
- Bildirimler: `<NotificationSettings />`.
- Veriler: `<BackupPanel>` (lazy) + `<LocalDataResetPanel />` + `<StoragePanel refreshKey>` + `<SyncStatus />` + `<LegacyTransferSection userId={user.id} />`.
  - `user` için `useAuth()`; `user` yoksa `LegacyTransferSection` render etme (AuthGate zaten signed-in).
- Uygulama: Görünüm kartı + `<AccentPicker />` + `<InstallGuide />`.

`SettingsPage` başlık açıklaması: "Hesabını, sınavını, bildirimlerini ve uygulama verilerini yönet."

- [ ] **Step 5: Mevcut testleri sekmelere göre güncelle**

`settings.test.tsx`:
- Vurgu rengi / özel renk → `await openSettingsTab('Uygulama')`.
- Profil adı → `Hesap` (varsayılan, gerek yok).
- Sınav tarihi / AYT / geometri / ders görünürlüğü → `Sınav`.
- Sorun giderme → `Veriler`.

`account.test.tsx`:
- Görünen ad, oturum → `Hesap`.
- Şifre, veri indirme, hesap silme, gizlilik linki → `Güvenlik`.
- Eski veriler, senkron durumu → `Veriler`.

Her `renderApp('/ayarlar')` sonrası ilgili `openSettingsTab` çağrısını ekle. Testlerde `findBy...` kullanılıyorsa sekme açıldıktan sonra çağır.

- [ ] **Step 6: Testleri çalıştır**

Run: `npm run test:run -- src/features/settings src/features/account`
Expected: PASS.
Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/features/settings src/features/account src/test/settingsTab.ts
git commit -m "feat: split settings into tabs"
```

---

### Task 9: Dokümantasyon, deploy ve tam doğrulama

**Files:**
- Modify: `README.md`
- Modify: `PROGRESS.md`
- Modify: `docs/LIVE-BETA.md`
- Modify: `docs/SECURITY-CHECKLIST.md`

- [ ] **Step 1: README'ye VAPID ve cron ekle**

`README.md` cron bölümüne:

```bash
# VAPID anahtarı (bir kez, public_html dışında)
openssl ecparam -genkey -name prime256v1 -noout \
  -out /home/u2964068/kocluk-vapid.pem
chmod 600 /home/u2964068/kocluk-vapid.pem

# Saatlik bildirim cron'u (cPanel, :05)
5 * * * * KOCLUK_CONFIG=/home/u2964068/kocluk-config.php \
  /usr/local/bin/php /home/u2964068/public_html/api/bin/notifications.php \
  >> /home/u2964068/kocluk-backups/notifications.log 2>&1
```

Config'e `push.private_key_file` ve `push.subject` eklendiğini yaz. `privacy_version` 2026-12-05.

- [ ] **Step 2: PROGRESS.md oturum kaydı**

Kısa kayıt: günlük geri sayım push'u, ayar sekmeleri, KVKK güncellemesi, TTL gece yarısı, test durumu, deploy sırası.

- [ ] **Step 3: LIVE-BETA ve SECURITY-CHECKLIST**

- LIVE-BETA: bildirimin varsayılan kapalı olduğu, iPhone'da ana ekrana ekleme gerektiği, saat seçimi.
- SECURITY-CHECKLIST: VAPID private key 0600/public_html dışı; endpoint allowlist; push payload'sız; cron logunda kişisel veri yok.

- [ ] **Step 4: Tam doğrulama**

Run:
```bash
npm run typecheck
npm run test:run
npm run build
npm run test:e2e -- tests/e2e/pwa.spec.ts tests/e2e/auth-sync.spec.ts
```
Expected: tümü PASS.

Run (PHP varsa):
```bash
api/vendor/bin/phpunit
```
Expected: PASS. PHP yoksa CI'ya bırakıldığını PROGRESS'e yaz.

- [ ] **Step 5: Build çıktısını ve diff'i kontrol et**

Run:
```bash
git status --short
git diff --stat
```
Expected: `dist/` değişiklikleri görünür; başka beklenmeyen dosya yok.

- [ ] **Step 6: Commit**

```bash
git add README.md PROGRESS.md docs/LIVE-BETA.md docs/SECURITY-CHECKLIST.md dist
git commit -m "docs: document push setup and daily reminders"
```

---

## Self-Review

- **Spec coverage:** Bildirim anahtarı/saat, TSİ arka plan, payload'sız push, TTL gece yarısı, topic, cron, VAPID, endpoint allowlist, KVKK, export/delete, sekmeler, yaşam döngüsü, yedek zorlaması, testler — her biri bir göreve bağlandı.
- **Type consistency:** `PushSubscriptionService` metotları Task 2 ve Task 3'te aynı; `PushSender`/`PushSendResult` Task 3; `NotifyConfig` Task 5 ve SW; `NotificationSettings`/`NotificationSync` Task 6.
- **Review Focus tests:** 1 → Task 6 config error testi; 2 → Task 3 `PushTtlTest` + `PushSchedulerTest`; 3 → Task 6 `NotificationSession`/`NotificationSync` + Task 4 export/delete; 4 → Task 6 iOS/izin testleri; 5 → Task 8 sekme testleri.
- **Proportion:** Plan, spec'in kararlarını ve testlerini taşır; gövde kodu yalnızca algoritma/şema için verildi.
- **Bilinen sınır:** Gerçek push teslimi yerelde otomatik test edilemez; deploy sonrası Android + kurulu iPhone'da manuel doğrulama gerekir.
