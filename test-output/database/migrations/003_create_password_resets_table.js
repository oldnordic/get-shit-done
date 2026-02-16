/**
 * Migration 003: Create password_resets table
 */

const { queryRun, transaction } = require('../connection');

/**
 * Apply migration - create password_resets table
 */
function up() {
  return transaction(() => {
    queryRun(`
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
      )
    `);

    // Index for token lookup during password reset
    queryRun("CREATE INDEX IF NOT EXISTS idx_password_resets_token ON password_resets(token)");

    // Index for finding user's active password reset requests
    queryRun("CREATE INDEX IF NOT EXISTS idx_password_resets_user_active ON password_resets(user_id, used)");

    // Index for cleanup of expired/used tokens
    queryRun("CREATE INDEX IF NOT EXISTS idx_password_resets_expires_at ON password_resets(expires_at)");

    console.log('Migration 003: Password resets table created');
  });
}

/**
 * Rollback migration - drop password_resets table
 */
function down() {
  return transaction(() => {
    queryRun("DROP INDEX IF EXISTS idx_password_resets_expires_at");
    queryRun("DROP INDEX IF EXISTS idx_password_resets_user_active");
    queryRun("DROP INDEX IF EXISTS idx_password_resets_token");
    queryRun("DROP TABLE IF EXISTS password_resets");

    console.log('Migration 003: Password resets table dropped');
  });
}

module.exports = { up, down };
