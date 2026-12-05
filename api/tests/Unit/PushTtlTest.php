<?php

declare(strict_types=1);

namespace Kocluk\Api\Tests\Unit;

use DateTimeImmutable;
use Kocluk\Api\Push\PushTtl;
use PHPUnit\Framework\TestCase;

/**
 * A daily push must expire at the next Europe/Istanbul midnight, so a D-day
 * notification can never arrive on D+1. Turkey has been permanently UTC+3
 * since 2016 (no DST), so 21:00 UTC is midnight in Istanbul.
 */
final class PushTtlTest extends TestCase
{
    public function test_ttl_ends_at_next_istanbul_midnight(): void
    {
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
}
