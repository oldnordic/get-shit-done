-- ============================================
-- User Authentication Service Database Schema
-- ============================================

-- Enable foreign keys
PRAGMA foreign_keys = ON;

-- Enable WAL mode for better concurrency
PRAGMA journal_mode = WAL;

-- ============================================
-- Users Table
-- ============================================
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    first_name TEXT,
    last_name TEXT,
    role TEXT DEFAULT 'user' CHECK(role IN ('user', 'admin', 'moderator')),
    is_active INTEGER DEFAULT 1 CHECK(is_active IN (0, 1)),
    email_verified INTEGER DEFAULT 0 CHECK(email_verified IN (0, 1)),
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    deleted_at TEXT
);

-- User indexes
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_active ON users(is_active, deleted_at);
CREATE INDEX IF NOT EXISTS idx_users_role_active ON users(role, is_active, deleted_at);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_users_deleted_at ON users(deleted_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_active
    ON users(email) WHERE deleted_at IS NULL;

-- ============================================
-- Sessions Table
-- ============================================
CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    token TEXT NOT NULL UNIQUE,
    refresh_token TEXT UNIQUE,
    user_agent TEXT,
    ip_address TEXT,
    expires_at TEXT NOT NULL,
    last_used_at TEXT,
    is_valid INTEGER DEFAULT 1 CHECK(is_valid IN (0, 1)),
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Session indexes
CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token);
CREATE INDEX IF NOT EXISTS idx_sessions_user_active ON sessions(user_id, is_valid);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

-- ============================================
-- Password Resets Table
-- ============================================
CREATE TABLE IF NOT EXISTS password_resets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    token TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    used INTEGER DEFAULT 0 CHECK(used IN (0, 1)),
    used_at TEXT,
    ip_address TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Password reset indexes
CREATE INDEX IF NOT EXISTS idx_password_resets_token ON password_resets(token);
CREATE INDEX IF NOT EXISTS idx_password_resets_user_active ON password_resets(user_id, used);
CREATE INDEX IF NOT EXISTS idx_password_resets_expires_at ON password_resets(expires_at);

-- ============================================
-- Schema Migrations Table
-- ============================================
CREATE TABLE IF NOT EXISTS schema_migrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    version INTEGER NOT NULL UNIQUE,
    applied_at TEXT NOT NULL,
    rolled_back_at TEXT
);

-- ============================================
-- Triggers
-- ============================================

-- Update updated_at timestamp on user update
CREATE TRIGGER IF NOT EXISTS update_users_timestamp
AFTER UPDATE ON users
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
    UPDATE users SET updated_at = datetime('now') WHERE id = NEW.id;
END;

-- ============================================
-- Views
-- ============================================

-- Active users view (excludes soft-deleted)
CREATE VIEW IF NOT EXISTS active_users AS
SELECT
    id,
    email,
    first_name,
    last_name,
    role,
    is_active,
    email_verified,
    created_at,
    updated_at
FROM users
WHERE deleted_at IS NULL;

-- Active sessions view
CREATE VIEW IF NOT EXISTS active_sessions AS
SELECT
    s.id,
    s.user_id,
    s.token,
    s.user_agent,
    s.ip_address,
    s.expires_at,
    s.last_used_at,
    s.created_at,
    u.email,
    u.role
FROM sessions s
JOIN users u ON s.user_id = u.id
WHERE s.is_valid = 1 AND s.expires_at > datetime('now') AND u.deleted_at IS NULL;
