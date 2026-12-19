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
    public function __construct(private Database $db, private string $user, public readonly bool $canAdd) {}

    public function exams(): array
    {
        $exams = $this->db->fetchAll('SELECT id, type, date, alan, kind, branch FROM exams
            WHERE user_id=? AND deleted_at IS NULL ORDER BY date DESC, created_at DESC, id DESC LIMIT 5', [$this->user]);
        foreach ($exams as &$exam) {
            $exam['results'] = $this->db->fetchAll('SELECT s.seed_key AS subject, r.correct, r.wrong, r.blank,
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
        return ['count'=>$count, 'limit'=>5, 'summary'=>$count < 5
            ? "Zirve’de eşitlenmiş yalnızca $count deneme var."
            : "Son 5 eşitlenmiş deneme.", 'exams'=>$exams];
    }

    private static function weekday(string $date): string
    {
        return ['Pazar','Pazartesi','Salı','Çarşamba','Perşembe','Cuma','Cumartesi'][(int)(new DateTimeImmutable($date))->format('w')];
    }

    public function schedule(string $start): array
    {
        $tasks = $this->db->fetchAll('SELECT ADDDATE(w.week_start,t.day_index-1) AS date,
            r.label AS subject, t.type, t.title, t.from_page, t.to_page,
            CASE WHEN t.completed_at IS NOT NULL THEN "done" WHEN t.missed_at IS NOT NULL THEN "missed" ELSE "planned" END AS status
            FROM schedule_tasks t JOIN schedule_weeks w ON w.user_id=t.user_id AND w.id=t.week_id
            JOIN schedule_rows r ON r.user_id=t.user_id AND r.week_id=t.week_id AND r.id=t.row_id
            WHERE t.user_id=? AND w.deleted_at IS NULL AND r.deleted_at IS NULL AND t.deleted_at IS NULL
            AND w.week_start BETWEEN SUBDATE(?,6) AND ADDDATE(?,6)
            AND ADDDATE(w.week_start,t.day_index-1) BETWEEN ? AND ADDDATE(?,6)
            ORDER BY date,r.sort_order LIMIT 101', [$this->user,$start,$start,$start,$start]);
        foreach ($tasks as &$task) $task['subject'] = StudyCoach::subject($task['subject']);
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
                $insert('scheduleTasks',['weekId'=>$weekId,'rowId'=>$rowId,'dayIndex'=>$index,'type'=>'free','title'=>trim($day->task)]);
            }
            return ['saved'=>true,'added'=>count($days),'summary'=>array_map(
                static fn($d) => self::weekday($d->date).' · '.$d->subject.' · '.$d->task, $days
            )];
        });
    }
}
