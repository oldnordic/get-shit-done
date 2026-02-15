/**
 * Database module for GSD Agent Handoff System
 *
 * Provides SQLite database initialization and schema management for
 * agent checkpoint persistence. Uses better-sqlite3 for synchronous
 * operations, enabling reliable orchestrator patterns.
 *
 * Schema:
 * - agent_handoffs: Checkpoint data for agent handoffs
 * - agent_sessions: Agent lifecycle and lineage tracking
 * - agent_messages: Inter-agent communication (future pub/sub)
 *
 * @module get-shit-done/lib/database
 */

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

/**
 * Current schema version - increment when schema changes
 * Stored in SQLite user_version pragma for migration tracking
 * v2: Added error context columns (last_error, failed_step, retry_count) to agent_handoffs
 */
const SCHEMA_VERSION = 2;

/**
 * Initialize the GSD agents database
 *
 * Creates .planning directory if missing, opens the database,
 * enables WAL mode for concurrent access, and initializes schema
 * if this is a new database or schema version is outdated.
 *
 * Runs migrations incrementally based on current schema version.
 *
 * @param {string} cwd - Current working directory (typically process.cwd())
 * @returns {Database} Open database connection (caller is responsible for closing)
 * @throws {Error} If database cannot be opened or schema creation fails
 */
function initDatabase(cwd) {
  const planningDir = path.join(cwd, '.planning');
  const dbPath = path.join(planningDir, 'agents.db');

  // Ensure .planning directory exists
  fs.mkdirSync(planningDir, { recursive: true });

  // Open database (creates if doesn't exist)
  const db = new Database(dbPath);

  // Enable WAL mode for concurrent read access during writes
  // Critical for orchestrator patterns where agent processes spawn quickly
  db.pragma('journal_mode = WAL');

  // Check current schema version
  const currentVersion = db.pragma('user_version', { simple: true });

  // Run migrations incrementally
  if (currentVersion < 1) {
    createSchema(db);
  }
  if (currentVersion < 2) {
    addErrorContextColumns(db);
  }

  return db;
}

/**
 * Create database schema
 *
 * Creates three tables with appropriate indexes:
 * - agent_handoffs: Main checkpoint storage
 * - agent_sessions: Agent lifecycle and lineage
 * - agent_messages: Future pub/sub messaging
 *
 * @param {Database} db - Open database connection
 */
function createSchema(db) {
  db.exec(`
    -- agent_handoffs: Main checkpoint storage
    CREATE TABLE IF NOT EXISTS agent_handoffs (
      checkpoint_id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      agent_type TEXT NOT NULL,
      phase TEXT,
      plan TEXT,
      checkpointed_at TEXT NOT NULL,
      work_summary TEXT NOT NULL,
      pending_tasks TEXT NOT NULL,
      context_for_resume TEXT NOT NULL,
      decisions_made TEXT,
      files_modified TEXT,
      token_count INTEGER,
      status TEXT NOT NULL DEFAULT 'active',
      resumed_at TEXT,
      resumed_by_agent_id TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_agent_handoffs_agent_id
      ON agent_handoffs(agent_id);
    CREATE INDEX IF NOT EXISTS idx_agent_handoffs_status
      ON agent_handoffs(status);

    -- agent_sessions: Track agent lifecycle and lineage
    CREATE TABLE IF NOT EXISTS agent_sessions (
      agent_id TEXT PRIMARY KEY,
      agent_type TEXT NOT NULL,
      parent_agent_id TEXT,
      phase TEXT,
      plan TEXT,
      status TEXT NOT NULL DEFAULT 'spawned',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      first_checkpoint_id TEXT,
      last_checkpoint_id TEXT,
      checkpoint_count INTEGER DEFAULT 0,
      total_tokens_used INTEGER DEFAULT 0,
      FOREIGN KEY (parent_agent_id) REFERENCES agent_sessions(agent_id)
    );

    CREATE INDEX IF NOT EXISTS idx_agent_sessions_parent
      ON agent_sessions(parent_agent_id);

    -- agent_messages: Pub/sub for future inter-agent communication
    CREATE TABLE IF NOT EXISTS agent_messages (
      message_id TEXT PRIMARY KEY,
      from_agent_id TEXT NOT NULL,
      to_agent_id TEXT NOT NULL,
      message_type TEXT NOT NULL,
      payload TEXT NOT NULL,
      created_at TEXT NOT NULL,
      read_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_agent_messages_to_agent
      ON agent_messages(to_agent_id, read_at);
  `);

  // Set schema version
  db.pragma(`user_version = ${SCHEMA_VERSION}`);
}

/**
 * Migration v2: Add error context columns to agent_handoffs table
 *
 * Adds three columns for error recovery context:
 * - last_error TEXT: Error message from failed operation
 * - failed_step TEXT: Name of the operation that failed
 * - retry_count INTEGER: Number of retry attempts made
 *
 * Uses ALTER TABLE ADD COLUMN which is safe for existing databases.
 * Columns are nullable to preserve existing records.
 *
 * @param {Database} db - Open database connection
 */
function addErrorContextColumns(db) {
  // Check if columns already exist (defensive check)
  const columns = db.prepare('PRAGMA table_info(agent_handoffs)').all();
  const columnNames = new Set(columns.map((c) => c.name));

  if (columnNames.has('last_error')) {
    // Migration already applied, just update version
    db.pragma('user_version = 2');
    return;
  }

  // Add error context columns
  db.exec(`
    ALTER TABLE agent_handoffs ADD COLUMN last_error TEXT;
    ALTER TABLE agent_handoffs ADD COLUMN failed_step TEXT;
    ALTER TABLE agent_handoffs ADD COLUMN retry_count INTEGER;
  `);

  // Set schema version to 2
  db.pragma('user_version = 2');
}

module.exports = {
  initDatabase,
  SCHEMA_VERSION
};
