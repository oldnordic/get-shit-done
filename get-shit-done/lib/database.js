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
 * v3: Added thread support columns (thread_id, parent_checkpoint_id) and checkpoint_threads table
 * v4: Added thread_approvals table for human-in-the-loop approval workflow
 * v5: Added self_check column to agent_handoffs for state verification
 * v6: Added compaction columns (compacted_from, compacted_at, is_summary) to agent_handoffs
 */
const SCHEMA_VERSION = 6;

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
  if (currentVersion < 3) {
    addThreadSupportColumns(db);
  }
  if (currentVersion < 4) {
    addApprovalSupportTable(db);
  }
  if (currentVersion < 5) {
    addSelfCheckColumn(db);
  }
  if (currentVersion < 6) {
    addCompactionColumns(db);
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

/**
 * Migration v3: Add thread support columns and checkpoint_threads table
 *
 * Adds two columns to agent_handoffs for thread linking:
 * - thread_id TEXT: UUID linking checkpoint to a thread (nullable)
 * - parent_checkpoint_id TEXT: UUID linking checkpoint to parent (nullable)
 *
 * Creates checkpoint_threads table for thread metadata:
 * - thread_id: Primary key
 * - phase_number, phase_name: Thread identification
 * - status: Thread state (created, active, waiting_approval, complete)
 * - created_at, updated_at, last_activity: Timestamps
 * - agent_sequence: JSON array of {checkpoint_id, agent_type, timestamp}
 * - total_checkpoints: Counter for checkpoints in thread
 * - token_usage: Total tokens used across thread
 * - completed_at: Timestamp when thread completed
 *
 * Creates indexes for efficient thread queries.
 * Uses ALTER TABLE ADD COLUMN which is safe for existing databases.
 *
 * @param {Database} db - Open database connection
 */
function addThreadSupportColumns(db) {
  // Check if columns already exist (defensive check)
  const columns = db.prepare('PRAGMA table_info(agent_handoffs)').all();
  const columnNames = new Set(columns.map((c) => c.name));

  if (columnNames.has('thread_id')) {
    // Migration already applied, just update version
    db.pragma('user_version = 3');
    return;
  }

  // Add thread support columns to agent_handoffs
  db.exec(`
    ALTER TABLE agent_handoffs ADD COLUMN thread_id TEXT;
    ALTER TABLE agent_handoffs ADD COLUMN parent_checkpoint_id TEXT;
  `);

  // Create checkpoint_threads table for thread metadata
  db.exec(`
    CREATE TABLE IF NOT EXISTS checkpoint_threads (
      thread_id TEXT PRIMARY KEY,
      phase_number TEXT NOT NULL,
      phase_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'created',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      agent_sequence TEXT NOT NULL DEFAULT '[]',
      total_checkpoints INTEGER DEFAULT 0,
      token_usage INTEGER DEFAULT 0,
      last_activity TEXT NOT NULL,
      completed_at TEXT
    );
  `);

  // Create indexes for thread queries
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_agent_handoffs_thread
      ON agent_handoffs(thread_id);
    CREATE INDEX IF NOT EXISTS idx_agent_handoffs_parent
      ON agent_handoffs(parent_checkpoint_id);
  `);

  // Set schema version to 3
  db.pragma('user_version = 3');
}

/**
 * Migration v4: Add thread_approvals table for human-in-the-loop workflow
 *
 * Creates thread_approvals table to track approval requests:
 * - approval_id: Primary key UUID
 * - thread_id: Foreign key to checkpoint_threads
 * - checkpoint_id: Foreign key to agent_handoffs
 * - approval_type: Type of approval (human-verify, decision, human-action)
 * - context_data: JSON string with approval context
 * - created_at: Timestamp when approval was requested
 * - status: Current status (pending, approved, rejected)
 * - user_response: User's response to approval request
 * - approved_at: Timestamp when approval was processed
 *
 * Indexes for efficient queries by thread_id and status.
 *
 * @param {Database} db - Open database connection
 */
function addApprovalSupportTable(db) {
  // Check if table already exists (defensive check)
  const tables = db.prepare(`
    SELECT name FROM sqlite_master
    WHERE type='table' AND name='thread_approvals'
  `).all();

  if (tables.length > 0) {
    // Migration already applied, just update version
    db.pragma('user_version = 4');
    return;
  }

  // Create thread_approvals table
  db.exec(`
    CREATE TABLE IF NOT EXISTS thread_approvals (
      approval_id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL,
      checkpoint_id TEXT NOT NULL,
      approval_type TEXT NOT NULL,
      context_data TEXT NOT NULL,
      created_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      user_response TEXT,
      approved_at TEXT,
      FOREIGN KEY (thread_id) REFERENCES checkpoint_threads(thread_id),
      FOREIGN KEY (checkpoint_id) REFERENCES agent_handoffs(checkpoint_id)
    );

    CREATE INDEX IF NOT EXISTS idx_thread_approvals_thread
      ON thread_approvals(thread_id, status);
  `);

  // Set schema version to 4
  db.pragma('user_version = 4');
}

/**
 * Migration v5: Add self_check column to agent_handoffs table
 *
 * Adds one column for state verification metadata:
 * - self_check TEXT: JSON string with verified_at, files array, git object
 *
 * Uses ALTER TABLE ADD COLUMN which is safe for existing databases.
 * Column is nullable to preserve existing records.
 *
 * @param {Database} db - Open database connection
 */
function addSelfCheckColumn(db) {
  // Check if column already exists (defensive check)
  const columns = db.prepare('PRAGMA table_info(agent_handoffs)').all();
  const columnNames = new Set(columns.map((c) => c.name));

  if (columnNames.has('self_check')) {
    // Migration already applied, just update version
    db.pragma('user_version = 5');
    return;
  }

  // Add self_check column
  db.exec(`
    ALTER TABLE agent_handoffs ADD COLUMN self_check TEXT;
  `);

  // Set schema version to 5
  db.pragma('user_version = 5');
}

/**
 * Migration v6: Add compaction columns to agent_handoffs table
 *
 * Adds three columns for progressive checkpoint compaction:
 * - compacted_from TEXT: JSON array of checkpoint IDs merged into this summary
 * - compacted_at TEXT: ISO timestamp when compaction occurred
 * - is_summary INTEGER: Boolean flag (0=false, 1=true) marking summary checkpoints
 *
 * Uses ALTER TABLE ADD COLUMN which is safe for existing databases.
 * Columns are nullable to preserve existing records.
 *
 * @param {Database} db - Open database connection
 */
function addCompactionColumns(db) {
  // Check if columns already exist (defensive check)
  const columns = db.prepare('PRAGMA table_info(agent_handoffs)').all();
  const columnNames = new Set(columns.map((c) => c.name));

  if (columnNames.has('compacted_from')) {
    // Migration already applied, just update version
    db.pragma('user_version = 6');
    return;
  }

  // Add compaction columns
  db.exec(`
    ALTER TABLE agent_handoffs ADD COLUMN compacted_from TEXT;
    ALTER TABLE agent_handoffs ADD COLUMN compacted_at TEXT;
    ALTER TABLE agent_handoffs ADD COLUMN is_summary INTEGER DEFAULT 0;
  `);

  // Set schema version to 6
  db.pragma('user_version = 6');
}

module.exports = {
  initDatabase,
  SCHEMA_VERSION,
  addSelfCheckColumn,
  addCompactionColumns
};
