<?php

declare(strict_types=1);

namespace Kocluk\Api\Push;

/**
 * Outcome of one Web Push request.
 *
 * success: the push service accepted the message (201/202).
 * gone: the subscription is permanently dead (403/404/410); delete the row.
 * status: the HTTP status code, or 0 when the request never completed.
 */
final class PushSendResult
{
    public function __construct(
        public readonly bool $success,
        public readonly bool $gone,
        public readonly int $status,
    ) {
    }
}
