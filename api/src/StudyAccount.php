<?php

declare(strict_types=1);

namespace Kocluk\Api;

use DateTimeImmutable;
use Kocluk\Api\Db\Database;
use Kocluk\Api\Support\Clock;
use Kocluk\Api\Support\Uuid;
use Kocluk\Api\Sync\ChangeLog;
use Kocluk\Api\Sync\SyncService;

final class StudyAccount
{
    public function __construct(private Database $db, private string $user, public readonly bool $canAdd, public readonly bool $resources = false) {}

    public function exams(string $kind = 'all'): array
    {
        $exams = $this->db->fetchAll('SELECT id, type, date, alan, kind, branch FROM exams
            WHERE user_id=? AND deleted_at IS NULL'.($kind === 'branch' && $this->resources ? " AND kind='branch'" : '').
            ' ORDER BY date DESC, created_at DESC, id DESC LIMIT 5', [$this->user]);
        foreach ($exams as &$exam) {
            // Branch results store their catalog key directly in subject_id.
            $exam['results'] = $exam['kind'] === 'branch'
                ? $this->db->fetchAll('SELECT subject_id AS subject, correct, wrong, blank, correct - wrong/4 AS net
                    FROM exam_results WHERE user_id=? AND exam_id=? AND subject_id=? AND deleted_at IS NULL LIMIT 1',
                    [$this->user,$exam['id'],$exam['branch']])
                : $this->db->fetchAll('SELECT s.seed_key AS subject, r.correct, r.wrong, r.blank,
                    r.correct - r.wrong/4 AS net FROM exam_results r INNER JOIN subjects s
                    ON s.user_id=r.user_id AND s.id=r.subject_id AND s.deleted_at IS NULL
                    WHERE r.user_id=? AND r.exam_id=? AND r.deleted_at IS NULL ORDER BY s.sort_order LIMIT 30',
                    [$this->user,$exam['id']]);
            foreach ($exam['results'] as &$result) {
                $result['subject'] = StudyCoach::subject($result['subject']);
                $result['net'] = (float)$result['net'];
            }
            unset($result);
            $exam['recordedNet'] = $exam['results'] ? array_sum(array_column($exam['results'], 'net')) : null;
            if ($exam['branch']) $exam['branch'] = StudyCoach::subject($exam['branch']);
            unset($exam['id']);
        }
        $count = count($exams);
        $label = $kind === 'branch' ? 'branş denemesi' : 'deneme';
        return ['count'=>$count, 'limit'=>5, 'summary'=>$count < 5
            ? "Zirve’de eşitlenmiş yalnızca $count $label var."
            : "Son 5 eşitlenmiş $label.", 'exams'=>$exams];
    }

    public function sources(string $subject): array
    {
        if (!$this->resources) throw new \DomainException('Kaynak erişimi için yeniden izin ver.');
        $topics = $this->db->fetchAll('SELECT t.id AS topicId, t.name, s.seed_key AS subject
            FROM topics t JOIN subjects s ON s.user_id=t.user_id AND s.id=t.subject_id
            WHERE t.user_id=? AND t.deleted_at IS NULL AND s.deleted_at IS NULL ORDER BY t.sort_order', [$this->user]);
        $label = StudyCoach::subject($subject);
        $topics = array_values(array_filter($topics, static fn($t)=>StudyCoach::subject($t['subject']) === $label));
        foreach ($topics as &$topic) $topic['subject'] = $label;
        unset($topic);
        $books = array_filter($this->books(), static fn($b)=>!$b['subject'] || $b['subject'] === $label);
        return ['subject'=>$label, 'topics'=>$topics, 'books'=>array_values($books)];
    }

    private function books(): array
    {
        $rows = $this->db->fetchAll("SELECT u.id, u.book_id, u.total_pages_override, c.title, c.publisher,
            c.total_pages AS totalPages, c.exam, c.subject_slug AS subjectSlug
            FROM user_books u LEFT JOIN catalog_books c ON c.owner_id=u.user_id AND c.id=u.book_id
            WHERE u.user_id=? AND u.deleted_at IS NULL AND u.status='active' AND c.deleted_at IS NULL", [$this->user]);
        $catalog = json_decode(file_get_contents(__DIR__.'/study-books.json'), true, 8, JSON_THROW_ON_ERROR);
        $books = [];
        foreach ($rows as $row) {
            $book = $catalog[$row['book_id']] ?? $row;
            if (!$book['title']) continue;
            $books[$row['id']] = [
                'userBookId'=>$row['id'], 'title'=>$book['title'], 'publisher'=>$book['publisher'],
                'totalPages'=>(int)($row['total_pages_override'] ?? $book['totalPages']),
                'subject'=>!empty($book['exam']) && !empty($book['subjectSlug'])
                    ? StudyCoach::subject($book['exam'].'-'.$book['subjectSlug']) : null,
            ];
        }
        return $books;
    }

    public function fields(object $day): array
    {
        $type = $day->type ?? 'free';
        if ($type === 'free') return ['type'=>'free','title'=>$day->task];
        if (!$this->resources) throw new \DomainException('Kaynak erişimi için yeniden izin ver.');
        if ($type === 'topic') {
            $topic = $this->db->fetchOne('SELECT t.name,s.seed_key FROM topics t
                JOIN subjects s ON t.user_id=s.user_id AND t.subject_id=s.id
                WHERE t.user_id=? AND t.id=? AND t.deleted_at IS NULL AND s.deleted_at IS NULL',[$this->user,$day->topicId]);
            if (!$topic || StudyCoach::subject($topic['seed_key']) !== $day->subject) {
                throw new \DomainException('Bu derste konu bulunamadı. Kaynakları yenile.');
            }
            $day->task = $topic['name'].' tekrarı';
            return ['type'=>'topic','topicId'=>$day->topicId];
        }
        $book = $this->books()[$day->userBookId] ?? null;
        if (!$book || ($book['subject'] && $book['subject'] !== $day->subject)
            || $day->fromPage > $day->toPage || $day->toPage > $book['totalPages']) {
            throw new \DomainException('Aktif kitabı, dersi ve sayfa aralığını kontrol et.');
        }
        $day->task = $book['title'].' · s. '.$day->fromPage.'–'.$day->toPage;
        return ['type'=>'book','userBookId'=>$day->userBookId,'fromPage'=>$day->fromPage,'toPage'=>$day->toPage];
    }

    private static function weekday(string $date): string
    {
        return ['Pazar','Pazartesi','Salı','Çarşamba','Perşembe','Cuma','Cumartesi'][(int)(new DateTimeImmutable($date))->format('w')];
    }

    public function schedule(string $start): array
    {
        $tasks = $this->db->fetchAll('SELECT ADDDATE(w.week_start,t.day_index-1) AS date,
            r.label AS subject, t.type, t.title, t.topic_id, t.user_book_id, t.from_page, t.to_page,
            CASE WHEN t.completed_at IS NOT NULL THEN "done" WHEN t.missed_at IS NOT NULL THEN "missed" ELSE "planned" END AS status
            FROM schedule_tasks t JOIN schedule_weeks w ON w.user_id=t.user_id AND w.id=t.week_id
            JOIN schedule_rows r ON r.user_id=t.user_id AND r.week_id=t.week_id AND r.id=t.row_id
            WHERE t.user_id=? AND w.deleted_at IS NULL AND r.deleted_at IS NULL AND t.deleted_at IS NULL
            AND w.week_start BETWEEN SUBDATE(?,6) AND ADDDATE(?,6)
            AND ADDDATE(w.week_start,t.day_index-1) BETWEEN ? AND ADDDATE(?,6)
            ORDER BY date,r.sort_order LIMIT 101', [$this->user,$start,$start,$start,$start]);
        $books = $this->resources ? $this->books() : [];
        foreach ($tasks as &$task) {
            $task['subject'] = StudyCoach::subject($task['subject']);
            if ($this->resources && $task['type'] === 'topic') {
                $task['title'] = $this->db->fetchOne('SELECT name FROM topics WHERE user_id=? AND id=? AND deleted_at IS NULL',
                    [$this->user,$task['topic_id']])['name'] ?? null;
            }
            if ($task['type'] === 'book') $task['title'] = $books[$task['user_book_id']]['title'] ?? $task['title'];
            unset($task['topic_id'], $task['user_book_id']);
        }
        unset($task);
        $calendar = [];
        $date = new DateTimeImmutable($start);
        $loads = array_count_values(array_column($tasks, 'date'));
        for ($i=0; $i<7; $i++) {
            $day = $date->modify("+$i days")->format('Y-m-d');
            $calendar[] = ['date'=>$day,'day'=>self::weekday($day),'taskCount'=>$loads[$day] ?? 0];
        }
        return ['calendar'=>count($tasks)>100 ? null : $calendar, 'tasks'=>array_slice($tasks,0,100),'truncated'=>count($tasks)>100];
    }

    // Same UUIDv5 as deterministicId(WEEK_NAMESPACE, "local:" + weekStart) on the device.
    private static function weekId(string $start): string
    {
        $id = sha1(hex2bin('3a9e5c1d7b2f4e6a8c4d1f0b9a7e5c3d').'local:'.$start);
        $id[12] = '5';
        $id[16] = dechex((hexdec($id[16]) & 3) | 8);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(substr($id,0,32),4));
    }

    public function add(array $days): array
    {
        if (!$this->canAdd) throw new \DomainException('Yeni görev izni yok.');
        return $this->db->transaction(function () use ($days) {
            $this->db->fetchOne('SELECT id FROM users WHERE id=? FOR UPDATE', [$this->user]);
            $sync = new SyncService($this->db,new ChangeLog($this->db));
            $now = Clock::iso();
            $insert = function (string $table, array $row) use ($sync,$now) {
                $row += ['id'=>Uuid::v4(), 'createdAt'=>$now, 'updatedAt'=>$now];
                $result = $sync->push($this->user,['deviceId'=>'zirve-mcp',
                    'changes'=>[['table'=>$table,'op'=>'upsert','row'=>$row]]]);
                if (($result['results'][0]['status'] ?? '') !== 'applied') {
                    throw new \DomainException('Eşitleme çakışması. Hiçbir görev eklenmedi.');
                }
                return $row['id'];
            };
            $rowsByWeek = [];
            foreach ($days as $day) {
                $date = new DateTimeImmutable($day->date);
                $start = $date->modify('monday this week')->format('Y-m-d');
                $index = (int)$date->format('N');
                $week = $this->db->fetchOne('SELECT id FROM schedule_weeks WHERE user_id=? AND week_start=? AND deleted_at IS NULL',
                    [$this->user,$start]);
                if (!$week && $this->db->fetchOne('SELECT id FROM schedule_weeks WHERE user_id=? AND id=?',
                    [$this->user,self::weekId($start)])) throw new \DomainException('Bu haftayı önce Zirve’de aç.');
                $weekId = $week['id'] ?? $insert('scheduleWeeks',['id'=>self::weekId($start),'weekStart'=>$start,'note'=>'']);
                if (!isset($rowsByWeek[$weekId])) {
                    $rowsByWeek[$weekId] = [];
                    $rows = $this->db->fetchAll('SELECT id,label FROM schedule_rows WHERE user_id=? AND week_id=?
                        AND deleted_at IS NULL ORDER BY sort_order', [$this->user,$weekId]);
                    foreach ($rows as $row) {
                        $rowsByWeek[$weekId][StudyCoach::subject($row['label'])] ??= $row['id'];
                    }
                }
                $rowId = $rowsByWeek[$weekId][$day->subject] ?? null;
                if (!$rowId) {
                    $order = $this->db->fetchOne('SELECT MAX(sort_order) AS last_row FROM schedule_rows WHERE user_id=? AND week_id=?',
                        [$this->user,$weekId]);
                    $rowId = $insert('scheduleRows',['weekId'=>$weekId,'label'=>$day->subject,'order'=>($order['last_row'] ?? -1)+1]);
                    $rowsByWeek[$weekId][$day->subject] = $rowId;
                }
                if ($this->db->fetchOne('SELECT id FROM schedule_tasks WHERE user_id=? AND week_id=? AND row_id=?
                    AND day_index=? AND deleted_at IS NULL', [$this->user,$weekId,$rowId,$index])) {
                    throw new \DomainException($day->date.' için ders satırı dolu. Hiçbir görev eklenmedi.');
                }
                $insert('scheduleTasks',['weekId'=>$weekId,'rowId'=>$rowId,'dayIndex'=>$index] + $this->fields($day));
            }
            return ['saved'=>true,'added'=>count($days),'summary'=>array_map(
                static fn($d) => self::weekday($d->date).' · '.$d->subject.' · '.$d->task, $days
            )];
        });
    }
}
