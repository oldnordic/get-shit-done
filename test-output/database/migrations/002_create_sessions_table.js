/**
 * Migration 002: Create sessions table
 */

const { queryRun, transaction } = require('../connection');

/**
 * Apply migration - create sessions table
 */
function up() {
  return transaction(() => {
    queryRun(`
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
      )
    `);

    // Index for token lookups (authentication)
    queryRun("CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token)");

    // Index for finding user's active sessions
    queryRun("CREATE INDEX IF NOT EXISTS idx_sessions_user_active ON sessions(user_id, is_valid)");

    // Index for cleanup of expired sessions
    queryRun("CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at)");

    console.log('Migration 002: Sessions table created');
  });
}

/**
 * Rollback migration - drop sessions table
 */
function down() {
  return transaction(() => {
    queryRun("DROP INDEX IF EXISTS idx_sessions_expires_at");
    queryRun("DROP INDEX IF EXISTS idx_sessions_user_active");
    queryRun("DROP INDEX IF EXISTS idx_sessions_token");
    queryRun("DROP TABLE IF EXISTS sessions");

    console.log('Migration 002: Sessions table dropped');
  });
}

module.exports = { up, down };
