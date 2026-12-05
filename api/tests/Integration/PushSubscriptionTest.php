<?php

declare(strict_types=1);

namespace Kocluk\Api\Tests\Integration;

use Kocluk\Api\App;
use Kocluk\Api\Http\Request;
use Kocluk\Api\Tests\Support\ApiTestCase;
use Kocluk\Api\Tests\Support\TestDatabase;

/**
 * GET /api/notifications/config and the subscribe/unsubscribe writes.
 *
 * The tests go through the real HTTP kernel: session and CSRF guards, the
 * allow-list, the upsert that keeps last_sent_on, and the disabled fallback
 * when the VAPID key file is missing.
 */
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
