/**
 * Migration 004: Add additional user indexes
 */

const { queryRun, transaction } = require('../connection');

/**
 * Apply migration - add performance indexes
 */
function up() {
  return transaction(() => {
    // Composite index for admin user listing
    queryRun("CREATE INDEX IF NOT EXISTS idx_users_role_active ON users(role, is_active, deleted_at)");

    // Index for created_at sorting (pagination)
    queryRun("CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at DESC)");

    // Index for soft-delete queries
    queryRun("CREATE INDEX IF NOT EXISTS idx_users_deleted_at ON users(deleted_at)");

    // Unique index on email for soft-deleted users (allow email reuse after deletion)
    queryRun(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_active
      ON users(email)
      WHERE deleted_at IS NULL
    `);

    // Create schema migrations tracking table if not exists
    queryRun(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        version INTEGER NOT NULL UNIQUE,
        applied_at TEXT NOT NULL,
        rolled_back_at TEXT
      )
    `);

    // Record this migration
    queryRun("INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (4, datetime('now'))");

    console.log('Migration 004: Additional indexes added');
  });
}

/**
 * Rollback migration - drop additional indexes
 */
function down() {
  return transaction(() => {
    queryRun("DROP INDEX IF EXISTS idx_users_email_active");
    queryRun("DROP INDEX IF EXISTS idx_users_deleted_at");
    queryRun("DROP INDEX IF EXISTS idx_users_created_at");
    queryRun("DROP INDEX IF EXISTS idx_users_role_active");

    // Mark migration as rolled back
    queryRun("UPDATE schema_migrations SET rolled_back_at = datetime('now') WHERE version = 4");

    console.log('Migration 004: Additional indexes dropped');
  });
}

module.exports = { up, down };
