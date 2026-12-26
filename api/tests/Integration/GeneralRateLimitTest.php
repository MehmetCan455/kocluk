<?php

declare(strict_types=1);

namespace Kocluk\Api\Tests\Integration;

use Kocluk\Api\Db\Database;
use Kocluk\Api\Http\Request;
use Kocluk\Api\Support\Clock;
use Kocluk\Api\Tests\Support\ApiTestCase;
use Kocluk\Api\Tests\Support\TestDatabase;

/**
 * Design §7.3: a general 300 requests/hour/IP limit sits in front of ordinary
 * API routes. Sync and session checks have independent IP budgets. Health and public discovery are exempt so a probe still works
 * while the database is unavailable.
 */
final class GeneralRateLimitTest extends ApiTestCase
{
    public function test_general_ip_limit_blocks_the_301st_request_and_health_is_exempt(): void
    {
        $database = TestDatabase::database();
        $now = Clock::nowSql();

        for ($attempt = 0; $attempt < 299; $attempt++) {
            $database->execute(
                'INSERT INTO `rate_limits` (`bucket`, `ip`, `created_at`) VALUES (?, ?, ?)',
                ['general', '127.0.0.1', $now],
            );
        }

        $app = $this->app();

        $allowed = $app->handle(Request::create('GET', '/api/account/export'));
        self::assertSame(401, $allowed->status());
        self::assertSame(300, $this->generalRows($database));

        $blocked = $app->handle(Request::create('GET', '/api/account/export'));
        $payload = $this->payload($blocked);

        self::assertSame(429, $blocked->status());
        self::assertSame('rate_limited', $payload['error']['code']);
        self::assertNotSame('', (string) $blocked->header('Retry-After'));
        self::assertSame(300, $this->generalRows($database));

        // A full general budget must not prevent resuming an existing sync.
        foreach (['/api/auth/session', '/api/sync/pull'] as $path) {
            self::assertSame(401, $app->handle(Request::create('GET', $path))->status());
        }
        foreach (['sync-ip', 'session-ip'] as $bucket) {
            $row = $database->fetchOne('SELECT COUNT(*) AS n FROM rate_limits WHERE bucket = ?', [$bucket]);
            self::assertSame(1, (int) ($row['n'] ?? 0));
        }

        $health = $app->handle(Request::create('GET', '/api/health'));

        self::assertSame(200, $health->status());
        foreach (['/.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-authorization-server'] as $path) {
            self::assertSame(200, $app->handle(Request::create('GET', $path))->status());
        }
        self::assertSame(401, $app->handle(Request::create('POST', '/mcp'))->status());
        self::assertSame(429, $app->handle(Request::create('POST', '/mcp', ['Authorization'=>'Bearer invalid']))->status());
        self::assertSame(429, $app->handle(Request::create('POST', '/api/mcp/register'))->status());
        self::assertSame(300, $this->generalRows($database));
    }

    public function test_general_limit_is_scoped_by_ip(): void
    {
        $database = TestDatabase::database();
        $now = Clock::nowSql();

        for ($attempt = 0; $attempt < 300; $attempt++) {
            $database->execute(
                'INSERT INTO `rate_limits` (`bucket`, `ip`, `created_at`) VALUES (?, ?, ?)',
                ['general', '203.0.113.10', $now],
            );
        }

        $app = $this->app();
        $response = $app->handle(Request::create(
            'GET',
            '/api/account/export',
            [],
            '',
            [],
            '127.0.0.1',
        ));

        self::assertSame(401, $response->status());
    }

    private function generalRows(Database $database): int
    {
        $row = $database->fetchOne(
            'SELECT COUNT(*) AS `total` FROM `rate_limits` WHERE `bucket` = ?',
            ['general'],
        );

        return (int) ($row['total'] ?? 0);
    }
}
