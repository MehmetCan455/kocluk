<?php

declare(strict_types=1);

namespace Kocluk\Api\Push;

use Kocluk\Api\Support\ApiException;

/**
 * Validates a browser push endpoint before it is stored or contacted.
 *
 * The endpoint is a capability URL chosen by the client, so it must never be
 * treated as free text: only https on the known push services is accepted and
 * userinfo or a non-default port is rejected. That keeps the cron from issuing
 * requests to arbitrary hosts (SSRF).
 */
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
