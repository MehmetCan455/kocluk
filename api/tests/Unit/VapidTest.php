<?php

declare(strict_types=1);

namespace Kocluk\Api\Tests\Unit;

use DateTimeImmutable;
use Kocluk\Api\Push\Vapid;
use PHPUnit\Framework\TestCase;

final class VapidTest extends TestCase
{
    /** @var list<string> */
    private array $files = [];

    protected function tearDown(): void
    {
        foreach ($this->files as $file) {
            @unlink($file);
        }

        $this->files = [];
    }

    private function vapid(): Vapid
    {
        $pem = '';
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

    public function test_audience_omits_the_default_https_port(): void
    {
        $header = $this->vapid()->authorizationFor(
            'https://fcm.googleapis.com:443/wp/abc',
            new DateTimeImmutable('2026-12-05T12:00:00+00:00'),
        );

        [$jwt] = explode(',', substr($header, strlen('vapid t=')), 2);
        [, $p] = explode('.', $jwt);

        $claims = json_decode(Vapid::decodeBase64Url($p), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('https://fcm.googleapis.com', $claims['aud']);
    }
}
