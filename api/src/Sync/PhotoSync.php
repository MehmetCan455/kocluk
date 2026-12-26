<?php

declare(strict_types=1);

namespace Kocluk\Api\Sync;

use Kocluk\Api\Db\Database;
use Kocluk\Api\Support\ApiException;

final class PhotoSync
{
    public function __construct(private readonly Database $db) {}

    public function handle(string $user, array $input): array
    {
        if (($input['userId'] ?? null) !== $user) {
            throw new ApiException('account_changed', 'Hesap değişti. Sayfayı yenile.', 403);
        }
        $op = $input['op'] ?? '';
        if ($op === 'list') {
            return ['rows' => $this->db->fetchAll(
                'SELECT id, revision, (size_bytes = 0) AS removed FROM photo_sync WHERE user_id = ?', [$user]
            )];
        }
        $id = $input['id'] ?? null;
        if (!self::validId($id)) self::invalid();
        if ($op === 'get') {
            $row = $this->db->fetchOne('SELECT revision, payload FROM photo_sync WHERE user_id = ? AND id = ?', [$user, $id]);
            if (!$row) throw new ApiException('not_found', 'Fotoğraf bulunamadı.', 404);
            return ['revision' => $row['revision'], 'photo' => $row['payload'] === null ? null : json_decode($row['payload'], true, 32, JSON_THROW_ON_ERROR)];
        }
        if ($op !== 'put' && $op !== 'delete') self::invalid();
        $payload = $op === 'delete' ? null : self::encode($input['photo'] ?? null, $id);
        return $this->db->transaction(function () use ($user, $id, $input, $payload): array {
            if (!$this->db->fetchOne('SELECT id FROM users WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [$user])) {
                throw new ApiException('unauthenticated', 'Oturum bulunamadı.', 401);
            }
            $row = $this->db->fetchOne('SELECT revision, size_bytes FROM photo_sync WHERE user_id = ? AND id = ?', [$user, $id]);
            $revision = (int) ($row['revision'] ?? 0);
            // A deleted id stays deleted even after an offline device reconnects.
            if ($row && (int) $row['size_bytes'] === 0) return ['revision' => $revision, 'removed' => true];
            if ($payload !== null && ($input['revision'] ?? null) !== $revision) return ['conflict' => true];
            $size = strlen($payload ?? '');
            $usage = $this->db->fetchOne('SELECT SUM(size_bytes) AS total, COUNT(*) AS n FROM photo_sync WHERE user_id = ?', [$user]);
            if ((!$row && $usage['n'] >= 20000) || ($size && $usage['total'] - ($row['size_bytes'] ?? 0) + $size > 1073741824)) {
                throw new ApiException('photo_quota', 'Fotoğraf eşitleme alanı doldu.', 413);
            }
            $this->db->execute(
                'INSERT INTO photo_sync (user_id,id,revision,payload,size_bytes) VALUES (?,?,?,?,?)
                 ON DUPLICATE KEY UPDATE revision=VALUES(revision), payload=VALUES(payload), size_bytes=VALUES(size_bytes)',
                [$user, $id, $revision + 1, $payload, $size]
            );
            return ['revision' => $revision + 1, 'removed' => $payload === null];
        });
    }

    private static function validId(mixed $id): bool
    {
        return is_string($id) && preg_match('/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/D', $id) === 1;
    }

    private static function invalid(): never
    {
        throw new ApiException('invalid_photo', 'Fotoğraf veya soru bilgileri geçersiz.', 422);
    }

    private static function encode(mixed $p, string $id): string
    {
        if (!is_array($p) || ($p['id'] ?? null) !== $id || !self::validId($p['subjectId'] ?? null)
            || !in_array($p['examType'] ?? null, ['TYT', 'AYT'], true)
            || !is_string($p['note'] ?? null) || strlen($p['note']) > 65536
            || !is_bool($p['mastered'] ?? null) || !is_int($p['practiceCount'] ?? null) || $p['practiceCount'] < 0
            || !is_string($p['createdAt'] ?? null) || !in_array($p['correctOption'] ?? null, [null,'A','B','C','D','E'], true)
        ) self::invalid();
        foreach (['topicId','examId'] as $key) {
            if (isset($p[$key]) && !self::validId($p[$key])) self::invalid();
        }
        foreach (['createdAt','lastPracticedAt'] as $key) {
            if (isset($p[$key]) && (!is_string($p[$key]) || strlen($p[$key]) > 40 || strtotime($p[$key]) === false)) self::invalid();
        }
        foreach (['blob','thumbBlob'] as $key) {
            if (!is_string($p[$key] ?? null)) self::invalid();
            $bytes = base64_decode($p[$key], true);
            $info = $bytes === false ? false : @getimagesizefromstring($bytes);
            if (!$info || $info[2] !== IMAGETYPE_JPEG || max($info[0], $info[1]) > 4096) self::invalid();
            if ($key === 'blob') [$p['width'], $p['height']] = $info;
        }
        return json_encode(array_intersect_key($p, array_flip([
            'id','examId','examType','subjectId','topicId','note','correctOption','blob','thumbBlob',
            'width','height','mastered','practiceCount','lastPracticedAt','createdAt'
        ])), JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }
}
