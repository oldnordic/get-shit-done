/**
 * Progress tracking storage module for GSD
 *
 * Provides SQLite-based persistence for progress tracking including:
 * - Task progress records
 * - Phase progress summaries
 * - Checkpoint logs
 * - Progress metrics
 *
 * @module get-shit-done/lib/progress/storage
 */

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const { randomUUID } = require('crypto');

/**
 * Current schema version for progress database
 * Increment when schema changes and add migration function
 */
const PROGRESS_SCHEMA_VERSION = 1;

/**
 * Database connection cache
 * @type {Database|null}
 */
let dbConnection = null;

/**
 * Database file path
 * @type {string|null}
 */
let dbPath = null;

/**
 * Initialize the progress database
 *
 * Creates the progress database in .planning directory,
 * enables WAL mode, and initializes schema if needed.
 *
 * @param {string} cwd - Current working directory
 * @returns {Database} Open database connection
 * @throws {Error} If database cannot be opened or created
 */
function initProgressDatabase(cwd = process.cwd()) {
  if (dbConnection) {
    return dbConnection;
  }

  const planningDir = path.join(cwd, '.planning');
  dbPath = path.join(planningDir, 'progress.db');

  // Ensure .planning directory exists
  fs.mkdirSync(planningDir, { recursive: true });

  // Open database
  const db = new Database(dbPath);

  // Enable WAL mode for concurrent access
  db.pragma('journal_mode = WAL');

  // Check schema version
  const currentVersion = db.pragma('user_version', { simple: true });

  // Initialize schema if needed
  if (currentVersion < PROGRESS_SCHEMA_VERSION) {
    createProgressSchema(db);
  }

  dbConnection = db;
  return db;
}

/**
 * Close the database connection
 *
 * Should be called when done with the database to release resources.
 */
function closeProgressDatabase() {
  if (dbConnection) {
    dbConnection.close();
    dbConnection = null;
    dbPath = null;
  }
}

/**
 * Get or create database connection
 *
 * @returns {Database} Database connection
 * @throws {Error} If database not initialized
 */
function getDatabase() {
  if (!dbConnection) {
    throw new Error('Progress database not initialized. Call initProgressDatabase() first.');
  }
  return dbConnection;
}

/**
 * Create progress tracking schema
 *
 * Creates tables for:
 * - task_progress: Individual task tracking
 * - phase_progress: Phase-level summaries
 * - checkpoint_logs: Checkpoint event logging
 * - progress_metrics: Analytics metrics
 *
 * @param {Database} db - Database connection
 */
function createProgressSchema(db) {
  db.exec(`
    -- Task progress table
    CREATE TABLE IF NOT EXISTS task_progress (
      id TEXT PRIMARY KEY,
      phase TEXT NOT NULL,
      plan TEXT NOT NULL,
      task_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      started_at TEXT,
      completed_at TEXT,
      token_count INTEGER DEFAULT 0,
      agent_id TEXT,
      checkpoint_id TEXT,
      error_message TEXT,
      retry_count INTEGER DEFAULT 0,
      metadata TEXT DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_task_progress_phase
      ON task_progress(phase);
    CREATE INDEX IF NOT EXISTS idx_task_progress_phase_plan
      ON task_progress(phase, plan);
    CREATE INDEX IF NOT EXISTS idx_task_progress_status
      ON task_progress(status);
    CREATE INDEX IF NOT EXISTS idx_task_progress_agent
      ON task_progress(agent_id);

    -- Phase progress table
    CREATE TABLE IF NOT EXISTS phase_progress (
      phase TEXT PRIMARY KEY,
      phase_name TEXT,
      total_plans INTEGER DEFAULT 0,
      completed_plans INTEGER DEFAULT 0,
      total_tasks INTEGER DEFAULT 0,
      completed_tasks INTEGER DEFAULT 0,
      blocked_tasks INTEGER DEFAULT 0,
      progress_percentage REAL DEFAULT 0,
      started_at TEXT,
      completed_at TEXT,
      total_token_usage INTEGER DEFAULT 0,
      estimated_remaining_tokens INTEGER,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Checkpoint logs table
    CREATE TABLE IF NOT EXISTS checkpoint_logs (
      checkpoint_id TEXT PRIMARY KEY,
      timestamp TEXT NOT NULL,
      phase TEXT,
      plan TEXT,
      token_count INTEGER NOT NULL,
      reason TEXT NOT NULL,
      agent_type TEXT,
      agent_id TEXT,
      pending_tasks TEXT,
      resumed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_checkpoint_logs_timestamp
      ON checkpoint_logs(timestamp);
    CREATE INDEX IF NOT EXISTS idx_checkpoint_logs_phase
      ON checkpoint_logs(phase);
    CREATE INDEX IF NOT EXISTS idx_checkpoint_logs_reason
      ON checkpoint_logs(reason);

    -- Progress metrics table
    CREATE TABLE IF NOT EXISTS progress_metrics (
      metric_id TEXT PRIMARY KEY,
      phase TEXT NOT NULL,
      metric_type TEXT NOT NULL,
      metric_value REAL NOT NULL,
      metric_unit TEXT,
      metadata TEXT DEFAULT '{}',
      recorded_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_progress_metrics_phase
      ON progress_metrics(phase);
    CREATE INDEX IF NOT EXISTS idx_progress_metrics_type
      ON progress_metrics(metric_type);
    CREATE INDEX IF NOT EXISTS idx_progress_metrics_recorded
      ON progress_metrics(recorded_at);
  `);

  // Set schema version
  db.pragma(`user_version = ${PROGRESS_SCHEMA_VERSION}`);
}

/**
 * Save task progress
 *
 * Inserts new task progress or updates existing task.
 *
 * @param {Object} taskData - Task progress data
 * @param {string} [taskData.id] - Task ID (generated if not provided)
 * @param {string} taskData.phase - Phase identifier
 * @param {string} taskData.plan - Plan identifier
 * @param {string} taskData.task_name - Task name
 * @param {string} [taskData.status='pending'] - Task status
 * @param {string|null} [taskData.started_at=null] - Start timestamp
 * @param {string|null} [taskData.completed_at=null] - Completion timestamp
 * @param {number} [taskData.token_count=0] - Token count
 * @param {string|null} [taskData.agent_id=null] - Agent ID
 * @param {string|null} [taskData.checkpoint_id=null] - Checkpoint ID
 * @param {string|null} [taskData.error_message=null] - Error message
 * @param {number} [taskData.retry_count=0] - Retry count
 * @param {Object} [taskData.metadata={}] - Additional metadata
 * @returns {Object} Saved task progress with generated fields
 * @throws {Error} If required fields are missing or database operation fails
 */
function saveTaskProgress(taskData) {
  const db = getDatabase();

  // Validate required fields
  if (!taskData.phase || !taskData.plan || !taskData.task_name) {
    throw new Error('Required fields: phase, plan, task_name');
  }

  // Generate ID if not provided
  const id = taskData.id || randomUUID();
  const now = new Date().toISOString();

  // Prepare metadata JSON
  const metadata = typeof taskData.metadata === 'string'
    ? taskData.metadata
    : JSON.stringify(taskData.metadata || {});

  // Upsert task progress
  const stmt = db.prepare(`
    INSERT INTO task_progress (
      id, phase, plan, task_name, status, started_at, completed_at,
      token_count, agent_id, checkpoint_id, error_message, retry_count,
      metadata, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      status = excluded.status,
      started_at = COALESCE(excluded.started_at, task_progress.started_at),
      completed_at = excluded.completed_at,
      token_count = excluded.token_count,
      agent_id = excluded.agent_id,
      checkpoint_id = excluded.checkpoint_id,
      error_message = excluded.error_message,
      retry_count = excluded.retry_count,
      metadata = excluded.metadata,
      updated_at = excluded.updated_at
  `);

  stmt.run(
    id,
    taskData.phase,
    taskData.plan,
    taskData.task_name,
    taskData.status || 'pending',
    taskData.started_at || null,
    taskData.completed_at || null,
    taskData.token_count || 0,
    taskData.agent_id || null,
    taskData.checkpoint_id || null,
    taskData.error_message || null,
    taskData.retry_count || 0,
    metadata,
    now,
    now
  );

  return getTaskProgressById(id);
}

/**
 * Get task progress by ID
 *
 * @param {string} id - Task progress ID
 * @returns {Object|null} Task progress or null if not found
 */
function getTaskProgressById(id) {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM task_progress WHERE id = ?');
  const row = stmt.get(id);

  if (!row) return null;

  return parseTaskProgressRow(row);
}

/**
 * Get task progress by phase, plan, and task name
 *
 * @param {string} phase - Phase identifier
 * @param {string} plan - Plan identifier
 * @param {string} taskName - Task name
 * @returns {Object|null} Task progress or null if not found
 */
function getTaskProgress(phase, plan, taskName) {
  const db = getDatabase();
  const stmt = db.prepare(
    'SELECT * FROM task_progress WHERE phase = ? AND plan = ? AND task_name = ?'
  );
  const row = stmt.get(phase, plan, taskName);

  if (!row) return null;

  return parseTaskProgressRow(row);
}

/**
 * Query task progress with filters
 *
 * @param {Object} options - Query options
 * @param {string|null} [options.phase=null] - Filter by phase
 * @param {string|null} [options.plan=null] - Filter by plan
 * @param {string|null} [options.status=null] - Filter by status
 * @param {string|null} [options.agent_id=null] - Filter by agent ID
 * @param {number|null} [options.limit=null] - Limit results
 * @param {number} [options.offset=0] - Offset for pagination
 * @param {string} [options.sort_by='started_at'] - Sort field
 * @param {string} [options.sort_order='DESC'] - Sort order (ASC/DESC)
 * @returns {Array<Object>} Array of task progress records
 */
function queryTaskProgress(options = {}) {
  const db = getDatabase();

  const {
    phase = null,
    plan = null,
    status = null,
    agent_id = null,
    limit = null,
    offset = 0,
    sort_by = 'started_at',
    sort_order = 'DESC'
  } = options;

  // Build query with filters
  const conditions = [];
  const params = [];

  if (phase) {
    conditions.push('phase = ?');
    params.push(phase);
  }
  if (plan) {
    conditions.push('plan = ?');
    params.push(plan);
  }
  if (status) {
    conditions.push('status = ?');
    params.push(status);
  }
  if (agent_id) {
    conditions.push('agent_id = ?');
    params.push(agent_id);
  }

  const whereClause = conditions.length > 0
    ? 'WHERE ' + conditions.join(' AND ')
    : '';

  // Validate sort field to prevent SQL injection
  const validSortFields = ['id', 'phase', 'plan', 'task_name', 'status', 'started_at', 'completed_at', 'token_count', 'created_at', 'updated_at'];
  const safeSortBy = validSortFields.includes(sort_by) ? sort_by : 'started_at';
  const safeSortOrder = sort_order.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

  let query = `
    SELECT * FROM task_progress
    ${whereClause}
    ORDER BY ${safeSortBy} ${safeSortOrder}
  `;

  if (limit) {
    query += ` LIMIT ${parseInt(limit, 10)} OFFSET ${parseInt(offset, 10)}`;
  }

  const stmt = db.prepare(query);
  const rows = stmt.all(...params);

  return rows.map(parseTaskProgressRow);
}

/**
 * Save phase progress
 *
 * @param {Object} phaseData - Phase progress data
 * @param {string} phaseData.phase - Phase identifier
 * @param {string|null} [phaseData.phase_name=null] - Phase name
 * @param {number} [phaseData.total_plans=0] - Total plans
 * @param {number} [phaseData.completed_plans=0] - Completed plans
 * @param {number} [phaseData.total_tasks=0] - Total tasks
 * @param {number} [phaseData.completed_tasks=0] - Completed tasks
 * @param {number} [phaseData.blocked_tasks=0] - Blocked tasks
 * @param {number} [phaseData.progress_percentage=0] - Progress percentage
 * @param {string|null} [phaseData.started_at=null] - Start timestamp
 * @param {string|null} [phaseData.completed_at=null] - Completion timestamp
 * @param {number} [phaseData.total_token_usage=0] - Total token usage
 * @param {number|null} [phaseData.estimated_remaining_tokens=null] - Estimated remaining
 * @returns {Object} Saved phase progress
 */
function savePhaseProgress(phaseData) {
  const db = getDatabase();

  if (!phaseData.phase) {
    throw new Error('Required field: phase');
  }

  const now = new Date().toISOString();

  const stmt = db.prepare(`
    INSERT INTO phase_progress (
      phase, phase_name, total_plans, completed_plans, total_tasks,
      completed_tasks, blocked_tasks, progress_percentage, started_at,
      completed_at, total_token_usage, estimated_remaining_tokens, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(phase) DO UPDATE SET
      phase_name = excluded.phase_name,
      total_plans = excluded.total_plans,
      completed_plans = excluded.completed_plans,
      total_tasks = excluded.total_tasks,
      completed_tasks = excluded.completed_tasks,
      blocked_tasks = excluded.blocked_tasks,
      progress_percentage = excluded.progress_percentage,
      started_at = COALESCE(excluded.started_at, phase_progress.started_at),
      completed_at = excluded.completed_at,
      total_token_usage = excluded.total_token_usage,
      estimated_remaining_tokens = excluded.estimated_remaining_tokens,
      updated_at = excluded.updated_at
  `);

  stmt.run(
    phaseData.phase,
    phaseData.phase_name || null,
    phaseData.total_plans || 0,
    phaseData.completed_plans || 0,
    phaseData.total_tasks || 0,
    phaseData.completed_tasks || 0,
    phaseData.blocked_tasks || 0,
    phaseData.progress_percentage || 0,
    phaseData.started_at || null,
    phaseData.completed_at || null,
    phaseData.total_token_usage || 0,
    phaseData.estimated_remaining_tokens || null,
    now
  );

  return getPhaseProgress(phaseData.phase);
}

/**
 * Get phase progress
 *
 * @param {string} phase - Phase identifier
 * @returns {Object|null} Phase progress or null if not found
 */
function getPhaseProgress(phase) {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM phase_progress WHERE phase = ?');
  const row = stmt.get(phase);

  if (!row) return null;

  return {
    phase: row.phase,
    phase_name: row.phase_name,
    total_plans: row.total_plans,
    completed_plans: row.completed_plans,
    total_tasks: row.total_tasks,
    completed_tasks: row.completed_tasks,
    blocked_tasks: row.blocked_tasks,
    progress_percentage: row.progress_percentage,
    started_at: row.started_at,
    completed_at: row.completed_at,
    total_token_usage: row.total_token_usage,
    estimated_remaining_tokens: row.estimated_remaining_tokens,
    updated_at: row.updated_at
  };
}

/**
 * Get all phase progress records
 *
 * @returns {Array<Object>} Array of phase progress records
 */
function getAllPhaseProgress() {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM phase_progress ORDER BY phase');
  const rows = stmt.all();

  return rows.map(row => ({
    phase: row.phase,
    phase_name: row.phase_name,
    total_plans: row.total_plans,
    completed_plans: row.completed_plans,
    total_tasks: row.total_tasks,
    completed_tasks: row.completed_tasks,
    blocked_tasks: row.blocked_tasks,
    progress_percentage: row.progress_percentage,
    started_at: row.started_at,
    completed_at: row.completed_at,
    total_token_usage: row.total_token_usage,
    estimated_remaining_tokens: row.estimated_remaining_tokens,
    updated_at: row.updated_at
  }));
}

/**
 * Log checkpoint event
 *
 * @param {Object} logData - Checkpoint log data
 * @param {string} logData.checkpoint_id - Checkpoint ID
 * @param {string} [logData.timestamp] - Timestamp (generated if not provided)
 * @param {string|null} [logData.phase=null] - Phase identifier
 * @param {string|null} [logData.plan=null] - Plan identifier
 * @param {number} logData.token_count - Token count
 * @param {string} logData.reason - Checkpoint reason
 * @param {string|null} [logData.agent_type=null] - Agent type
 * @param {string|null} [logData.agent_id=null] - Agent ID
 * @param {string|null} [logData.pending_tasks=null] - Pending tasks JSON
 * @returns {Object} Saved checkpoint log
 */
function logCheckpoint(logData) {
  const db = getDatabase();

  if (!logData.checkpoint_id) {
    throw new Error('Required field: checkpoint_id');
  }

  const timestamp = logData.timestamp || new Date().toISOString();

  const stmt = db.prepare(`
    INSERT OR REPLACE INTO checkpoint_logs (
      checkpoint_id, timestamp, phase, plan, token_count, reason,
      agent_type, agent_id, pending_tasks
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  stmt.run(
    logData.checkpoint_id,
    timestamp,
    logData.phase || null,
    logData.plan || null,
    logData.token_count,
    logData.reason,
    logData.agent_type || null,
    logData.agent_id || null,
    logData.pending_tasks || null
  );

  return getCheckpointLog(logData.checkpoint_id);
}

/**
 * Get checkpoint log by ID
 *
 * @param {string} checkpoint_id - Checkpoint ID
 * @returns {Object|null} Checkpoint log or null if not found
 */
function getCheckpointLog(checkpoint_id) {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM checkpoint_logs WHERE checkpoint_id = ?');
  const row = stmt.get(checkpoint_id);

  if (!row) return null;

  return {
    checkpoint_id: row.checkpoint_id,
    timestamp: row.timestamp,
    phase: row.phase,
    plan: row.plan,
    token_count: row.token_count,
    reason: row.reason,
    agent_type: row.agent_type,
    agent_id: row.agent_id,
    pending_tasks: row.pending_tasks,
    resumed_at: row.resumed_at,
    created_at: row.created_at
  };
}

/**
 * Query checkpoint logs
 *
 * @param {Object} options - Query options
 * @param {string|null} [options.phase=null] - Filter by phase
 * @param {string|null} [options.reason=null] - Filter by reason
 * @param {number|null} [options.limit=null] - Limit results
 * @returns {Array<Object>} Array of checkpoint logs
 */
function queryCheckpointLogs(options = {}) {
  const db = getDatabase();

  const { phase = null, reason = null, limit = null } = options;

  const conditions = [];
  const params = [];

  if (phase) {
    conditions.push('phase = ?');
    params.push(phase);
  }
  if (reason) {
    conditions.push('reason = ?');
    params.push(reason);
  }

  const whereClause = conditions.length > 0
    ? 'WHERE ' + conditions.join(' AND ')
    : '';

  let query = `
    SELECT * FROM checkpoint_logs
    ${whereClause}
    ORDER BY timestamp DESC
  `;

  if (limit) {
    query += ` LIMIT ${parseInt(limit, 10)}`;
  }

  const stmt = db.prepare(query);
  const rows = stmt.all(...params);

  return rows.map(row => ({
    checkpoint_id: row.checkpoint_id,
    timestamp: row.timestamp,
    phase: row.phase,
    plan: row.plan,
    token_count: row.token_count,
    reason: row.reason,
    agent_type: row.agent_type,
    agent_id: row.agent_id,
    pending_tasks: row.pending_tasks,
    resumed_at: row.resumed_at,
    created_at: row.created_at
  }));
}

/**
 * Update checkpoint resume time
 *
 * @param {string} checkpoint_id - Checkpoint ID
 * @returns {boolean} True if updated, false if not found
 */
function markCheckpointResumed(checkpoint_id) {
  const db = getDatabase();
  const stmt = db.prepare(
    'UPDATE checkpoint_logs SET resumed_at = ? WHERE checkpoint_id = ?'
  );
  const result = stmt.run(new Date().toISOString(), checkpoint_id);

  return result.changes > 0;
}

/**
 * Save progress metric
 *
 * @param {Object} metricData - Metric data
 * @param {string} [metricData.metric_id] - Metric ID (generated if not provided)
 * @param {string} metricData.phase - Phase identifier
 * @param {string} metricData.metric_type - Metric type
 * @param {number} metricData.metric_value - Metric value
 * @param {string|null} [metricData.metric_unit=null] - Metric unit
 * @param {string} [metricData.recorded_at] - Record timestamp
 * @param {Object} [metricData.metadata={}] - Additional metadata
 * @returns {Object} Saved metric
 */
function saveMetric(metricData) {
  const db = getDatabase();

  if (!metricData.phase || !metricData.metric_type) {
    throw new Error('Required fields: phase, metric_type');
  }

  const metric_id = metricData.metric_id || randomUUID();
  const recorded_at = metricData.recorded_at || new Date().toISOString();
  const metadata = typeof metricData.metadata === 'string'
    ? metricData.metadata
    : JSON.stringify(metricData.metadata || {});

  const stmt = db.prepare(`
    INSERT INTO progress_metrics (
      metric_id, phase, metric_type, metric_value, metric_unit,
      metadata, recorded_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  stmt.run(
    metric_id,
    metricData.phase,
    metricData.metric_type,
    metricData.metric_value,
    metricData.metric_unit || null,
    metadata,
    recorded_at
  );

  return getMetric(metric_id);
}

/**
 * Get metric by ID
 *
 * @param {string} metric_id - Metric ID
 * @returns {Object|null} Metric or null if not found
 */
function getMetric(metric_id) {
  const db = getDatabase();
  const stmt = db.prepare('SELECT * FROM progress_metrics WHERE metric_id = ?');
  const row = stmt.get(metric_id);

  if (!row) return null;

  return {
    metric_id: row.metric_id,
    phase: row.phase,
    metric_type: row.metric_type,
    metric_value: row.metric_value,
    metric_unit: row.metric_unit,
    metadata: row.metadata,
    recorded_at: row.recorded_at,
    created_at: row.created_at
  };
}

/**
 * Query metrics by phase and type
 *
 * @param {string} phase - Phase identifier
 * @param {string|null} [metricType=null] - Filter by metric type
 * @returns {Array<Object>} Array of metrics
 */
function queryMetrics(phase, metricType = null) {
  const db = getDatabase();

  let query = 'SELECT * FROM progress_metrics WHERE phase = ?';
  const params = [phase];

  if (metricType) {
    query += ' AND metric_type = ?';
    params.push(metricType);
  }

  query += ' ORDER BY recorded_at DESC';

  const stmt = db.prepare(query);
  const rows = stmt.all(...params);

  return rows.map(row => ({
    metric_id: row.metric_id,
    phase: row.phase,
    metric_type: row.metric_type,
    metric_value: row.metric_value,
    metric_unit: row.metric_unit,
    metadata: row.metadata,
    recorded_at: row.recorded_at,
    created_at: row.created_at
  }));
}

/**
 * Delete task progress by ID
 *
 * @param {string} id - Task progress ID
 * @returns {boolean} True if deleted, false if not found
 */
function deleteTaskProgress(id) {
  const db = getDatabase();
  const stmt = db.prepare('DELETE FROM task_progress WHERE id = ?');
  const result = stmt.run(id);
  return result.changes > 0;
}

/**
 * Delete all task progress for a phase
 *
 * @param {string} phase - Phase identifier
 * @returns {number} Number of rows deleted
 */
function deleteTaskProgressByPhase(phase) {
  const db = getDatabase();
  const stmt = db.prepare('DELETE FROM task_progress WHERE phase = ?');
  const result = stmt.run(phase);
  return result.changes;
}

/**
 * Get task statistics for a phase
 *
 * @param {string} phase - Phase identifier
 * @returns {Object} Task statistics
 */
function getTaskStatistics(phase) {
  const db = getDatabase();

  const statsStmt = db.prepare(`
    SELECT
      COUNT(*) as total_tasks,
      SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed_tasks,
      SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending_tasks,
      SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) as in_progress_tasks,
      SUM(CASE WHEN status = 'blocked' THEN 1 ELSE 0 END) as blocked_tasks,
      SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed_tasks,
      SUM(CASE WHEN status = 'skipped' THEN 1 ELSE 0 END) as skipped_tasks,
      SUM(token_count) as total_tokens,
      AVG(CASE WHEN status = 'completed' THEN token_count END) as average_tokens_per_task,
      MIN(started_at) as earliest_start,
      MAX(completed_at) as latest_completion
    FROM task_progress
    WHERE phase = ?
  `);

  const row = statsStmt.get(phase);

  return {
    total_tasks: row.total_tasks || 0,
    completed_tasks: row.completed_tasks || 0,
    pending_tasks: row.pending_tasks || 0,
    in_progress_tasks: row.in_progress_tasks || 0,
    blocked_tasks: row.blocked_tasks || 0,
    failed_tasks: row.failed_tasks || 0,
    skipped_tasks: row.skipped_tasks || 0,
    total_tokens: row.total_tokens || 0,
    average_tokens_per_task: row.average_tokens_per_task || 0,
    earliest_start: row.earliest_start,
    latest_completion: row.latest_completion
  };
}

/**
 * Parse task progress row from database
 *
 * @param {Object} row - Database row
 * @returns {Object} Parsed task progress
 */
function parseTaskProgressRow(row) {
  return {
    id: row.id,
    phase: row.phase,
    plan: row.plan,
    task_name: row.task_name,
    status: row.status,
    started_at: row.started_at,
    completed_at: row.completed_at,
    token_count: row.token_count,
    agent_id: row.agent_id,
    checkpoint_id: row.checkpoint_id,
    error_message: row.error_message,
    retry_count: row.retry_count,
    metadata: typeof row.metadata === 'string' ? JSON.parse(row.metadata || '{}') : (row.metadata || {}),
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

/**
 * Get database path (for debugging)
 *
 * @returns {string|null} Database file path
 */
function getDatabasePath() {
  return dbPath;
}

module.exports = {
  initProgressDatabase,
  closeProgressDatabase,
  getDatabase,
  saveTaskProgress,
  getTaskProgressById,
  getTaskProgress,
  queryTaskProgress,
  savePhaseProgress,
  getPhaseProgress,
  getAllPhaseProgress,
  logCheckpoint,
  getCheckpointLog,
  queryCheckpointLogs,
  markCheckpointResumed,
  saveMetric,
  getMetric,
  queryMetrics,
  deleteTaskProgress,
  deleteTaskProgressByPhase,
  getTaskStatistics,
  getDatabasePath,
  PROGRESS_SCHEMA_VERSION
};
