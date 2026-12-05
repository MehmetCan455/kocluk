<?php

declare(strict_types=1);

namespace Kocluk\Api\Tests\Integration;

use DateTimeImmutable;
use Kocluk\Api\Db\Database;
use Kocluk\Api\Push\PushScheduler;
use Kocluk\Api\Push\PushSendResult;
use Kocluk\Api\Push\PushSender;
use Kocluk\Api\Push\PushSubscriptionService;
use Kocluk\Api\Tests\Support\TestDatabase;
use PHPUnit\Framework\TestCase;

/**
 * Hourly push selection (design §6.1).
 *
 * Only the row whose hour matches and that has not already been sent today is
 * attempted; a successful send stamps last_sent_on, a gone subscription is
 * deleted, and --dry-run reports the same selection without sending anything.
 */
final class PushSchedulerTest extends TestCase
{
    private Database $database;

    protected function setUp(): void
    {
        TestDatabase::reset();
        $this->database = TestDatabase::database();
    }

    private function service(): PushSubscriptionService
    {
        return new PushSubscriptionService($this->database, null);
    }

    private function row(string $id, int $hour, string $examDate, ?string $lastSent = null): void
    {
        $this->database->execute(
            'INSERT INTO `push_subscriptions`'
            . ' (`user_id`, `endpoint`, `endpoint_hash`, `hour`, `exam_date`, `last_sent_on`)'
            . ' VALUES (?, ?, ?, ?, ?, ?)',
            [$id, 'https://fcm.googleapis.com/wp/' . $id,
             hash('sha256', 'https://fcm.googleapis.com/wp/' . $id), $hour, $examDate, $lastSent],
        );
    }

    public function test_selects_only_due_row_and_marks_it_sent(): void
    {
        $this->row('due', 20, '2027-06-19');
        $this->row('other-hour', 21, '2027-06-19');
        $this->row('already-sent', 20, '2027-06-19', '2026-12-05');
        $this->row('past-exam', 20, '2026-12-04');

        $sender = new class implements PushSender {
            public array $sent = [];
            public function send(string $endpoint): PushSendResult
            {
                $this->sent[] = $endpoint;
                return new PushSendResult(true, false, 201);
            }
        };

        $counts = (new PushScheduler($this->service(), $sender))->run(
            new DateTimeImmutable('2026-12-05T17:05:00+00:00'), // TSİ 20:05
            20,
        );

        self::assertSame(1, $counts['sent']);
        self::assertSame(['https://fcm.googleapis.com/wp/due'], $sender->sent);
        self::assertSame(
            '2026-12-05',
            $this->database->fetchOne(
                'SELECT `last_sent_on` FROM `push_subscriptions` WHERE `user_id` = ?',
                ['due'],
            )['last_sent_on'],
        );
    }

    public function test_gone_row_is_deleted_and_dry_run_does_not_send(): void
    {
        $this->row('gone', 20, '2027-06-19');
        $this->row('dry', 20, '2027-06-19');

        $sender = new class implements PushSender {
            public int $calls = 0;
            public function send(string $endpoint): PushSendResult
            {
                $this->calls++;
                return new PushSendResult(false, true, 410);
            }
        };

        $scheduler = new PushScheduler($this->service(), $sender);

        $dry = $scheduler->run(new DateTimeImmutable('2026-12-05T17:05:00+00:00'), 20, true);
        self::assertSame(['sent' => 0, 'gone' => 0, 'failed' => 0, 'skipped' => 2], $dry);
        self::assertSame(0, $sender->calls);

        $real = $scheduler->run(new DateTimeImmutable('2026-12-05T17:05:00+00:00'), 20);
        self::assertSame(2, $real['gone']);
        self::assertSame(0, $this->countRows('push_subscriptions'));
    }

    private function countRows(string $table): int
    {
        return (int) $this->database->fetchOne(
            'SELECT COUNT(*) AS `total` FROM `' . $table . '`',
        )['total'];
    }
}
