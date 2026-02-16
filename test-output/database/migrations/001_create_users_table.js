/**
 * Migration 001: Create users table
 */

const { queryRun, transaction } = require('../connection');

/**
 * Apply migration - create users table
 */
function up() {
  return transaction(() => {
    queryRun(`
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
      )
    `);

    // Create index on email for fast lookups
    queryRun("CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)");

    // Create index on active status for filtering
    queryRun("CREATE INDEX IF NOT EXISTS idx_users_active ON users(is_active, deleted_at)");

    console.log('Migration 001: Users table created');
  });
}

/**
 * Rollback migration - drop users table
 */
function down() {
  return transaction(() => {
    queryRun("DROP INDEX IF EXISTS idx_users_active");
    queryRun("DROP INDEX IF EXISTS idx_users_email");
    queryRun("DROP TABLE IF EXISTS users");

    console.log('Migration 001: Users table dropped');
  });
}

module.exports = { up, down };
