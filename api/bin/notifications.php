<?php

declare(strict_types=1);

/**
 * Hourly Web Push cron (design §6.1, §8.4).
 *
 * Usage:
 *   php api/bin/notifications.php [--dry-run] [--hour=N]
 *
 * Sends a payload-less push to every subscription whose chosen hour matches
 * the current Europe/Istanbul hour and that has not been sent today. The
 * output contains aggregate counters only; endpoint and user data never reach
 * stdout/stderr or the cron log.
 *
 * Cron (hourly at :05, server time):
 *   5 * * * * KOCLUK_CONFIG=/home/u2964068/kocluk-config.php \
 *     /usr/local/bin/php /home/u2964068/public_html/api/bin/notifications.php \
 *     >> /home/u2964068/kocluk-backups/notifications.log 2>&1
 *
 * Exit codes: 0 success, 1 runtime failure, 2 usage error.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit(1);
}

$root = dirname(__DIR__);
require $root . '/src/bootstrap.php';

$dryRun = in_array('--dry-run', $argv, true);
$hour = null;

foreach (array_slice($argv, 1) as $argument) {
    if (str_starts_with($argument, '--hour=')) {
        $value = substr($argument, strlen('--hour='));

        if (!ctype_digit($value)) {
            fwrite(STDERR, "--hour 0-23 olmalı.\n");
            exit(2);
        }

        $hour = (int) $value;

        if ($hour < 0 || $hour > 23) {
            fwrite(STDERR, "--hour 0-23 olmalı.\n");
            exit(2);
        }
    } elseif ($argument !== '--dry-run') {
        fwrite(STDERR, "Bilinmeyen seçenek: $argument\n");
        exit(2);
    }
}

try {
    $configPath = \Kocluk\Api\Support\ConfigFile::path($root);
    if ($configPath === null) {
        fwrite(STDERR, "config bulunamadı.\n");
        exit(1);
    }

    $config = require $configPath;

    if (!is_array($config)) {
        fwrite(STDERR, "HATA: Yapılandırma bir dizi döndürmeli: " . $configPath . "\n");
        exit(1);
    }

    \Kocluk\Api\Support\ConfigGuard::assertSafe(
        $config,
        \Kocluk\Api\Support\ConfigFile::isStagingContext($root),
        $configPath,
    );

    $db = \Kocluk\Api\Db\Database::connect(is_array($config['db'] ?? null) ? $config['db'] : []);
    $push = is_array($config['push'] ?? null) ? $config['push'] : [];
    $keyFile = is_string($push['private_key_file'] ?? null) ? $push['private_key_file'] : '';
    $subject = is_string($push['subject'] ?? null) && $push['subject'] !== ''
        ? $push['subject']
        : 'https://zirveacademy.com';

    if ($keyFile === '' || !is_file($keyFile)) {
        fwrite(STDERR, "VAPID private key bulunamadı.\n");
        exit(1);
    }

    $vapid = \Kocluk\Api\Push\Vapid::fromFile($keyFile, $subject);
    $subscriptions = new \Kocluk\Api\Push\PushSubscriptionService($db, $vapid);
    $scheduler = new \Kocluk\Api\Push\PushScheduler(
        $subscriptions,
        new \Kocluk\Api\Push\CurlPushSender($vapid),
    );

    $now = \Kocluk\Api\Support\Clock::now();
    $hour ??= (int) $now->setTimezone(new DateTimeZone('Europe/Istanbul'))->format('G');
    $counts = $scheduler->run($now, $hour, $dryRun);
} catch (Throwable $error) {
    fwrite(STDERR, 'HATA: Bildirimler çalıştırılamadı: ' . $error->getMessage() . "\n");
    exit(1);
}

fwrite(STDOUT, json_encode($counts, JSON_THROW_ON_ERROR) . "\n");
exit(0);
