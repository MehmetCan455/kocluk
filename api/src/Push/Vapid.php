<?php

declare(strict_types=1);

namespace Kocluk\Api\Push;

use DateTimeImmutable;
use RuntimeException;

/**
 * VAPID (RFC 8292) primitives for payload-less Web Push.
 *
 * The private key stays in a PEM file outside public_html; the public key is
 * derived from it at runtime and never stored separately. Every request gets
 * a short-lived ES256 JWT; the DER signature OpenSSL returns is converted to
 * the raw 64-byte r||s form that JOSE expects.
 */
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
        $port = $parts['port'] ?? null;

        // RFC 6454 serialises an origin without its default port; push
        // services compare aud against https://host.
        if ($port !== null && $port !== 443) {
            $audience .= ':' . $port;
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
        $der = '';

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
