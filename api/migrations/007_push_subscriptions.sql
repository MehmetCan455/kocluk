-- Web Push abonelikleri (payload'sız günlük geri sayım).
-- endpoint VARCHAR(1024) üzerinde doğrudan unique index yerine sha256 hash
-- kullanılır; MariaDB index boyutu ve utf8mb4 maliyeti nedeniyle.

CREATE TABLE IF NOT EXISTS `push_subscriptions` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` CHAR(36) NOT NULL,
    `endpoint` VARCHAR(1024) NOT NULL,
    `endpoint_hash` CHAR(64) NOT NULL,
    `hour` TINYINT UNSIGNED NOT NULL DEFAULT 20,
    `exam_date` DATE NULL,
    `last_sent_on` DATE NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_push_endpoint` (`endpoint_hash`),
    KEY `idx_push_due` (`hour`, `last_sent_on`),
    KEY `idx_push_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
