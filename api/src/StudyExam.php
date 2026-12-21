<?php

declare(strict_types=1);

namespace Kocluk\Api;

/** Same question counts as examConfig.ts and branchConfig.ts. Never infer D/Y/B from net. */
final class StudyExam
{
    public const BRANCHES = [
        'tyt-turkce'=>40, 'tyt-sosyal'=>20, 'tyt-matematik'=>40, 'tyt-fen'=>20,
        'ayt-sayisal-matematik'=>40, 'ayt-sayisal-fen'=>40, 'ayt-ea-matematik'=>40,
        'ayt-ea-edebiyat-sosyal-1'=>40, 'ayt-sozel-edebiyat-sosyal-1'=>40, 'ayt-sozel-sosyal-2'=>40,
    ];

    private const LITERATURE = ['ayt-edebiyat'=>24, 'ayt-tarih-1'=>10, 'ayt-cografya-1'=>6];

    public static function check(object $args): array
    {
        $track = $args->track;
        $branch = $args->branch ?? null;
        $type = $track === 'tyt' ? 'TYT' : 'AYT';
        $prefix = $type === 'TYT' ? 'tyt-' : 'ayt-';
        $rows = [];
        foreach ($args->rows as $row) {
            if (isset($rows[$row->subject])) throw new \DomainException('Aynı ders iki kez girildi.');
            $rows[$row->subject] = $row;
        }
        $math = isset($rows[$prefix.'geometri'])
            ? [$prefix.'matematik'=>30,$prefix.'geometri'=>10] : [$prefix.'matematik'=>40];
        if ($branch !== null) {
            if (!isset(self::BRANCHES[$branch]) || !str_starts_with($branch, $track === 'tyt' ? 'tyt-' : "ayt-$track-")) {
                throw new \DomainException('Branş ile alan uyuşmuyor.');
            }
            $expected = [$branch=>self::BRANCHES[$branch]];
        } else {
            $expected = match ($track) {
                'tyt' => $math + ['tyt-turkce'=>40,'tyt-tarih'=>5,'tyt-cografya'=>5,'tyt-felsefe'=>5,
                    'tyt-din-kulturu'=>5,'tyt-fizik'=>7,'tyt-kimya'=>7,'tyt-biyoloji'=>6],
                'sayisal' => $math + ['ayt-fizik'=>14,'ayt-kimya'=>13,'ayt-biyoloji'=>13],
                'ea' => $math + self::LITERATURE,
                'sozel' => self::LITERATURE + ['ayt-tarih-2'=>11,'ayt-cografya-2'=>11,'ayt-felsefe-grubu'=>12,'ayt-din-kulturu'=>6],
            };
        }
        $results = [];
        foreach ($expected as $key=>$count) {
            $row = $rows[$key] ?? null;
            if (!$row || $row->correct + $row->wrong + $row->blank !== $count) {
                throw new \DomainException(StudyCoach::subject($key)." için doğru, yanlış ve boş toplamı $count olmalı. Eksik bilgiyi sor.");
            }
            $results[] = ['subject'=>StudyCoach::subject($key), 'correct'=>$row->correct,
                'wrong'=>$row->wrong, 'blank'=>$row->blank, 'net'=>$row->correct - $row->wrong / 4];
        }
        if (array_diff_key($rows,$expected)) throw new \DomainException('Fazladan ders var. Alanı ve branşı kontrol et.');
        return ['saved'=>false, 'name'=>trim($args->name), 'date'=>$args->date, 'type'=>$type,
            'results'=>$results, 'total'=>array_sum(array_column($results,'net'))];
    }
}
