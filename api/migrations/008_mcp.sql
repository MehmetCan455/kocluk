CREATE TABLE IF NOT EXISTS mcp_clients (
    id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    redirects TEXT NOT NULL,
    auth_method VARCHAR(32) NOT NULL,
    secret_hash CHAR(64) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mcp_grants (
    id CHAR(64) PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    client_id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    redirect_uri VARCHAR(512) NOT NULL,
    challenge CHAR(43) NOT NULL,
    can_add TINYINT NOT NULL DEFAULT 0,
    code_hash CHAR(64) UNIQUE,
    access_hash CHAR(64) UNIQUE,
    refresh_hash CHAR(64) UNIQUE,
    access_until DATETIME NULL,
    expires_at DATETIME NOT NULL,
    KEY mcp_user (user_id),
    KEY mcp_expiry (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
