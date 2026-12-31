<?php

declare(strict_types=1);

namespace Kocluk\Api;

use DateTimeImmutable;
use Kocluk\Api\Db\Database;
use Kocluk\Api\Support\Clock;
use Kocluk\Api\Support\Uuid;
use Kocluk\Api\Sync\ChangeLog;
use Kocluk\Api\Sync\SyncService;
use Kocluk\Api\Sync\TableMap;

final class StudyAccount
{
    public function __construct(private Database $db, private string $user, public readonly bool $canAdd, public readonly bool $resources = false, public readonly bool $studyActions = false, public readonly bool $planEdits = false) {}

    public function exams(string $kind = 'all', ?string $before = null): array
    {
        $history = $this->studyActions && $before !== null;
        $exams = $this->db->fetchAll('SELECT id, type, date, alan, kind, branch'.($history ? ', name' : '').' FROM exams
            WHERE user_id=? AND deleted_at IS NULL'.($kind === 'branch' && $this->resources ? " AND kind='branch'" : '').
            ($history ? ' AND date<=?' : '').' ORDER BY date DESC, created_at DESC, id DESC LIMIT '.($history ? '20' : '5'),
            $history ? [$this->user,$before] : [$this->user]);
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
        if ($history) return ['count'=>$count,'limit'=>20,'through'=>$before,'exams'=>$exams];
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

    private function books(bool $activeOnly = true): array
    {
        $rows = $this->db->fetchAll("SELECT u.id, u.book_id, u.total_pages_override, c.title, c.publisher,
            c.total_pages AS totalPages, c.exam, c.subject_slug AS subjectSlug
            FROM user_books u LEFT JOIN catalog_books c ON c.owner_id=u.user_id AND c.id=u.book_id
            WHERE u.user_id=? AND u.deleted_at IS NULL AND c.deleted_at IS NULL".($activeOnly ? " AND u.status='active'" : ''), [$this->user]);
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
            $topic = $this->db->fetchOne('SELECT t.id,t.name,s.seed_key FROM topics t
                JOIN subjects s ON t.user_id=s.user_id AND t.subject_id=s.id
                WHERE t.user_id=? AND t.id=? AND t.deleted_at IS NULL AND s.deleted_at IS NULL',[$this->user,$day->topicId]);
            if (!$topic || StudyCoach::subject($topic['seed_key']) !== $day->subject) {
                throw new \DomainException('Bu derste konu bulunamadı. Kaynakları yenile.');
            }
            $day->topicId = $topic['id'];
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
            t.id AS taskId, r.label AS subject, t.type, t.title, t.topic_id, t.user_book_id, t.from_page, t.to_page,
            CASE WHEN t.completed_at IS NOT NULL THEN "done" WHEN t.missed_at IS NOT NULL THEN "missed" ELSE "planned" END AS status
            FROM schedule_tasks t JOIN schedule_weeks w ON w.user_id=t.user_id AND w.id=t.week_id
            JOIN schedule_rows r ON r.user_id=t.user_id AND r.week_id=t.week_id AND r.id=t.row_id
            WHERE t.user_id=? AND w.deleted_at IS NULL AND r.deleted_at IS NULL AND t.deleted_at IS NULL
            AND w.week_start BETWEEN SUBDATE(?,6) AND ADDDATE(?,6)
            AND ADDDATE(w.week_start,t.day_index-1) BETWEEN ? AND ADDDATE(?,6)
            ORDER BY date,r.sort_order LIMIT 201', [$this->user,$start,$start,$start,$start]);
        $books = $this->resources ? $this->books() : [];
        foreach ($tasks as &$task) {
            if (!$this->studyActions) unset($task['taskId']);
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
        return ['calendar'=>count($tasks)>200 ? null : $calendar, 'tasks'=>array_slice($tasks,0,200),'truncated'=>count($tasks)>200];
    }

    // Same UUIDv5 as deterministicId(WEEK_NAMESPACE, "local:" + weekStart) on the device.
    private static function weekId(string $start): string
    {
        $id = sha1(hex2bin('3a9e5c1d7b2f4e6a8c4d1f0b9a7e5c3d').'local:'.$start);
        $id[12] = '5';
        $id[16] = dechex((hexdec($id[16]) & 3) | 8);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(substr($id,0,32),4));
    }

    private function writer(): \Closure
    {
        $sync = new SyncService($this->db,new ChangeLog($this->db));
        $now = Clock::iso();
        return function (string $table, array $row) use ($sync,$now) {
            $row += ['id'=>Uuid::v4()];
            if ($table !== 'activityLogs') $row['updatedAt'] = $now;
            if (!in_array($table,['examResults','topicProgress'],true)) $row['createdAt'] ??= $now;
            $result = $sync->push($this->user,['deviceId'=>'zirve-mcp',
                'changes'=>[['table'=>$table,'op'=>'upsert','row'=>$row]]]);
            if (($result['results'][0]['status'] ?? '') !== 'applied') {
                throw new \DomainException('Eşitleme çakışması. İşlem kaydedilmedi.');
            }
            return $row['id'];
        };
    }

    public function saveExam(object $args): array
    {
        if (!$this->studyActions) throw new \DomainException('Deneme ekleme izni yok.');
        $summary = StudyExam::check($args);
        return $this->db->transaction(function () use ($args,$summary) {
            $this->db->fetchOne('SELECT id FROM users WHERE id=? FOR UPDATE', [$this->user]);
            $branch = $args->branch ?? null;
            $exam = ['name'=>$summary['name'],'date'=>$args->date,'type'=>$summary['type'],
                'kind'=>$branch ? 'branch' : 'full','note'=>''];
            if ($branch) $exam['branch'] = $branch;
            if ($args->track !== 'tyt') $exam['alan'] = $args->track;
            if ($this->db->fetchOne('SELECT id FROM exams WHERE user_id=? AND date=? AND name=? AND type=?
                AND branch <=> ? AND deleted_at IS NULL',[$this->user,$args->date,$exam['name'],$exam['type'],$branch])) {
                throw new \DomainException('Bu tarihte aynı deneme zaten var. Tekrar eklenmedi.');
            }
            $subjects = array_column($this->db->fetchAll('SELECT id,seed_key FROM subjects
                WHERE user_id=? AND deleted_at IS NULL',[$this->user]),'id','seed_key');
            $insert = $this->writer();
            $examId = $insert('exams',$exam);
            foreach ($args->rows as $row) {
                $subject = $branch ?? $subjects[$row->subject] ?? null;
                if (!$subject) throw new \DomainException('Önce Zirve’de dersleri eşitle. Deneme eklenmedi.');
                $insert('examResults',['examId'=>$examId,'subjectId'=>$subject,'correct'=>$row->correct,
                    'wrong'=>$row->wrong,'blank'=>$row->blank,'net'=>$row->correct - $row->wrong / 4]);
            }
            return ['saved'=>true] + $summary;
        });
    }

    // Merge overlapping inclusive ranges in start order, as in bookProgress.ts.
    private function withProgress(array $books): array
    {
        foreach ($books as &$book) $book += ['readPages'=>0,'lastPage'=>0];
        unset($book);
        $logs = $this->db->fetchAll("SELECT user_book_id, from_page, to_page FROM activity_logs
            WHERE user_id=? AND type='book_pages' AND deleted_at IS NULL ORDER BY from_page",[$this->user]);
        foreach ($logs as $log) {
            $id = $log['user_book_id'];
            if (!isset($books[$id]) || $log['from_page'] === null) continue;
            $start = max($books[$id]['lastPage'] + 1, (int)$log['from_page']);
            $end = min($books[$id]['totalPages'], (int)$log['to_page']);
            if ($end < $start) continue;
            $books[$id]['readPages'] += $end - $start + 1;
            $books[$id]['lastPage'] = $end;
        }
        return $books;
    }

    public function shelf(): array
    {
        return ['books'=>array_values($this->withProgress($this->books()))];
    }

    private function logPages(array $book, int $from, int $to, \Closure $write, ?string $taskId = null): array
    {
        $id = $book['userBookId'];
        if ($from < 1 || $from > $to || $to > $book['totalPages']) throw new \DomainException('Sayfa aralığı geçersiz.');
        $row = $this->db->fetchOne("SELECT * FROM user_books WHERE user_id=? AND id=? AND deleted_at IS NULL AND status='active' FOR UPDATE",[$this->user,$id]);
        if (!$row) throw new \DomainException('Kitap aktif değil.');
        $write('activityLogs',['type'=>'book_pages','source'=>$taskId ? 'task' : 'manual',
            'userBookId'=>$id,'fromPage'=>$from,'toPage'=>$to,'taskId'=>$taskId]);
        $progress = $this->withProgress([$id=>$book])[$id];
        $shelf = TableMap::toApi('userBooks',$row);
        $done = $progress['readPages'] >= $book['totalPages'];
        if ($done || !$shelf['startedAt']) {
            $shelf['startedAt'] ??= Clock::iso();
            if ($done) $shelf['status'] = 'completed';
            $write('userBooks',$shelf);
        }
        return ['saved'=>true,'book'=>$book['title'],'fromPage'=>$from,'toPage'=>$to,'readPages'=>$progress['readPages'],'done'=>$done];
    }

    private function lockTask(string $id): array
    {
        $row = $this->db->fetchOne('SELECT t.*, w.week_start, r.label FROM schedule_tasks t
            JOIN schedule_rows r ON r.id=t.row_id AND r.user_id=t.user_id AND r.week_id=t.week_id
            JOIN schedule_weeks w ON w.id=t.week_id AND w.user_id=t.user_id
            WHERE t.user_id=? AND t.id=? AND t.deleted_at IS NULL AND r.deleted_at IS NULL AND w.deleted_at IS NULL FOR UPDATE',
            [$this->user,$id]);
        if (!$row) throw new \DomainException('Görev bulunamadı.');
        return $row;
    }

    // The device recomputes page chains. The server must not leave one half updated.
    private function refuseChain(array $row): void
    {
        if ($this->db->fetchOne('SELECT id FROM schedule_page_chains WHERE user_id=? AND week_id=? AND row_id=? AND deleted_at IS NULL',
            [$this->user,$row['week_id'],$row['row_id']])) {
            throw new \DomainException('Sayfa zincirinin güncellenmesi için bu satırı Zirve’de düzenle.');
        }
    }

    private static function taskDate(array $row): string
    {
        return (new DateTimeImmutable($row['week_start']))->modify('+'.((int)$row['day_index']-1).' days')->format('Y-m-d');
    }

    /** Runs one plan edit with the user and the task locked. */
    private function editTask(string $id, \Closure $edit): array
    {
        if (!$this->planEdits) throw new \DomainException('Program düzenleme izni yok. Zirve bağlantısını yenile.');
        return $this->db->transaction(function () use ($id,$edit) {
            $this->db->fetchOne('SELECT id FROM users WHERE id=? FOR UPDATE',[$this->user]);
            $row = $this->lockTask($id);
            $this->refuseChain($row);
            return $edit($row,TableMap::toApi('scheduleTasks',$row),$this->writer());
        });
    }

    public function moveTask(string $id, string $date): array
    {
        return $this->editTask($id,function (array $row, array $task, \Closure $write) use ($date) {
            $from = self::taskDate($row);
            if ($row['completed_at']) throw new \DomainException('Tamamlanmış görev taşınamaz.');
            if ($from === $date) return ['saved'=>false,'alreadyThere'=>true];
            $subject = StudyCoach::subject($row['label']);
            $cache = [];
            [$task['weekId'],$task['rowId'],$task['dayIndex']] = $this->slot($date,$subject,$write,$cache,$row);
            $task['missedAt'] = null;
            $write('scheduleTasks',$task);
            return ['saved'=>true,'subject'=>$subject,'from'=>$from,'to'=>$date,'day'=>self::weekday($date)];
        });
    }

    // Like deleteTask on the device: recorded pages and reviews survive.
    public function deleteTask(string $id): array
    {
        return $this->editTask($id,function (array $row, array $task, \Closure $write) {
            $task['deletedAt'] = Clock::iso();
            $write('scheduleTasks',$task);
            return ['saved'=>true,'deleted'=>true,'subject'=>StudyCoach::subject($row['label']),'date'=>self::taskDate($row)];
        });
    }

    // Like setTaskStatus(pending) on the device: progress follows the visible state.
    public function reopenTask(string $id): array
    {
        return $this->editTask($id,function (array $row, array $task, \Closure $write) use ($id) {
            if (!$row['completed_at'] && !$row['missed_at']) return ['saved'=>false,'alreadyOpen'=>true];
            foreach ($this->db->fetchAll('SELECT * FROM activity_logs WHERE user_id=? AND task_id=? AND deleted_at IS NULL',
                [$this->user,$id]) as $log) {
                $write('activityLogs',['deletedAt'=>Clock::iso()] + TableMap::toApi('activityLogs',$log));
            }
            $task['completedAt'] = $task['missedAt'] = null;
            $write('scheduleTasks',$task);
            $bookId = $task['userBookId'] ?? null;
            $book = $bookId ? $this->books(false)[$bookId] ?? null : null;
            $shelf = $book ? $this->db->fetchOne("SELECT * FROM user_books WHERE user_id=? AND id=? AND status='completed'
                AND deleted_at IS NULL FOR UPDATE",[$this->user,$bookId]) : null;
            if ($shelf && $this->withProgress([$bookId=>$book])[$bookId]['readPages'] < $book['totalPages']) {
                $write('userBooks',['status'=>'active'] + TableMap::toApi('userBooks',$shelf));
            }
            return ['saved'=>true,'status'=>'planned','subject'=>StudyCoach::subject($row['label']),'date'=>self::taskDate($row)];
        });
    }

    public function examDate(): array
    {
        if (!$this->planEdits) throw new \DomainException('Sınav tarihi izni yok. Zirve bağlantısını yenile.');
        $row = $this->db->fetchOne('SELECT data FROM user_settings WHERE user_id=?',[$this->user]);
        $data = $row ? json_decode($row['data'],true) : [];
        $value = $data['examDate'] ?? null;
        $date = is_string($value) && preg_match('/^\d{4}-\d{2}-\d{2}/',$value,$m) ? $m[0] : null;
        if (!$date) return ['examDate'=>null,'summary'=>'Zirve’de kayıtlı sınav tarihi yok. Öğrenciye sor.'];
        $today = self::today();
        return ['examName'=>$data['examName'] ?? null,'examDate'=>$date,'track'=>$data['aytAlan'] ?? null,'today'=>$today,
            'daysLeft'=>(int)(new DateTimeImmutable($today))->diff(new DateTimeImmutable($date))->format('%r%a')];
    }

    private static function today(): string
    {
        return (new DateTimeImmutable('now',new \DateTimeZone('Europe/Istanbul')))->format('Y-m-d');
    }

    /** @param list<float> $nets oldest first */
    private static function trend(array $nets): array
    {
        return ['count'=>count($nets),'first'=>$nets[0],'last'=>end($nets),'change'=>round(end($nets)-$nets[0],2),
            'average'=>round(array_sum($nets)/count($nets),2),'best'=>max($nets)];
    }

    public function netTrend(string $track, ?string $branch): array
    {
        if (!$this->studyActions) throw new \DomainException('Deneme geçmişi izni yok.');
        if ($branch !== null && !str_starts_with($branch,$track === 'tyt' ? 'tyt-' : "ayt-$track-")) {
            throw new \DomainException('Branş ile alan uyuşmuyor.');
        }
        $where = $branch !== null ? "kind='branch' AND branch=?" : "COALESCE(kind,'full')='full' AND ".($track === 'tyt' ? "type='TYT'" : "type='AYT' AND alan=?");
        $params = $branch !== null ? [$branch] : ($track === 'tyt' ? [] : [$track]);
        $exams = array_reverse($this->db->fetchAll("SELECT id,name,date FROM exams WHERE user_id=? AND deleted_at IS NULL AND $where
            ORDER BY date DESC, created_at DESC, id DESC LIMIT 10",[$this->user,...$params]));
        $subjects = [];
        $points = [];
        foreach ($exams as $exam) {
            $rows = $branch !== null
                ? $this->db->fetchAll('SELECT subject_id AS subject, correct, wrong FROM exam_results
                    WHERE user_id=? AND exam_id=? AND subject_id=? AND deleted_at IS NULL',[$this->user,$exam['id'],$branch])
                : $this->db->fetchAll('SELECT s.seed_key AS subject, r.correct, r.wrong FROM exam_results r
                    JOIN subjects s ON s.user_id=r.user_id AND s.id=r.subject_id AND s.deleted_at IS NULL
                    WHERE r.user_id=? AND r.exam_id=? AND r.deleted_at IS NULL ORDER BY s.sort_order',[$this->user,$exam['id']]);
            $nets = [];
            foreach ($rows as $row) {
                // Separate geometry (30+10) and combined mathematics (40) stay comparable.
                $label = StudyCoach::subject(preg_replace('/-geometri$/','-matematik',$row['subject']));
                $nets[$label] = ($nets[$label] ?? 0) + $row['correct'] - $row['wrong'] / 4;
            }
            if (!$nets) continue;
            foreach ($nets as $label=>$net) $subjects[$label][] = $net;
            ksort($nets);
            $points[] = ['name'=>$exam['name'],'date'=>$exam['date'],'net'=>array_sum($nets),'key'=>implode('|',array_keys($nets))];
        }
        if (!$points) return ['count'=>0,'summary'=>'Bu türde eşitlenmiş sonuç yok.'];
        $key = end($points)['key'];
        $points = array_values(array_filter($points,static fn($p)=>$p['key'] === $key));
        foreach ($points as &$point) unset($point['key']);
        unset($point);
        $dersler = [];
        foreach ($subjects as $label=>$nets) $dersler[] = ['subject'=>$label] + self::trend($nets);
        return ['count'=>count($points),'order'=>'eskiden yeniye','exams'=>$points,
            'total'=>self::trend(array_column($points,'net')),'dersler'=>$dersler];
    }

    public function studySummary(string $from, string $to): array
    {
        if (!$this->studyActions) throw new \DomainException('İlerleme izni yok.');
        if ($from > $to || (new DateTimeImmutable($from))->diff(new DateTimeImmutable($to))->days > 91) {
            throw new \DomainException('En çok 92 günlük, sıralı bir tarih aralığı gönder.');
        }
        $empty = ['done'=>0,'missed'=>0,'planned'=>0];
        $total = $empty;
        $subjects = [];
        foreach ($this->db->fetchAll('SELECT r.label,
            CASE WHEN t.completed_at IS NOT NULL THEN "done" WHEN t.missed_at IS NOT NULL THEN "missed" ELSE "planned" END AS status, COUNT(*) AS n
            FROM schedule_tasks t JOIN schedule_weeks w ON w.user_id=t.user_id AND w.id=t.week_id
            JOIN schedule_rows r ON r.user_id=t.user_id AND r.week_id=t.week_id AND r.id=t.row_id
            WHERE t.user_id=? AND w.deleted_at IS NULL AND r.deleted_at IS NULL AND t.deleted_at IS NULL
            AND ADDDATE(w.week_start,t.day_index-1) BETWEEN ? AND ? GROUP BY r.label,status',[$this->user,$from,$to]) as $row) {
            $label = StudyCoach::subject($row['label']);
            $subjects[$label] ??= ['subject'=>$label] + $empty;
            $subjects[$label][$row['status']] += (int)$row['n'];
            $total[$row['status']] += (int)$row['n'];
        }
        // Timestamps are UTC. Türkiye is UTC+3 all year.
        $range = [$this->user,$from,$to];
        $logs = $this->db->fetchOne("SELECT COALESCE(SUM(IF(type='book_pages',to_page-from_page+1,0)),0) AS pages,
            COUNT(IF(type='topic_review',1,NULL)) AS reviews, COUNT(DISTINCT DATE(created_at + INTERVAL 3 HOUR)) AS days
            FROM activity_logs WHERE user_id=? AND deleted_at IS NULL AND DATE(created_at + INTERVAL 3 HOUR) BETWEEN ? AND ?",$range);
        $topics = $this->db->fetchOne('SELECT COUNT(*) AS n FROM topic_progress WHERE user_id=? AND done=1 AND deleted_at IS NULL
            AND DATE(done_at + INTERVAL 3 HOUR) BETWEEN ? AND ?',$range);
        return ['from'=>$from,'to'=>$to,'today'=>self::today(),'tasks'=>$total,'subjects'=>array_values($subjects),
            'loggedPages'=>(int)$logs['pages'],'topicReviews'=>(int)$logs['reviews'],
            'daysWithRecords'=>(int)$logs['days'],'topicsCompleted'=>(int)$topics['n']];
    }

    public function completeTask(string $id): array
    {
        if (!$this->studyActions) throw new \DomainException('Görev tamamlama izni yok.');
        return $this->db->transaction(function () use ($id) {
            $this->db->fetchOne('SELECT id FROM users WHERE id=? FOR UPDATE',[$this->user]);
            $row = $this->lockTask($id);
            if ($row['completed_at']) return ['saved'=>false,'alreadyDone'=>true];
            $this->refuseChain($row);
            $write = $this->writer();
            $task = TableMap::toApi('scheduleTasks',$row);
            if ($task['type'] === 'book') {
                $book = $this->books()[$task['userBookId']] ?? null;
                if (!$book) throw new \DomainException('Aktif kitap bulunamadı.');
                $this->logPages($book,(int)$task['fromPage'],(int)$task['toPage'],$write,$id);
            } elseif ($task['type'] === 'topic') {
                if (!$this->db->fetchOne('SELECT id FROM topics WHERE user_id=? AND id=? AND deleted_at IS NULL',[$this->user,$task['topicId']])) {
                    throw new \DomainException('Konu bulunamadı.');
                }
                $write('activityLogs',['type'=>'topic_review','source'=>'task','topicId'=>$task['topicId'],'taskId'=>$id]);
            }
            $task['completedAt'] = Clock::iso();
            $task['missedAt'] = null;
            $write('scheduleTasks',$task);
            return ['saved'=>true,'status'=>'done'];
        });
    }

    public function progress(string $subject): array
    {
        $topics = $this->sources($subject)['topics'];
        $done = array_flip(array_column($this->db->fetchAll('SELECT topic_id FROM topic_progress
            WHERE user_id=? AND done=1 AND deleted_at IS NULL',[$this->user]),'topic_id'));
        foreach ($topics as &$topic) $topic['done'] = isset($done[$topic['topicId']]);
        return ['topics'=>$topics];
    }

    public function record(object $args): array
    {
        if (!$this->studyActions) throw new \DomainException('Çalışma kaydı izni yok.');
        return $this->db->transaction(function () use ($args) {
            $this->db->fetchOne('SELECT id FROM users WHERE id=? FOR UPDATE', [$this->user]);
            $insert = $this->writer();
            if (isset($args->topicId)) {
                $topic = $this->db->fetchOne('SELECT t.name FROM topics t JOIN subjects s ON s.id=t.subject_id AND s.user_id=t.user_id
                    WHERE t.user_id=? AND t.id=? AND t.deleted_at IS NULL AND s.deleted_at IS NULL',[$this->user,$args->topicId]);
                if (!$topic) throw new \DomainException('Konu bulunamadı.');
                $old = $this->db->fetchOne('SELECT id,done FROM topic_progress WHERE user_id=? AND topic_id=? AND deleted_at IS NULL',
                    [$this->user,$args->topicId]);
                if ($old && $old['done']) return ['saved'=>false,'alreadyDone'=>true];
                $insert('topicProgress',['id'=>$old['id'] ?? Uuid::v4(),'topicId'=>$args->topicId,'done'=>true,'doneAt'=>Clock::iso()]);
                return ['saved'=>true,'topic'=>$topic['name']];
            }
            $book = $this->books()[$args->userBookId] ?? null;
            if (!$book || $args->fromPage > $args->toPage || $args->toPage > $book['totalPages']) {
                throw new \DomainException('Kitap veya sayfa aralığı geçersiz.');
            }
            $range = [$this->user,$args->userBookId,$args->fromPage,$args->toPage];
            if ($this->db->fetchOne("SELECT id FROM activity_logs WHERE user_id=? AND user_book_id=?
                AND from_page=? AND to_page=? AND type='book_pages' AND deleted_at IS NULL",$range)) {
                return ['saved'=>false,'alreadyRecorded'=>true];
            }
            return $this->logPages($book,$args->fromPage,$args->toPage,$insert);
        });
    }

    /**
     * Finds or creates the free cell for a date and subject.
     * @return array{string,string,int} week id, row id, day index
     */
    private function slot(string $date, string $subject, \Closure $insert, array &$rowsByWeek, ?array $current = null): array
    {
        $day = new DateTimeImmutable($date);
        $start = $day->modify('monday this week')->format('Y-m-d');
        $index = (int)$day->format('N');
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
        // A move inside one week stays on its own row even when two rows share a label.
        $rowId = $current && $current['week_id'] === $weekId ? $current['row_id'] : $rowsByWeek[$weekId][$subject] ?? null;
        if (!$rowId) {
            $order = $this->db->fetchOne('SELECT MAX(sort_order) AS last_row FROM schedule_rows WHERE user_id=? AND week_id=?',
                [$this->user,$weekId]);
            $rowId = $insert('scheduleRows',['weekId'=>$weekId,'label'=>$subject,'order'=>($order['last_row'] ?? -1)+1]);
            $rowsByWeek[$weekId][$subject] = $rowId;
        }
        if ($this->db->fetchOne('SELECT id FROM schedule_tasks WHERE user_id=? AND week_id=? AND row_id=?
            AND day_index=? AND deleted_at IS NULL', [$this->user,$weekId,$rowId,$index])) {
            throw new \DomainException($date.' için ders satırı dolu. Hiçbir değişiklik kaydedilmedi.');
        }
        return [$weekId,$rowId,$index];
    }

    public function add(array $days): array
    {
        if (!$this->canAdd) throw new \DomainException('Yeni görev izni yok.');
        return $this->db->transaction(function () use ($days) {
            $this->db->fetchOne('SELECT id FROM users WHERE id=? FOR UPDATE', [$this->user]);
            $insert = $this->writer();
            $rowsByWeek = [];
            foreach ($days as $day) {
                [$weekId,$rowId,$index] = $this->slot($day->date,$day->subject,$insert,$rowsByWeek);
                $insert('scheduleTasks',['weekId'=>$weekId,'rowId'=>$rowId,'dayIndex'=>$index] + $this->fields($day));
            }
            return ['saved'=>true,'added'=>count($days),'summary'=>array_map(
                static fn($d) => self::weekday($d->date).' · '.$d->subject.' · '.$d->task, $days
            )];
        });
    }
}
