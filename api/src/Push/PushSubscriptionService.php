<?php

declare(strict_types=1);

namespace Kocluk\Api\Push;

use DateTimeImmutable;
use Kocluk\Api\Db\Database;
use Kocluk\Api\Support\ApiException;

/**
 * Storage and validation for per-device Web Push subscriptions.
 *
 * The endpoint is a capability URL, so writes validate it against the push
 * service allow-list (PushEndpoint) before storing it. One row per endpoint
 * hash: re-subscribing updates the owner, hour and exam date but keeps
 * last_sent_on so a device cannot receive a second notification the same day.
 */
final class PushSubscriptionService
{
    private const TIMEZONE = 'Europe/Istanbul';

    public function __construct(
        private readonly Database $database,
        private readonly ?Vapid $vapid,
    ) {
    }

    /** @return array{enabled:bool, publicKey:?string, timezone:string} */
    public function config(): array
    {
        return [
            'enabled' => $this->vapid !== null,
            'publicKey' => $this->vapid?->publicKey(),
            'timezone' => self::TIMEZONE,
        ];
    }

    public function subscribe(
        string $userId,
        mixed $endpoint,
        mixed $hour,
        mixed $examDate,
    ): void {
        if ($this->vapid === null) {
            throw new ApiException(
                'push_not_configured',
                'Bildirimler sunucuda yapılandırılmadı.',
                503,
            );
        }

        $endpoint = PushEndpoint::assertValid($endpoint);
        $hour = self::assertHour($hour);
        $examDate = self::assertExamDate($examDate);

        $this->database->execute(
            'INSERT INTO `push_subscriptions`'
            . ' (`user_id`, `endpoint`, `endpoint_hash`, `hour`, `exam_date`)'
            . ' VALUES (?, ?, ?, ?, ?)'
            . ' ON DUPLICATE KEY UPDATE `user_id` = VALUES(`user_id`),'
            . ' `endpoint` = VALUES(`endpoint`), `hour` = VALUES(`hour`),'
            . ' `exam_date` = VALUES(`exam_date`)',
            [$userId, $endpoint, PushEndpoint::hash($endpoint), $hour, $examDate],
        );
    }

    public function unsubscribe(string $userId, mixed $endpoint): void
    {
        $endpoint = PushEndpoint::assertValid($endpoint);

        $this->database->execute(
            'DELETE FROM `push_subscriptions`'
            . ' WHERE `user_id` = ? AND `endpoint_hash` = ?',
            [$userId, PushEndpoint::hash($endpoint)],
        );
    }

    /** @return list<array{id:int, userId:string, endpoint:string}> */
    public function dueForHour(int $hour, string $today): array
    {
        $rows = $this->database->fetchAll(
            'SELECT `id`, `user_id`, `endpoint` FROM `push_subscriptions`'
            . ' WHERE `hour` = ?'
            . ' AND (`last_sent_on` IS NULL OR `last_sent_on` < ?)'
            . ' AND (`exam_date` IS NULL OR `exam_date` >= ?)'
            . ' ORDER BY `id`',
            [$hour, $today, $today],
        );

        return array_map(static fn (array $row): array => [
            'id' => (int) $row['id'],
            'userId' => (string) $row['user_id'],
            'endpoint' => (string) $row['endpoint'],
        ], $rows);
    }

    public function markSent(int $id, string $today): void
    {
        $this->database->execute(
            'UPDATE `push_subscriptions` SET `last_sent_on` = ? WHERE `id` = ?',
            [$today, $id],
        );
    }

    public function delete(int $id): void
    {
        $this->database->execute('DELETE FROM `push_subscriptions` WHERE `id` = ?', [$id]);
    }

    public function deleteForUser(string $userId): void
    {
        $this->database->execute(
            'DELETE FROM `push_subscriptions` WHERE `user_id` = ?',
            [$userId],
        );
    }

    /** @return list<array<string,mixed>> */
    public function rowsForUser(string $userId): array
    {
        return $this->database->fetchAll(
            'SELECT `endpoint`, `hour`, `exam_date`, `last_sent_on`, `created_at`'
            . ' FROM `push_subscriptions` WHERE `user_id` = ? ORDER BY `created_at`',
            [$userId],
        );
    }

    private static function assertHour(mixed $value): int
    {
        if (!is_int($value) || $value < 0 || $value > 23) {
            throw new ApiException('validation_failed', 'Bildirim saati geçersiz.', 422);
        }

        return $value;
    }

    private static function assertExamDate(mixed $value): ?string
    {
        if ($value === null) {
            return null;
        }

        if (!is_string($value)) {
            throw new ApiException('validation_failed', 'Sınav tarihi geçersiz.', 422);
        }

        $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);

        if ($date === false || $date->format('Y-m-d') !== $value) {
            throw new ApiException('validation_failed', 'Sınav tarihi geçersiz.', 422);
        }

        return $value;
    }
}
