<?php

declare(strict_types=1);

namespace Kocluk\Api\Tests\Unit;

use Kocluk\Api\Push\PushEndpoint;
use Kocluk\Api\Support\ApiException;
use PHPUnit\Framework\TestCase;

final class PushEndpointTest extends TestCase
{
    public function test_accepts_known_push_hosts_and_hashes_endpoint(): void
    {
        $endpoint = 'https://fcm.googleapis.com/wp/abc123';

        self::assertSame($endpoint, PushEndpoint::assertValid($endpoint));
        self::assertSame(hash('sha256', $endpoint), PushEndpoint::hash($endpoint));
    }

    public function test_accepts_windows_push_service_subdomain(): void
    {
        $endpoint = 'https://wns2-abc.notify.windows.com/wpush/v2/xyz';

        self::assertSame($endpoint, PushEndpoint::assertValid($endpoint));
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
}
