<?php

declare(strict_types=1);

namespace Kocluk\Api\Sync;

use DateTimeImmutable;
use DateTimeZone;
use Kocluk\Api\Db\Database;
use Kocluk\Api\Support\ApiException;
use Kocluk\Api\Support\Clock;
use Kocluk\Api\Support\Json;
use PDOException;

/**
 * Sync push (spec §8.2, §8.4) and the read side: pull, status and full
 * (spec §8.3, §8.5).
 *
 * One row per transaction: a failed row never rolls back its neighbours. The
 * authenticated user id is the only owner ever written; a body-supplied
 * userId/ownerId is accepted only as an assertion and rejected as `forbidden`
 * when it names somebody else.
 *
 * Conflict rules:
 *   * last writer wins on updated_at; equality keeps the server row;
 *   * a future updated_at is clamped to now + 5 minutes and the result says
 *     timeAdjusted so the client can correct its clock;
 *   * a natural-key collision returns `conflict` with the canonical row, not
 *     an error;
 *   * a tombstone never loses to a newer update; it is returned as `conflict`;
 *   * activityLogs is insert-only and one active row per taskId; only
 *     deleted_at may be set afterwards;
 *   * settings is one JSON row per user and cannot be deleted through push.
 *
 * Reads never trust a request-supplied account: every query is scoped by the
 * authenticated user id.
 */
final class SyncService
{
    public const MAX_CHANGES = 100;

    public const RATE_LIMIT = 600;

    public const RATE_WINDOW_SECONDS = 3600;

    /** A client timestamp further ahead than this is clamped (spec §8.2). */
    public const FUTURE_TOLERANCE_SECONDS = 300;

    /** Default and maximum page of GET /api/sync/pull. */
    public const PULL_LIMIT = 500;

    public const PULL_RATE_LIMIT = 600;

    public const STATUS_RATE_LIMIT = 300;

    public const FULL_RATE_LIMIT = 15;

    /** JSON body ceiling for GET /api/sync/full (spec §8.3). */
    public const MAX_FULL_PAYLOAD_BYTES = 20971520;

    private const RATE_BUCKET_PREFIX = 'sync';

    public function __construct(
        private readonly Database $database,
        private readonly ChangeLog $changeLog,
        private readonly int $fullPayloadLimit = self::MAX_FULL_PAYLOAD_BYTES,
    ) {
    }

    /**
     * Per-user limiter bucket. The raw user id is hashed so the rate_limits
     * table never stores an account identifier; account deletion can still
     * remove the row because the hash is derived from the same id.
     */
    public static function rateLimitBucket(string $userId): string
    {
        return self::rateLimitBucketFor('push', $userId);
    }

    public static function pullRateLimitBucket(string $userId): string
    {
        return self::rateLimitBucketFor('pull', $userId);
    }

    public static function statusRateLimitBucket(string $userId): string
    {
        return self::rateLimitBucketFor('status', $userId);
    }

    public static function fullRateLimitBucket(string $userId): string
    {
        return self::rateLimitBucketFor('full', $userId);
    }

    /**
     * Every sync limiter bucket owned by one account, so account deletion can
     * remove them all.
     *
     * @return list<string>
     */
    public static function rateLimitBuckets(string $userId): array
    {
        return array_map(
            static fn (string $action): string => self::rateLimitBucketFor($action, $userId),
            ['push', 'pull', 'status', 'full'],
        );
    }

    private static function rateLimitBucketFor(string $action, string $userId): string
    {
        return self::RATE_BUCKET_PREFIX . '_' . $action . ':' . hash('sha256', $userId);
    }

    /**
     * @param array<string, mixed> $input
     * @return array{results: list<array<string, mixed>>, serverTime: string}
     */
    public function push(string $userId, array $input): array
    {
        $deviceId = $input['deviceId'] ?? null;

        if ($deviceId !== null && (!is_string($deviceId) || strlen($deviceId) > 64)) {
            throw self::requestError('validation_failed', 'deviceId geçersiz.');
        }

        $changes = $input['changes'] ?? null;

        if (!is_array($changes) || !array_is_list($changes)) {
            throw self::requestError('validation_failed', 'changes bir dizi olmalı.');
        }

        if (count($changes) > self::MAX_CHANGES) {
            throw self::requestError(
                'payload_too_large',
                'Tek istekte en fazla 100 değişiklik gönderilebilir.',
            );
        }

        $results = [];

        foreach ($changes as $change) {
            $results[] = $this->apply($userId, $change);
        }

        return ['results' => $results, 'serverTime' => Clock::iso()];
    }

    /**
     * Incremental pull (spec §8.3).
     *
     * The log is read in id order and every row is then loaded by
     * (user_id, rowId). A row that no longer exists (hard delete) or a log
     * entry for a table the map no longer knows is skipped; a soft-deleted row
     * comes back as a tombstone. Several entries for the same row collapse to
     * its last state, but nextCursor still advances to the last processed log
     * id so nothing is fetched twice.
     *
     * @return array{
     *     changes: list<array{table: string, row: array<string, mixed>}>,
     *     nextCursor: int,
     *     hasMore: bool
     * }
     */
    public function pull(string $userId, ?int $since, int $limit): array
    {
        $since ??= 0;

        if ($since < 0) {
            throw self::requestError('validation_failed', 'since negatif olamaz.');
        }

        $limit = self::normalisePullLimit($limit);

        // Expiry check and page read share one snapshot so a purge running at
        // the same time cannot slip between them.
        /** @var list<array{id: int, table: string, rowId: string, op: string}> $rows */
        $rows = $this->database->transaction(function () use ($userId, $since, $limit): array {
            $this->assertCursorRetained($userId, $since);

            return $this->changeLog->since($userId, $since, $limit + 1);
        });

        $hasMore = count($rows) > $limit;
        $batch = $hasMore ? array_slice($rows, 0, $limit) : $rows;

        $changes = [];
        $nextCursor = $since;

        foreach ($batch as $change) {
            $nextCursor = $change['id'];
            $table = $change['table'];

            if (!TableMap::has($table)) {
                continue;
            }

            $row = $this->fetchRow($userId, $table, $change['rowId']);

            if ($row === null) {
                continue;
            }

            // Re-insert so the surviving state of a row is also last in the
            // output list when it appeared more than once.
            $key = $table . ':' . $change['rowId'];
            unset($changes[$key]);
            $changes[$key] = ['table' => $table, 'row' => TableMap::toApi($table, $row)];
        }

        return [
            'changes' => array_values($changes),
            'nextCursor' => $nextCursor,
            'hasMore' => $hasMore,
        ];
    }

    /**
     * Account data status for the migration gate (spec §8.5).
     *
     * Counts and cursor come from one transaction so the snapshot is
     * consistent. Only active rows are counted: a tombstone is still delivered
     * by pull/full, but an account whose content was deleted on another device
     * is empty again for the migration gate. Settings are counted but never
     * close the gate: onboarding defaults must not hide the "this account is
     * empty" state.
     *
     * `hasData` is the general "does this account have any active synced row"
     * signal. `hasUserData` additionally ignores seeded subjects/topics: it is
     * what the legacy-transfer screen uses, because a first sync of the shipped
     * curriculum must not close the transfer gate forever.
     *
     * @return array{
     *     hasData: bool,
     *     hasUserData: bool,
     *     counts: array<string, int>,
     *     cursor: int,
     *     serverTime: string
     * }
     */
    public function status(string $userId): array
    {
        return $this->database->transaction(function () use ($userId): array {
            $counts = [];
            $hasData = false;

            foreach (TableMap::keys() as $table) {
                $definition = TableMap::definition($table);
                $sql = sprintf(
                    'SELECT COUNT(*) AS `total` FROM `%s` WHERE `%s` = ?',
                    $definition['table'],
                    $definition['owner'],
                );

                // Every synced table except settings is soft-deletable; the
                // map decides, there is no second table list here.
                $deletedColumn = $definition['columns']['deletedAt'] ?? null;

                if (is_string($deletedColumn)) {
                    $sql .= sprintf(' AND `%s` IS NULL', $deletedColumn);
                }

                $row = $this->database->fetchOne($sql, [$userId]);

                $count = (int) ($row['total'] ?? 0);
                $counts[$table] = $count;

                if ($table !== 'settings' && $count > 0) {
                    $hasData = true;
                }
            }

            // Subjects and topics are seeded automatically on every device;
            // only rows the user created count as their own data. The server
            // stores only custom catalog books, so any active catalog row is
            // user-created as well.
            $hasUserData = $counts['catalogBooks'] > 0;
            foreach ([
                'exams',
                'examResults',
                'notes',
                'userBooks',
                'activityLogs',
                'scheduleRows',
                'scheduleTasks',
                'topicProgress',
            ] as $table) {
                if ($counts[$table] > 0) {
                    $hasUserData = true;
                }
            }

            // Opening `/program` auto-creates an empty week. That is not user
            // content; a week counts only with a non-empty note. A week with a
            // row/task is already covered by the active row/task counts above.
            if ($counts['scheduleWeeks'] > 0) {
                $weeks = TableMap::definition('scheduleWeeks');
                $row = $this->database->fetchOne(
                    sprintf(
                        'SELECT COUNT(*) AS `total` FROM `%s` WHERE `%s` = ?'
                        . ' AND TRIM(`%s`) <> \'\' AND `%s` IS NULL',
                        $weeks['table'],
                        $weeks['owner'],
                        $weeks['columns']['note'],
                        $weeks['columns']['deletedAt'],
                    ),
                    [$userId],
                );

                if ((int) ($row['total'] ?? 0) > 0) {
                    $hasUserData = true;
                }
            }

            if ($counts['topics'] > 0) {
                $topics = TableMap::definition('topics');
                $row = $this->database->fetchOne(
                    sprintf(
                        'SELECT COUNT(*) AS `total` FROM `%s` WHERE `%s` = ?'
                        . ' AND `%s` = 1 AND `%s` IS NULL',
                        $topics['table'],
                        $topics['owner'],
                        $topics['columns']['isCustom'],
                        $topics['columns']['deletedAt'],
                    ),
                    [$userId],
                );

                if ((int) ($row['total'] ?? 0) > 0) {
                    $hasUserData = true;
                }
            }

            return [
                'hasData' => $hasData,
                'hasUserData' => $hasUserData,
                'counts' => $counts,
                'cursor' => $this->changeLog->maxId($userId),
                'serverTime' => Clock::iso(),
            ];
        });
    }

    /**
     * Complete snapshot for a client whose cursor expired (spec §8.3, §8.5).
     *
     * Rows and cursor are read in one transaction: a change committed between
     * them could otherwise fall outside both the snapshot and the next pull.
     * Tombstones are included so a client merging into local data cannot
     * resurrect a row deleted on another device.
     *
     * @return array{
     *     tables: array<string, list<array<string, mixed>>>,
     *     cursor: int,
     *     serverTime: string
     * }
     */
    public function full(string $userId): array
    {
        /** @var array{tables: array<string, list<array<string, mixed>>>, cursor: int, serverTime: string} $payload */
        $payload = $this->database->transaction(function () use ($userId): array {
            $tables = [];

            foreach (TableMap::keys() as $table) {
                $definition = TableMap::definition($table);
                $columns = array_values(array_unique(array_merge(
                    [(string) $definition['owner']],
                    TableMap::columns($table),
                )));

                $rows = $this->database->fetchAll(
                    sprintf(
                        'SELECT %s FROM `%s` WHERE `%s` = ? ORDER BY `%s`',
                        self::columnList($columns),
                        $definition['table'],
                        $definition['owner'],
                        TableMap::idColumn($table),
                    ),
                    [$userId],
                );

                $tables[$table] = array_map(
                    static fn (array $row): array => TableMap::toApi($table, $row),
                    $rows,
                );
            }

            return [
                'tables' => $tables,
                'cursor' => $this->changeLog->maxId($userId),
                'serverTime' => Clock::iso(),
            ];
        });

        if (strlen(Json::encode($payload)) > $this->fullPayloadLimit) {
            throw new ApiException(
                'payload_too_large',
                'Tam senkron yanıtı boyut sınırını aşıyor.',
                413,
            );
        }

        return $payload;
    }

    /**
     * Applies one change. Row shape problems (unknown table/field, bad op,
     * missing row, invalid value) are row-level errors here and never stop the
     * neighbours. Only the request envelope and the 100-change / 1 MB limits
     * abort the whole batch.
     *
     * @return array<string, mixed>
     */
    private function apply(string $userId, mixed $change): array
    {
        if (!is_array($change)) {
            return self::errorRow('', null, 'validation_failed', 'Değişiklik nesnesi bekleniyordu.');
        }

        $table = $change['table'] ?? null;

        if (!is_string($table) || !TableMap::has($table)) {
            return self::errorRow(
                is_string($table) ? $table : '',
                null,
                is_string($table) ? 'unknown_table' : 'validation_failed',
                is_string($table) ? 'Bilinmeyen tablo: ' . $table : 'table alanı zorunlu.',
            );
        }

        $definition = TableMap::definition($table);
        $op = $change['op'] ?? null;

        if (!in_array($op, ['upsert', 'delete'], true)) {
            return self::errorRow($table, null, 'validation_failed', 'op upsert veya delete olmalı.');
        }

        $row = is_array($change['row'] ?? null) ? $change['row'] : null;

        if ($op === 'upsert' && $row === null) {
            return self::errorRow($table, null, 'validation_failed', 'upsert için row zorunlu.');
        }

        $rowIdHint = self::rowIdHint($definition, $row);

        if ($row !== null) {
            try {
                TableMap::assertFields($table, $row);
            } catch (InvalidRowValue $error) {
                return self::errorRow($table, $rowIdHint, $error->errorCode, $error->getMessage());
            }
        }

        if ($op === 'delete' && $row === null && !is_string($change['rowId'] ?? null)) {
            return self::errorRow($table, null, 'validation_failed', 'delete için rowId zorunlu.');
        }

        $ownerKey = (string) $definition['ownerKey'];

        if ($row !== null && array_key_exists($ownerKey, $row)) {
            $claimed = $row[$ownerKey];

            if (!is_string($claimed) || !hash_equals($userId, $claimed)) {
                return self::errorRow($table, $rowIdHint, 'forbidden', 'Bu satır başka bir hesaba ait.');
            }
        }

        if ($row === null) {
            try {
                $rowId = TableMap::assertRowId($change['rowId'] ?? null);
            } catch (InvalidRowValue $error) {
                return self::errorRow($table, null, $error->errorCode, $error->getMessage());
            }
        } else {
            // The settings row id is the account itself; the body can only
            // assert it, never choose it.
            if ($table === 'settings') {
                $row[$ownerKey] = $userId;
            }

            try {
                $rowId = TableMap::rowId($table, $row);
            } catch (InvalidRowValue $error) {
                return self::errorRow($table, $rowIdHint, $error->errorCode, $error->getMessage());
            }
        }

        $tombstone = $row !== null
            && array_key_exists('deletedAt', $row)
            && $row['deletedAt'] !== null;

        try {
            if ($op === 'delete' || $tombstone) {
                return $this->applyDelete($userId, $table, $rowId, $row, $change);
            }

            if (($definition['insertOnly'] ?? false) === true) {
                return $this->applyActivityLogUpsert($userId, $table, $rowId, $row);
            }

            return $this->applyUpsert($userId, $table, $rowId, $row);
        } catch (InvalidRowValue $error) {
            return self::errorRow($table, $rowId, $error->errorCode, $error->getMessage());
        } catch (PDOException $error) {
            // Safety net for values that still reach MariaDB (for example a
            // column added without a TableMap rule): SQLSTATE 22xxx/23xxx are
            // data errors and must stay row-level, not become a batch 500.
            if (self::isDataError($error)) {
                return self::errorRow($table, $rowId, 'validation_failed', 'Satır verisi geçersiz.');
            }

            throw $error;
        }
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function applyUpsert(string $userId, string $table, string $rowId, array $row): array
    {
        $definition = TableMap::definition($table);
        $dbRow = TableMap::toDb($table, $row);

        [$updatedAt, $adjusted] = $this->clamp($dbRow['updated_at'] ?? null);

        if ($updatedAt === null) {
            throw new InvalidRowValue('validation_failed', 'Zorunlu alan eksik: updatedAt');
        }

        $timestamp = self::toSql($updatedAt);

        $dbRow['updated_at'] = $timestamp;

        return $this->database->transaction(function () use (
            $userId,
            $table,
            $rowId,
            $definition,
            $dbRow,
            $timestamp,
            $adjusted,
        ): array {
            if (!$this->lockUser($userId)) {
                return self::errorRow($table, $rowId, 'forbidden', 'Hesap bulunamadı.');
            }

            $existing = $this->fetchExisting($userId, $table, $rowId);

            if ($existing === null) {
                return $this->insert($userId, $table, $rowId, $dbRow, 'upsert', $adjusted);
            }

            // Identity and natural-key fields are immutable. A row that tries
            // to change one is a different logical row; return the canonical
            // server row instead of silently applying half of the change.
            // Delete + insert (a new id) is the supported way to change them.
            if (self::immutableChanged($definition, $dbRow, $existing)) {
                return self::conflictRow($table, $rowId, $existing);
            }

            $tombstoned = ($existing['deleted_at'] ?? null) !== null;

            if ($tombstoned) {
                // A tombstone loses to an explicitly newer active row: the
                // user deleted the book/topic and added it back, or a second
                // device re-created the same deterministic id. Equality keeps
                // the tombstone (last writer wins, server wins ties).
                if (!self::isNewer($timestamp, (string) ($existing['updated_at'] ?? ''))) {
                    return self::conflictRow($table, $rowId, $existing);
                }

                // Reviving must not create a second active row for the same
                // natural key; the other row is canonical and the client
                // rekeys to it.
                $canonical = $this->findCanonical($userId, $table, $dbRow);

                if ($canonical !== null && self::rowIdentity($table, $canonical) !== $rowId) {
                    return self::conflictRow($table, $rowId, $canonical);
                }

                $this->update($userId, $table, $rowId, $dbRow, $definition);
                $this->changeLog->append($userId, $table, $rowId, 'upsert');

                $canonical = $dbRow;
                $canonical[(string) $definition['owner']] = $userId;

                return self::appliedRow($table, $rowId, $canonical, $adjusted);
            }

            if (!self::isNewer($timestamp, (string) ($existing['updated_at'] ?? ''))) {
                return self::conflictRow($table, $rowId, $existing);
            }

            $this->update($userId, $table, $rowId, $dbRow, $definition);
            $this->changeLog->append($userId, $table, $rowId, 'upsert');

            $canonical = $dbRow;
            $canonical[(string) $definition['owner']] = $userId;

            return self::appliedRow($table, $rowId, $canonical, $adjusted);
        });
    }

    /**
     * activityLogs is insert-only: an existing row is never rewritten, and a
     * second active row for the same taskId is a natural-key conflict.
     *
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function applyActivityLogUpsert(string $userId, string $table, string $rowId, array $row): array
    {
        $dbRow = TableMap::toDb($table, $row);

        return $this->database->transaction(function () use ($userId, $table, $rowId, $dbRow): array {
            if (!$this->lockUser($userId)) {
                return self::errorRow($table, $rowId, 'forbidden', 'Hesap bulunamadı.');
            }

            $existing = $this->fetchExisting($userId, $table, $rowId);

            if ($existing !== null) {
                return self::conflictRow($table, $rowId, $existing);
            }

            $canonical = $this->findCanonical($userId, $table, $dbRow);

            if ($canonical !== null) {
                return self::conflictRow($table, $rowId, $canonical);
            }

            return $this->insert($userId, $table, $rowId, $dbRow, 'upsert');
        });
    }

    /**
     * @param array<string, mixed>|null $row
     * @param array<string, mixed> $change
     * @return array<string, mixed>
     */
    private function applyDelete(
        string $userId,
        string $table,
        string $rowId,
        ?array $row,
        array $change,
    ): array {
        $definition = TableMap::definition($table);

        if ($table === 'settings') {
            throw new InvalidRowValue('validation_failed', 'Ayarlar satırı silinemez.');
        }

        $dbRow = $row !== null ? TableMap::toDb($table, $row) : null;

        $provided = $dbRow !== null
            ? ($dbRow['deleted_at'] ?? $dbRow['updated_at'] ?? null)
            : null;

        if ($provided === null && is_string($change['updatedAt'] ?? null)) {
            $provided = TableMap::timestampSql($change['updatedAt']);
        }

        $provided ??= Clock::nowSql();

        [$deletedAt, $adjusted] = $this->clamp($provided);

        if ($deletedAt === null) {
            throw new InvalidRowValue('invalid_timestamp', 'Geçersiz zaman damgası: deletedAt');
        }

        $timestamp = self::toSql($deletedAt);

        if ($dbRow !== null) {
            $dbRow['deleted_at'] = $timestamp;

            if (isset($definition['columns']['updatedAt'])) {
                $dbRow['updated_at'] = $timestamp;
            }
        }

        return $this->database->transaction(function () use (
            $userId,
            $table,
            $rowId,
            $definition,
            $dbRow,
            $timestamp,
            $adjusted,
        ): array {
            if (!$this->lockUser($userId)) {
                return self::errorRow($table, $rowId, 'forbidden', 'Hesap bulunamadı.');
            }

            $existing = $this->fetchExisting($userId, $table, $rowId);

            if ($existing === null) {
                if ($dbRow === null) {
                    return self::appliedRow($table, $rowId, null, false);
                }

                return $this->insert($userId, $table, $rowId, $dbRow, 'delete', $adjusted);
            }

            if (($existing['deleted_at'] ?? null) !== null) {
                return self::appliedRow($table, $rowId, $existing, false);
            }

            // activity_logs has no updated_at; a delete is the only mutation.
            if ($table !== 'activityLogs' && !self::isNewer($timestamp, (string) ($existing['updated_at'] ?? ''))) {
                return self::conflictRow($table, $rowId, $existing);
            }

            if ($dbRow !== null && $table !== 'activityLogs') {
                $this->update($userId, $table, $rowId, $dbRow, $definition);
            } else {
                $this->updateTombstone($userId, $table, $rowId, $timestamp, $definition);
            }

            $this->changeLog->append($userId, $table, $rowId, 'delete');

            if ($dbRow !== null && $table !== 'activityLogs') {
                $canonical = $dbRow;
                $canonical[(string) $definition['owner']] = $userId;
            } else {
                $canonical = $existing;
                $canonical['deleted_at'] = $timestamp;

                if (isset($definition['columns']['updatedAt'])) {
                    $canonical['updated_at'] = $timestamp;
                }
            }

            return self::appliedRow($table, $rowId, $canonical, $adjusted);
        });
    }

    /**
     * @param array<string, mixed> $dbRow
     * @return array<string, mixed>
     */
    private function insert(
        string $userId,
        string $table,
        string $rowId,
        array $dbRow,
        string $op,
        bool $adjusted = false,
    ): array {
        $definition = TableMap::definition($table);
        $columns = array_keys($dbRow);
        $params = array_values($dbRow);

        $columns[] = (string) $definition['owner'];
        $params[] = $userId;
        $columns[] = 'server_updated_at';
        $params[] = Clock::nowSql();

        try {
            $this->database->execute(
                sprintf(
                    'INSERT INTO `%s` (%s) VALUES (%s)',
                    $definition['table'],
                    self::columnList($columns),
                    implode(', ', array_fill(0, count($columns), '?')),
                ),
                $params,
            );
        } catch (PDOException $error) {
            if (!self::isDuplicate($error)) {
                throw $error;
            }

            // A natural-key collision (or a concurrent insert of the same id)
            // returns the canonical row; it is a conflict, not an error.
            $canonical = $this->findCanonical($userId, $table, $dbRow)
                ?? $this->fetchExisting($userId, $table, $rowId);

            if ($canonical !== null) {
                return self::conflictRow($table, $rowId, $canonical);
            }

            throw $error;
        }

        $this->changeLog->append($userId, $table, $rowId, $op);

        $canonical = $dbRow;
        $canonical[(string) $definition['owner']] = $userId;

        return self::appliedRow($table, $rowId, $canonical, $adjusted);
    }

    /**
     * True when the incoming row tries to change an immutable field (identity,
     * natural key or exam-result parent). Such a change is a different logical
     * row and must go through delete + insert, never a silent partial update.
     *
     * @param array<string, mixed> $definition
     * @param array<string, mixed> $dbRow
     * @param array<string, mixed> $existing
     */
    private static function immutableChanged(array $definition, array $dbRow, array $existing): bool
    {
        foreach ($definition['immutable'] as $field) {
            $column = $definition['columns'][$field] ?? null;

            if (!is_string($column) || !array_key_exists($column, $dbRow)) {
                continue;
            }

            $incoming = $dbRow[$column];
            $current = $existing[$column] ?? null;

            if ($incoming === null && $current === null) {
                continue;
            }

            if ((string) $incoming !== (string) $current) {
                return true;
            }
        }

        return false;
    }

    /**
     * @param array<string, mixed> $row
     */
    private static function rowIdentity(string $table, array $row): string
    {
        return (string) ($row[TableMap::idColumn($table)] ?? '');
    }

    /**
     * Full-row replacement on an existing row, except immutable columns and
     * `preserveWhenNull` columns whose incoming value is null. A legacy client
     * omits a field added later; writing that absent value as NULL would erase
     * what a newer client stored.
     *
     * @param array<string, mixed> $dbRow
     * @param array<string, mixed> $definition
     */
    private function update(string $userId, string $table, string $rowId, array $dbRow, array $definition): void
    {
        $immutable = [];

        foreach ($definition['immutable'] as $field) {
            if (isset($definition['columns'][$field])) {
                $immutable[] = (string) $definition['columns'][$field];
            }
        }

        $preserveWhenNull = [];

        foreach ($definition['preserveWhenNull'] ?? [] as $field) {
            if (isset($definition['columns'][$field])) {
                $preserveWhenNull[] = (string) $definition['columns'][$field];
            }
        }

        $sets = [];
        $params = [];

        foreach ($dbRow as $column => $value) {
            $column = (string) $column;

            if (in_array($column, $immutable, true)) {
                continue;
            }

            if ($value === null && in_array($column, $preserveWhenNull, true)) {
                continue;
            }

            $sets[] = '`' . $column . '` = ?';
            $params[] = $value;
        }

        $sets[] = '`server_updated_at` = ?';
        $params[] = Clock::nowSql();
        $params[] = $userId;
        $params[] = $rowId;

        $this->database->execute(
            sprintf(
                'UPDATE `%s` SET %s WHERE `%s` = ? AND `%s` = ?',
                $definition['table'],
                implode(', ', $sets),
                $definition['owner'],
                TableMap::idColumn($table),
            ),
            $params,
        );
    }

    /**
     * @param array<string, mixed> $definition
     */
    private function updateTombstone(
        string $userId,
        string $table,
        string $rowId,
        string $timestamp,
        array $definition,
    ): void {
        $sets = ['`deleted_at` = ?'];
        $params = [$timestamp];

        if (isset($definition['columns']['updatedAt'])) {
            $sets[] = '`updated_at` = ?';
            $params[] = $timestamp;
        }

        $sets[] = '`server_updated_at` = ?';
        $params[] = Clock::nowSql();
        $params[] = $userId;
        $params[] = $rowId;

        $this->database->execute(
            sprintf(
                'UPDATE `%s` SET %s WHERE `%s` = ? AND `%s` = ?',
                $definition['table'],
                implode(', ', $sets),
                $definition['owner'],
                TableMap::idColumn($table),
            ),
            $params,
        );
    }

    /**
     * @return array<string, mixed>|null
     */
    private function fetchExisting(string $userId, string $table, string $rowId): ?array
    {
        $definition = TableMap::definition($table);
        $columns = self::selectColumns($table);

        return $this->database->fetchOne(
            sprintf(
                'SELECT %s FROM `%s` WHERE `%s` = ? AND `%s` = ? LIMIT 1 FOR UPDATE',
                self::columnList($columns),
                $definition['table'],
                $definition['owner'],
                TableMap::idColumn($table),
            ),
            [$userId, $rowId],
        );
    }

    /**
     * Canonical active row for the incoming natural key, if any.
     *
     * @param array<string, mixed> $dbRow
     * @return array<string, mixed>|null
     */
    private function findCanonical(string $userId, string $table, array $dbRow): ?array
    {
        $definition = TableMap::definition($table);
        $natural = $definition['natural'];

        if ($natural === []) {
            return null;
        }

        $where = [];
        $params = [$userId];

        foreach ($natural as $column) {
            $value = $dbRow[$column] ?? null;

            if ($value === null) {
                return null;
            }

            $where[] = '`' . $column . '` <=> ?';
            $params[] = $value;
        }

        return $this->database->fetchOne(
            sprintf(
                'SELECT %s FROM `%s` WHERE `%s` = ? AND %s AND `deleted_at` IS NULL'
                . ' ORDER BY `server_updated_at` DESC LIMIT 1 FOR UPDATE',
                self::columnList(self::selectColumns($table)),
                $definition['table'],
                $definition['owner'],
                implode(' AND ', $where),
            ),
            $params,
        );
    }

    /**
     * @return list<string>
     */
    private static function selectColumns(string $table): array
    {
        $definition = TableMap::definition($table);

        return array_values(array_unique(array_merge(
            [(string) $definition['owner']],
            TableMap::columns($table),
        )));
    }

    /**
     * @param list<string> $columns
     */
    private static function columnList(array $columns): string
    {
        return implode(', ', array_map(
            static fn (string $column): string => '`' . $column . '`',
            $columns,
        ));
    }

    /**
     * Current row for one pull entry, always scoped by the authenticated user.
     * Null means the row is gone.
     *
     * @return array<string, mixed>|null
     */
    private function fetchRow(string $userId, string $table, string $rowId): ?array
    {
        $definition = TableMap::definition($table);

        return $this->database->fetchOne(
            sprintf(
                'SELECT %s FROM `%s` WHERE `%s` = ? AND `%s` = ? LIMIT 1',
                self::columnList(self::selectColumns($table)),
                $definition['table'],
                $definition['owner'],
                TableMap::idColumn($table),
            ),
            [$userId, $rowId],
        );
    }

    private static function normalisePullLimit(int $limit): int
    {
        if ($limit < 1) {
            throw self::requestError(
                'validation_failed',
                sprintf('limit 1 ile %d arasında olmalı.', self::PULL_LIMIT),
            );
        }

        return min($limit, self::PULL_LIMIT);
    }

    /**
     * `since = 0` means "from the start of the retained log", but on an old
     * account that start may already be missing changes from before the
     * 90-day purge. A fresh device must then get a full snapshot instead of a
     * silently incomplete incremental page.
     *
     * A real cursor (`since > 0`) is expired when the account has no retained
     * log at all or when the oldest retained id is beyond `since + 1`. The
     * client answers with GET /api/sync/full (spec §6.4, §8.3).
     */
    private function assertCursorRetained(string $userId, int $since): void
    {
        $minId = $this->changeLog->minId($userId);

        if ($since <= 0) {
            if ($this->requiresFullSnapshot($userId, $minId)) {
                throw self::cursorExpired();
            }

            return;
        }

        if ($minId === 0) {
            // No retained log. If the account still has data, the client's
            // cursor belongs to a purged history and needs a full snapshot.
            // An account with no data (or a cursor from another account) is
            // harmless: return the empty page instead of forcing a full pull.
            if ($this->hasSyncedRow($userId)) {
                throw self::cursorExpired();
            }

            return;
        }

        if ($minId > $since + 1) {
            throw self::cursorExpired();
        }
    }

    /**
     * True when an empty or truncated-looking log cannot prove that a
     * `since=0` client has seen every row. An account with data but no change
     * rows has been purged; an account whose oldest retained change is more
     * than a day after registration has lost its earlier log.
     */
    private function requiresFullSnapshot(string $userId, int $minId): bool
    {
        if ($minId === 0) {
            return $this->hasSyncedRow($userId);
        }

        $oldest = $this->changeLog->oldestChangedAt($userId);

        if ($oldest === null) {
            return true;
        }

        $user = $this->database->fetchOne(
            'SELECT `created_at` FROM `users` WHERE `id` = ? AND `deleted_at` IS NULL',
            [$userId],
        );

        $createdAt = $user['created_at'] ?? null;

        if (!is_string($createdAt) || $createdAt === '') {
            return true;
        }

        return self::fromSql($oldest)->getTimestamp()
            - self::fromSql($createdAt)->getTimestamp() > 86400;
    }

    private function hasSyncedRow(string $userId): bool
    {
        foreach (TableMap::keys() as $table) {
            $definition = TableMap::definition($table);
            $row = $this->database->fetchOne(
                sprintf(
                    'SELECT 1 AS `present` FROM `%s` WHERE `%s` = ? LIMIT 1',
                    $definition['table'],
                    $definition['owner'],
                ),
                [$userId],
            );

            if ($row !== null) {
                return true;
            }
        }

        return false;
    }

    private static function cursorExpired(): ApiException
    {
        return new ApiException(
            'cursor_expired',
            'Senkron imleci çok eski; tam çekme (sync/full) gerekli.',
            410,
        );
    }

    /**
     * Locks the account row for the duration of one push row transaction.
     *
     * Account deletion locks the same users row first, so either the delete
     * waits and then removes the freshly written rows, or this push sees the
     * account gone and writes nothing.
     */
    private function lockUser(string $userId): bool
    {
        return $this->database->fetchOne(
            'SELECT `id` FROM `users` WHERE `id` = ? AND `deleted_at` IS NULL FOR UPDATE',
            [$userId],
        ) !== null;
    }

    /**
     * Best-effort row id for an error result, so the client can mark the
     * offending queue entry without trusting an invalid id.
     *
     * @param array<string, mixed> $definition
     * @param array<string, mixed>|null $row
     */
    private static function rowIdHint(array $definition, ?array $row): ?string
    {
        if ($row === null) {
            return null;
        }

        $pk = (string) $definition['pk'];
        $value = $row[$pk] ?? null;

        return is_string($value) && $value !== '' && strlen($value) <= 36 ? $value : null;
    }

    /**
     * @return array{0: DateTimeImmutable|null, 1: bool}
     */
    private function clamp(mixed $sql): array
    {
        if (!is_string($sql) || $sql === '') {
            return [null, false];
        }

        $at = self::fromSql($sql);
        $limit = Clock::now()->modify('+' . self::FUTURE_TOLERANCE_SECONDS . ' seconds');

        return $at > $limit ? [$limit, true] : [$at, false];
    }

    private static function isNewer(string $incoming, string $existing): bool
    {
        if ($existing === '') {
            return true;
        }

        return self::fromSql($incoming) > self::fromSql($existing);
    }

    private static function fromSql(string $value): DateTimeImmutable
    {
        return new DateTimeImmutable($value, new DateTimeZone('UTC'));
    }

    private static function toSql(DateTimeImmutable $at): string
    {
        return $at
            ->setTimezone(new DateTimeZone('UTC'))
            ->format('Y-m-d H:i:s.u');
    }

    /**
     * @param array<string, mixed>|null $dbRow
     * @return array<string, mixed>
     */
    private static function appliedRow(string $table, string $rowId, ?array $dbRow, bool $adjusted): array
    {
        $result = [
            'table' => $table,
            'rowId' => $rowId,
            'status' => 'applied',
            'row' => $dbRow === null ? null : TableMap::toApi($table, $dbRow),
        ];

        if ($adjusted) {
            $result['timeAdjusted'] = true;
        }

        return $result;
    }

    /**
     * @param array<string, mixed> $dbRow
     * @return array<string, mixed>
     */
    private static function conflictRow(string $table, string $rowId, array $dbRow): array
    {
        return [
            'table' => $table,
            'rowId' => $rowId,
            'status' => 'conflict',
            'row' => TableMap::toApi($table, $dbRow),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private static function errorRow(string $table, ?string $rowId, string $code, string $message): array
    {
        return [
            'table' => $table,
            'rowId' => $rowId,
            'status' => 'error',
            'error' => ['code' => $code, 'message' => $message],
        ];
    }

    private static function requestError(string $code, string $message): ApiException
    {
        return new ApiException($code, $message, 422);
    }

    private static function isDuplicate(PDOException $error): bool
    {
        return $error->getCode() === '23000' && (int) ($error->errorInfo[1] ?? 0) === 1062;
    }

    /**
     * SQLSTATE class 22 (data exception) and 23 (integrity constraint) are
     * caused by the submitted row, not by the server. They are mapped to a
     * row-level validation error; connection, deadlock and syntax errors keep
     * their 500.
     */
    private static function isDataError(PDOException $error): bool
    {
        $state = (string) $error->getCode();

        return str_starts_with($state, '22') || str_starts_with($state, '23');
    }
}
