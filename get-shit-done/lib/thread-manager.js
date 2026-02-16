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
 * Approval status enum
 *
 * Approval requests progress through these states:
 * - pending: Approval requested, waiting for user response
 * - approved: User approved the request, thread can continue
 * - rejected: User rejected the request
 */
const ApprovalStatus = {
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected'
};

/**
 * Approval type enum
 *
 * Maps to checkpoint types that require human interaction:
 * - human-verify: User needs to verify completed work
 * - decision: User needs to make a decision between options
 * - human-action: User needs to perform a manual action
 */
const ApprovalType = {
  HUMAN_VERIFY: 'human-verify',
  DECISION: 'decision',
  HUMAN_ACTION: 'human-action'
};

/**
 * Valid thread status transitions
 *
 * Defines which status changes are allowed to prevent invalid state changes.
 * For example, a thread cannot go from 'complete' back to 'active'.
 *
 * Note: CREATED can go directly to WAITING_APPROVAL for cases where the
 * first checkpoint requires approval before any work is committed.
 */
const ValidTransitions = {
  [ThreadStatus.CREATED]: [ThreadStatus.ACTIVE, ThreadStatus.WAITING_APPROVAL, ThreadStatus.COMPLETE],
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

/**
 * Creates an approval request and transitions thread to waiting_approval state.
 *
 * Generates a UUID for the approval, inserts a record into thread_approvals,
 * and transitions the thread to WAITING_APPROVAL status. Returns a signal
 * object for orchestrator detection.
 *
 * @param {string} cwd - Current working directory
 * @param {string} threadId - Thread UUID
 * @param {Object} checkpointData - Checkpoint data containing approval context
 * @param {string} [checkpointData.checkpoint_type] - Type of checkpoint (maps to approval_type)
 * @param {Object} [checkpointData.approval_context] - Context data for approval request
 * @param {string} [checkpointData.checkpoint_id] - Checkpoint ID (optional, generates if missing)
 * @returns {Object} Approval signal object with type, thread_id, approval_id, approval_type, context
 * @throws {Error} If database insert fails or thread not found
 *
 * @example
 * const signal = waitForThreadApproval(process.cwd(), threadId, {
 *   checkpoint_type: 'human-verify',
 *   approval_context: {
 *     what_built: 'Test UI component',
 *     how_to_verify: ['Visit /test', 'Click button', 'Check output']
 *   }
 * });
 * console.log('Approval signal:', signal);
 */
function waitForThreadApproval(cwd, threadId, checkpointData) {
  const db = initDatabase(cwd);

  try {
    const approvalId = randomUUID();
    const now = new Date().toISOString();

    // Extract approval type from checkpoint data
    // Map checkpoint types to approval types
    const checkpointType = checkpointData.checkpoint_type || 'human-verify';
    let approvalType = checkpointType;
    if (checkpointType === 'checkpoint:human-verify') {
      approvalType = ApprovalType.HUMAN_VERIFY;
    } else if (checkpointType === 'checkpoint:decision') {
      approvalType = ApprovalType.DECISION;
    } else if (checkpointType === 'checkpoint:human-action') {
      approvalType = ApprovalType.HUMAN_ACTION;
    }

    // Extract or generate checkpoint ID
    const checkpointId = checkpointData.checkpoint_id || randomUUID();

    // Extract approval context (JSON string for storage)
    const contextData = checkpointData.approval_context || {};

    // Insert approval record
    const insertApproval = db.prepare(`
      INSERT INTO thread_approvals (
        approval_id, thread_id, checkpoint_id, approval_type,
        context_data, created_at, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    insertApproval.run(
      approvalId,
      threadId,
      checkpointId,
      approvalType,
      JSON.stringify(contextData),
      now,
      ApprovalStatus.PENDING
    );

    // Transition thread to waiting_approval
    transitionThreadStatus(db, threadId, ThreadStatus.WAITING_APPROVAL);

    // Return approval signal for orchestrator detection
    return {
      type: 'approval_required',
      thread_id: threadId,
      approval_id: approvalId,
      checkpoint_id: checkpointId,
      approval_type: approvalType,
      context: contextData,
      created_at: now
    };
  } finally {
    db.close();
  }
}

/**
 * Processes an approval response and resumes thread activity.
 *
 * Updates the approval record with user response and approved timestamp,
 * then transitions the thread back to ACTIVE status.
 *
 * @param {string} cwd - Current working directory
 * @param {string} threadId - Thread UUID
 * @param {string} approvalId - Approval UUID
 * @param {string} userResponse - User's response to the approval request
 * @returns {Object} Result object with approval_id, thread_id, user_response, approved_at
 * @throws {Error} If approval not found, already processed, or database update fails
 *
 * @example
 * const result = resumeFromApproval(process.cwd(), threadId, approvalId, 'approved');
 * console.log('Approved at:', result.approved_at);
 */
function resumeFromApproval(cwd, threadId, approvalId, userResponse) {
  const db = initDatabase(cwd);

  try {
    const now = new Date().toISOString();

    // Update approval record
    const updateApproval = db.prepare(`
      UPDATE thread_approvals
      SET status = ?, user_response = ?, approved_at = ?
      WHERE approval_id = ? AND status = ?
    `);

    const result = updateApproval.run(ApprovalStatus.APPROVED, userResponse, now, approvalId, ApprovalStatus.PENDING);

    if (result.changes === 0) {
      throw new Error(
        `Approval ${approvalId} not found or already processed. ` +
        `Only pending approvals can be approved.`
      );
    }

    // Transition thread back to active
    transitionThreadStatus(db, threadId, ThreadStatus.ACTIVE);

    return {
      approval_id: approvalId,
      thread_id: threadId,
      user_response: userResponse,
      approved_at: now
    };
  } finally {
    db.close();
  }
}

/**
 * Retrieves the pending approval for a thread.
 *
 * Queries thread_approvals for a pending approval associated with the
 * given thread. Returns null if no pending approval exists.
 *
 * @param {string} cwd - Current working directory
 * @param {string} threadId - Thread UUID
 * @returns {Object|null} Approval object with parsed context_data, or null
 *
 * @example
 * const approval = getPendingApproval(process.cwd(), threadId);
 * if (approval) {
 *   console.log('Pending approval:', approval.approval_id);
 *   console.log('Context:', approval.context);
 * }
 */
function getPendingApproval(cwd, threadId) {
  const db = initDatabase(cwd);

  try {
    const selectApproval = db.prepare(`
      SELECT * FROM thread_approvals
      WHERE thread_id = ? AND status = ?
      ORDER BY created_at DESC
      LIMIT 1
    `);

    const row = selectApproval.get(threadId, ApprovalStatus.PENDING);

    if (!row) {
      return null;
    }

    // Parse context_data JSON
    let contextData = {};
    try {
      contextData = JSON.parse(row.context_data || '{}');
    } catch {
      contextData = {};
    }

    return {
      approval_id: row.approval_id,
      thread_id: row.thread_id,
      checkpoint_id: row.checkpoint_id,
      approval_type: row.approval_type,
      context: contextData,
      created_at: row.created_at,
      status: row.status,
      user_response: row.user_response,
      approved_at: row.approved_at
    };
  } finally {
    db.close();
  }
}

/**
 * Lists approvals for a thread with optional filtering.
 *
 * Supports filtering by status and including resolved approvals.
 * Returns approvals ordered by creation date (newest first).
 *
 * @param {string} cwd - Current working directory
 * @param {string} threadId - Thread UUID
 * @param {Object} options - Query options
 * @param {string} [options.status] - Filter by status (pending, approved, rejected)
 * @param {boolean} [options.includeResolved=false] - Include non-pending approvals
 * @returns {Array} Array of approval objects with parsed context_data
 *
 * @example
 * // Get all pending approvals
 * const pending = listApprovals(process.cwd(), threadId, { status: 'pending' });
 *
 * // Get all approvals including resolved
 * const all = listApprovals(process.cwd(), threadId, { includeResolved: true });
 */
function listApprovals(cwd, threadId, options = {}) {
  const db = initDatabase(cwd);

  try {
    const { status, includeResolved = false } = options;

    let query = 'SELECT * FROM thread_approvals WHERE thread_id = ?';
    const params = [threadId];

    if (status) {
      query += ' AND status = ?';
      params.push(status);
    } else if (!includeResolved) {
      query += " AND status = 'pending'";
    }

    query += ' ORDER BY created_at DESC';

    const selectApprovals = db.prepare(query);
    const rows = selectApprovals.all(...params);

    // Parse context_data for each row
    return rows.map(row => {
      let contextData = {};
      try {
        contextData = JSON.parse(row.context_data || '{}');
      } catch {
        contextData = {};
      }

      return {
        approval_id: row.approval_id,
        thread_id: row.thread_id,
        checkpoint_id: row.checkpoint_id,
        approval_type: row.approval_type,
        context: contextData,
        created_at: row.created_at,
        status: row.status,
        user_response: row.user_response,
        approved_at: row.approved_at
      };
    });
  } finally {
    db.close();
  }
}

module.exports = {
  ThreadStatus,
  ValidTransitions,
  ApprovalStatus,
  ApprovalType,
  createThread,
  getThread,
  updateThreadMetadata,
  transitionThreadStatus,
  getThreadCheckpoints,
  getThreadNarrative,
  waitForThreadApproval,
  resumeFromApproval,
  getPendingApproval,
  listApprovals
};
