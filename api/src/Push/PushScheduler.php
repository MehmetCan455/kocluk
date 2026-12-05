<?php

declare(strict_types=1);

namespace Kocluk\Api\Push;

use DateTimeImmutable;
use DateTimeZone;

/**
 * Selects and delivers the subscriptions due for one hour.
 *
 * "Today" is the Europe/Istanbul date of the injected clock, not the server
 * date: the caller may run the job at 20:05 TSİ (17:05 UTC). A successful send
 * stamps last_sent_on with that date, a dead subscription is removed, and a
 * dry run reports the same selection without sending or writing anything.
 */
final class PushScheduler
{
    public function __construct(
        private readonly PushSubscriptionService $subscriptions,
        private readonly PushSender $sender,
    ) {
    }

    /** @return array{sent:int, gone:int, failed:int, skipped:int} */
    public function run(DateTimeImmutable $now, int $hour, bool $dryRun = false): array
    {
        $today = $now->setTimezone(new DateTimeZone('Europe/Istanbul'))->format('Y-m-d');
        $counts = ['sent' => 0, 'gone' => 0, 'failed' => 0, 'skipped' => 0];

        foreach ($this->subscriptions->dueForHour($hour, $today) as $row) {
            if ($dryRun) {
                $counts['skipped']++;
                continue;
            }

            $result = $this->sender->send($row['endpoint']);

            if ($result->success) {
                $this->subscriptions->markSent($row['id'], $today);
                $counts['sent']++;
            } elseif ($result->gone) {
                $this->subscriptions->delete($row['id']);
                $counts['gone']++;
            } else {
                $counts['failed']++;
            }
        }

        return $counts;
    }
}
