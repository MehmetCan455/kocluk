CREATE TABLE IF NOT EXISTS photo_sync (
    user_id CHAR(36) NOT NULL,
    id CHAR(36) NOT NULL,
    revision INT UNSIGNED NOT NULL,
    payload MEDIUMTEXT NULL,
    size_bytes INT UNSIGNED NOT NULL,
    PRIMARY KEY (user_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
