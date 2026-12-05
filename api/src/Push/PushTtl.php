<?php

declare(strict_types=1);

namespace Kocluk\Api\Push;

use DateTimeImmutable;
use DateTimeZone;

/**
 * Time-to-live for a daily push.
 *
 * A notification is only valid for the day it was sent for, so the TTL is the
 * number of seconds left until the next Europe/Istanbul midnight, with a floor
 * of one second. Turkey has been permanently UTC+3 since 2016 (no DST), so the
 * boundary is fixed and the conversion is independent of the server timezone.
 */
final class PushTtl
{
    public static function secondsUntilIstanbulMidnight(DateTimeImmutable $now): int
    {
        $istanbul = $now->setTimezone(new DateTimeZone('Europe/Istanbul'));
        $midnight = $istanbul->setTime(0, 0)->modify('+1 day');

        return max(1, $midnight->getTimestamp() - $istanbul->getTimestamp());
    }
}
