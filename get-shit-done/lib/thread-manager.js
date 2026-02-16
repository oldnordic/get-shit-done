/**
 * Thread Manager Module for GSD Agent Handoff System
 *
 * Provides thread CRUD operations for multi-agent coordination.
 * Multiple agents (researcher, planner, executor) can work on the same
 * phase via thread_id linking, maintaining coherent narrative across
 * agent type transitions.
 *
 * Thread lifecycle tracks:
 * - agent_sequence: Array of {checkpoint_id, agent_type, timestamp}
 * - total_checkpoints: Counter for checkpoints in thread
 * - token_usage: Total tokens used across thread
 * - last_activity: Timestamp of most recent checkpoint
 *
 * @module get-shit-done/lib/thread-manager
 */

const { randomUUID } = require('crypto');
const { initDatabase } = require('./database');
const path = require('path');

/**
 * Thread status enum
 *
 * Threads progress through these states:
 * - created: Thread initialized, no checkpoints yet
 * - active: At least one checkpoint written to thread
 * - waiting_approval: Thread paused for human decision/verification
 * - complete: Thread finished, all work completed
 */
const ThreadStatus = {
  CREATED: 'created',
  ACTIVE: 'active',
  WAITING_APPROVAL: 'waiting_approval',
  COMPLETE: 'complete'
};

/**
 * Valid thread status transitions
 *
 * Defines which status changes are allowed to prevent invalid state changes.
 * For example, a thread cannot go from 'complete' back to 'active'.
 */
const ValidTransitions = {
  [ThreadStatus.CREATED]: [ThreadStatus.ACTIVE, ThreadStatus.COMPLETE],
  [ThreadStatus.ACTIVE]: [ThreadStatus.WAITING_APPROVAL, ThreadStatus.COMPLETE],
  [ThreadStatus.WAITING_APPROVAL]: [ThreadStatus.ACTIVE, ThreadStatus.COMPLETE],
  [ThreadStatus.COMPLETE]: [] // Terminal state
};

/**
 * Creates a new checkpoint thread for a phase.
 *
 * Generates a UUID for the thread and inserts a row into checkpoint_threads
 * with status=CREATED. Returns the threadId for use in checkpoint writes.
 *
 * @param {string} cwd - Current working directory (typically process.cwd())
 * @param {string} phaseNumber - Phase number (e.g., "05")
 * @param {string} phaseName - Phase name (e.g., "multi-agent-coordination")
 * @returns {string} Generated thread UUID
 * @throws {Error} If database insert fails
 *
 * @example
 * const threadId = createThread(process.cwd(), '05', 'multi-agent-coordination');
 * console.log('Created thread:', threadId);
 */
function createThread(cwd, phaseNumber, phaseName) {
  const db = initDatabase(cwd);
  const planningDir = path.join(cwd, '.planning');

  try {
    const threadId = randomUUID();
    const now = new Date().toISOString();

    const insertThread = db.prepare(`
      INSERT INTO checkpoint_threads (
        thread_id, phase_number, phase_name, status,
        created_at, updated_at, agent_sequence,
        total_checkpoints, token_usage, last_activity
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertThread.run(
      threadId,
      phaseNumber,
      phaseName,
      ThreadStatus.CREATED,
      now,
      now,
      '[]',
      0,
      0,
      now
    );

    return threadId;
  } finally {
    db.close();
  }
}

/**
 * Retrieves a thread by its ID.
 *
 * Fetches the thread row from checkpoint_threads and parses the
 * agent_sequence JSON into an array. Returns null if not found.
 *
 * @param {string} cwd - Current working directory
 * @param {string} threadId - Thread UUID
 * @returns {Object|null} Thread object or null if not found
 * @returns {string} return.thread_id
 * @returns {string} return.phase_number
 * @returns {string} return.phase_name
 * @returns {string} return.status
 * @returns {string} return.created_at
 * @returns {string} return.updated_at
 * @returns {Array} return.agent_sequence - Parsed JSON array
 * @returns {number} return.total_checkpoints
 * @returns {number} return.token_usage
 * @returns {string} return.last_activity
 * @returns {string|null} return.completed_at
 *
 * @example
 * const thread = getThread(process.cwd(), threadId);
 * if (thread) {
 *   console.log('Thread status:', thread.status);
 *   console.log('Agent sequence:', thread.agent_sequence);
 * }
 */
function getThread(cwd, threadId) {
  const db = initDatabase(cwd);

  try {
    const selectThread = db.prepare(`
      SELECT * FROM checkpoint_threads WHERE thread_id = ?
    `);

    const row = selectThread.get(threadId);

    if (!row) {
      return null;
    }

    // Parse agent_sequence JSON
    let agentSequence = [];
    try {
      agentSequence = JSON.parse(row.agent_sequence || '[]');
    } catch {
      agentSequence = [];
    }

    return {
      thread_id: row.thread_id,
      phase_number: row.phase_number,
      phase_name: row.phase_name,
      status: row.status,
      created_at: row.created_at,
      updated_at: row.updated_at,
      agent_sequence: agentSequence,
      total_checkpoints: row.total_checkpoints,
      token_usage: row.token_usage,
      last_activity: row.last_activity,
      completed_at: row.completed_at
    };
  } finally {
    db.close();
  }
}

/**
 * Updates thread metadata after a checkpoint write.
 *
 * Increments total_checkpoints, adds token_usage, updates last_activity,
 * and appends a new entry to agent_sequence with checkpoint info.
 *
 * Uses SQL JSON functions to append to agent_sequence array.
 *
 * @param {Database} db - Open database connection (not closed by this function)
 * @param {string} threadId - Thread UUID
 * @param {string} checkpointId - Checkpoint UUID being added
 * @param {string} agentType - Type of agent (e.g., "gsd-executor")
 * @param {number} tokenCount - Number of tokens used in checkpoint
 * @throws {Error} If database update fails
 *
 * @example
 * const db = initDatabase(process.cwd());
 * updateThreadMetadata(db, threadId, checkpointId, 'gsd-executor', 12500);
 * // db.close() should be called by caller
 */
function updateThreadMetadata(db, threadId, checkpointId, agentType, tokenCount) {
  const now = new Date().toISOString();

  // Create new agent sequence entry
  const sequenceEntry = JSON.stringify({
    checkpoint_id: checkpointId,
    agent_type: agentType,
    timestamp: now
  });

  // Get current agent_sequence
  const currentRow = db.prepare('SELECT agent_sequence FROM checkpoint_threads WHERE thread_id = ?').get(threadId);
  let currentSequence = [];
  if (currentRow && currentRow.agent_sequence) {
    try {
      currentSequence = JSON.parse(currentRow.agent_sequence);
    } catch {
      currentSequence = [];
    }
  }

  // Append new entry
  currentSequence.push(sequenceEntry);
  const newSequence = JSON.stringify(currentSequence);

  // Update thread metadata
  const updateThread = db.prepare(`
    UPDATE checkpoint_threads
    SET total_checkpoints = total_checkpoints + 1,
        token_usage = token_usage + ?,
        last_activity = ?,
        updated_at = ?,
        agent_sequence = ?
    WHERE thread_id = ?
  `);

  updateThread.run(tokenCount || 0, now, now, newSequence, threadId);
}

/**
 * Transitions a thread to a new status.
 *
 * Validates the transition against ValidTransitions to prevent
 * invalid state changes. Throws an error if transition is not allowed.
 *
 * @param {Database} db - Open database connection (not closed by this function)
 * @param {string} threadId - Thread UUID
 * @param {string} newStatus - New status value
 * @throws {Error} If transition is invalid or database update fails
 *
 * @example
 * const db = initDatabase(process.cwd());
 * transitionThreadStatus(db, threadId, ThreadStatus.ACTIVE);
 * // db.close() should be called by caller
 */
function transitionThreadStatus(db, threadId, newStatus) {
  // Get current status
  const currentRow = db.prepare('SELECT status FROM checkpoint_threads WHERE thread_id = ?').get(threadId);

  if (!currentRow) {
    throw new Error(`Thread ${threadId} not found`);
  }

  const currentStatus = currentRow.status;

  // Validate transition
  const allowedTransitions = ValidTransitions[currentStatus] || [];
  if (!allowedTransitions.includes(newStatus)) {
    throw new Error(
      `Invalid status transition: ${currentStatus} -> ${newStatus}. ` +
      `Allowed transitions: ${allowedTransitions.join(', ') || 'none'}`
    );
  }

  // Perform transition
  const now = new Date().toISOString();
  let setClause = 'status = ?, updated_at = ?';

  const params = [newStatus, now];

  // If transitioning to complete, set completed_at
  if (newStatus === ThreadStatus.COMPLETE) {
    setClause += ', completed_at = ?';
    params.push(now);
  }

  params.push(threadId);

  const updateStatus = db.prepare(`
    UPDATE checkpoint_threads
    SET ${setClause}
    WHERE thread_id = ?
  `);

  updateStatus.run(...params);
}

/**
 * Retrieves checkpoints for a thread.
 *
 * Queries agent_handoffs table filtered by thread_id with optional
 * limit, offset, and includeArchived options.
 *
 * @param {string} cwd - Current working directory
 * @param {string} threadId - Thread UUID
 * @param {Object} options - Query options
 * @param {number} [options.limit] - Maximum number of checkpoints to return
 * @param {number} [options.offset] - Number of checkpoints to skip
 * @param {boolean} [options.includeArchived=false] - Include archived checkpoints
 * @returns {Array} Array of checkpoint objects
 *
 * @example
 * const checkpoints = getThreadCheckpoints(process.cwd(), threadId, { limit: 5 });
 * console.log(`Found ${checkpoints.length} checkpoints`);
 */
function getThreadCheckpoints(cwd, threadId, options = {}) {
  const db = initDatabase(cwd);

  try {
    const { limit, offset, includeArchived = false } = options;

    let query = 'SELECT * FROM agent_handoffs WHERE thread_id = ?';
    const params = [threadId];

    if (!includeArchived) {
      query += " AND status != 'archived'";
    }

    query += ' ORDER BY checkpointed_at DESC';

    if (limit) {
      query += ' LIMIT ?';
      params.push(limit);
    }

    if (offset) {
      query += ' OFFSET ?';
      params.push(offset);
    }

    const selectCheckpoints = db.prepare(query);
    const rows = selectCheckpoints.all(...params);

    // Parse JSON columns
    return rows.map(row => ({
      ...row,
      pending_tasks: JSON.parse(row.pending_tasks || '[]'),
      context_for_resume: JSON.parse(row.context_for_resume || '{}'),
      decisions_made: row.decisions_made ? JSON.parse(row.decisions_made) : null,
      files_modified: row.files_modified ? JSON.parse(row.files_modified) : null
    }));
  } finally {
    db.close();
  }
}

/**
 * Retrieves the narrative summary for a thread.
 *
 * Gets the most recent checkpoint's work_summary, agent_type, and
 * checkpointed_at for the thread. Returns null if thread has no checkpoints.
 *
 * @param {string} cwd - Current working directory
 * @param {string} threadId - Thread UUID
 * @returns {Object|null} Narrative object or null if no checkpoints
 * @returns {string} return.summary - Work summary from latest checkpoint
 * @returns {string} return.last_agent - Agent type from latest checkpoint
 * @returns {string} return.last_activity - Timestamp of latest checkpoint
 *
 * @example
 * const narrative = getThreadNarrative(process.cwd(), threadId);
 * if (narrative) {
 *   console.log('Latest work:', narrative.summary);
 *   console.log('Last agent:', narrative.last_agent);
 * }
 */
function getThreadNarrative(cwd, threadId) {
  const db = initDatabase(cwd);

  try {
    const selectNarrative = db.prepare(`
      SELECT work_summary, agent_type, checkpointed_at
      FROM agent_handoffs
      WHERE thread_id = ? AND status != 'archived'
      ORDER BY checkpointed_at DESC
      LIMIT 1
    `);

    const row = selectNarrative.get(threadId);

    if (!row) {
      return null;
    }

    return {
      summary: row.work_summary,
      last_agent: row.agent_type,
      last_activity: row.checkpointed_at
    };
  } finally {
    db.close();
  }
}

module.exports = {
  ThreadStatus,
  ValidTransitions,
  createThread,
  getThread,
  updateThreadMetadata,
  transitionThreadStatus,
  getThreadCheckpoints,
  getThreadNarrative
};
