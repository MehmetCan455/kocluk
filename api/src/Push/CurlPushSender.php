<?php

declare(strict_types=1);

namespace Kocluk\Api\Push;

use Closure;
use DateTimeImmutable;

/**
 * cURL implementation of a payload-less Web Push request.
 *
 * The request has no body and no Content-Encoding: the service worker builds
 * the text from its local exam date. TTL expires at the next Europe/Istanbul
 * midnight so a D-day notification cannot arrive on D+1, and the Topic header
 * collapses any older pending message for the same device.
 */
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
