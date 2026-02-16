/**
 * Checkpoint Writer Module for GSD Agent Handoff System
 *
 * Provides agent checkpoint writing utilities with token counting,
 * schema validation, and error context capture. Supports both normal
 * checkpoints and error-specific checkpoints for recovery scenarios.
 *
 * Key features:
 * - generateCheckpointId(): UUID generation for checkpoints
 * - writeCheckpoint(): Main checkpoint write with validation and token counting
 * - writeErrorCheckpoint(): Error-specific checkpoint with last_error, failed_step, retry_count
 * - Token counting before database write (prevents bloated checkpoints)
 * - Transactional database writes (agent_handoffs + agent_sessions)
 *
 * @module get-shit-done/lib/checkpoint-writer
 */

const { randomUUID } = require('crypto');
const { initDatabase } = require('./database');
const { validateCheckpointV3 } = require('./validation');
const tokenCounter = require('./token-counter');
const stateVerifier = require('./state-verifier');

/**
 * Generates a unique checkpoint ID using crypto.randomUUID().
 *
 * Uses Node.js built-in crypto module - no external dependencies.
 * Generates RFC 4122 version 4 UUIDs.
 *
 * @returns {string} UUID string in format xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
 *
 * @example
 * const checkpointId = generateCheckpointId();
 * console.log(checkpointId); // e.g., "123e4567-e89b-12d3-a456-426614174000"
 */
function generateCheckpointId() {
  return randomUUID();
}

/**
 * Writes a checkpoint to the agent_handoffs table with full validation.
 *
 * Performs the following operations:
 * 1. Validates checkpointData against checkpoint-v3 schema
 * 2. Counts tokens from checkpoint content (before database write)
 * 3. Generates checkpoint_id if not provided
 * 4. Verifies file claims against filesystem reality (if files_modified provided)
 * 5. Captures git state for verification snapshot
 * 6. Writes to agent_handoffs table via transaction
 * 7. Updates agent_sessions table with checkpoint metadata
 * 8. Updates checkpoint_threads table if thread_id provided
 * 9. Warns if approaching CHECKPOINT_THRESHOLD (85K tokens)
 *
 * @param {string} cwd - Current working directory (typically process.cwd())
 * @param {Object} checkpointData - Checkpoint data object
 * @param {string} checkpointData.agent_id - Agent UUID
 * @param {string} checkpointData.agent_type - Agent type (e.g., "gsd-executor")
 * @param {string} checkpointData.work_summary - Summary of work completed
 * @param {Array<string>} checkpointData.pending_tasks - Pending task descriptions
 * @param {Object} checkpointData.context_for_resume - Resume context object
 * @param {Array<string>} [checkpointData.decisions_made] - Decision descriptions
 * @param {Array<string>} [checkpointData.files_modified] - Modified file paths
 * @param {string} [checkpointData.phase] - Phase identifier
 * @param {string} [checkpointData.plan] - Plan identifier
 * @param {string} [checkpointData.checkpoint_id] - Checkpoint UUID (auto-generated if omitted)
 * @param {number} [checkpointData.token_count] - Pre-calculated token count
 * @param {string} [checkpointData.last_error] - Error message (for error checkpoints)
 * @param {string} [checkpointData.failed_step] - Failed operation name (for error checkpoints)
 * @param {number} [checkpointData.retry_count] - Retry attempts (for error checkpoints)
 * @param {string} [checkpointData.thread_id] - Thread UUID (for multi-agent coordination)
 * @param {string} [checkpointData.parent_checkpoint_id] - Parent checkpoint UUID
 * @returns {{checkpoint_id: string, token_count: number|null, should_handoff: boolean, self_check: Object|null}}
 * @throws {Error} If validation fails or database write fails
 *
 * @example
 * const result = await writeCheckpoint(process.cwd(), {
 *   agent_id: '123e4567-e89b-12d3-a456-426614174000',
 *   agent_type: 'gsd-executor',
 *   phase: '03',
 *   plan: '01',
 *   work_summary: 'Completed checkpoint schema extension',
 *   pending_tasks: ['Create checkpoint-writer module'],
 *   context_for_resume: { task: 2, files_modified: ['schemas/checkpoint-v3.json'] },
 *   decisions_made: ['Use v3 schema for thread support'],
 *   files_modified: ['schemas/checkpoint-v3.json', 'lib/validation.js'],
 *   thread_id: 'abc123-def4-5678-90ab-cdef12345678',
 *   parent_checkpoint_id: null
 * });
 * console.log(result.checkpoint_id); // e.g., "abc123..."
 * console.log(result.token_count); // e.g., 12450
 * console.log(result.should_handoff); // false if under threshold
 */
async function writeCheckpoint(cwd, checkpointData) {
  // Validate against v3 schema
  validateCheckpointV3(checkpointData);

  const checkpointId = checkpointData.checkpoint_id || generateCheckpointId();
  const checkpointedAt = new Date().toISOString();

  // Count tokens from checkpoint content BEFORE database write
  // This prevents bloated checkpoints from being saved
  const checkpointContent = JSON.stringify({
    work_summary: checkpointData.work_summary || '',
    pending_tasks: checkpointData.pending_tasks || [],
    context_for_resume: checkpointData.context_for_resume || {}
  });

  let tokenCount = checkpointData.token_count || null;
  let tokenSource = 'provided';

  if (!tokenCount) {
    // Try SDK-based counting first (primary method)
    try {
      const countResult = await tokenCounter.countTokens(checkpointContent);
      tokenCount = countResult.input_tokens;
      tokenSource = 'sdk';
    } catch (sdkError) {
      // Fall back to character estimation
      try {
        tokenCount = tokenCounter.estimateTokens(checkpointContent);
        tokenSource = 'estimated';
      } catch (estError) {
        tokenCount = null;
        tokenSource = 'unknown';
      }
    }
  }

  // Log token count information
  const { MAX_CONTEXT_TOKENS, CHECKPOINT_THRESHOLD } = tokenCounter;
  const percent = tokenCount !== null ? ((tokenCount / MAX_CONTEXT_TOKENS) * 100).toFixed(1) : 'N/A';
  console.error(`[checkpoint-writer] Token count: ${tokenCount || 'N/A'} / ${MAX_CONTEXT_TOKENS} (${percent}%) [source: ${tokenSource}]`);

  // Warn if approaching checkpoint threshold
  const shouldHandoff = tokenCount !== null && tokenCount > CHECKPOINT_THRESHOLD;
  if (shouldHandoff) {
    console.error(`[checkpoint-writer] WARNING: Approaching token limit (${tokenCount} > ${CHECKPOINT_THRESHOLD})`);
  }

  // Verify file claims and capture self-check data before database write
  // This ensures checkpoint claims accurately reflect filesystem and git reality
  let selfCheckData = null;

  if (checkpointData.files_modified && checkpointData.files_modified.length > 0) {
    // Verify each file claim against filesystem
    // This throws VerificationError if any file doesn't match claimed state
    const verifiedFiles = await stateVerifier.verifyFileClaims(
      cwd,
      checkpointData.files_modified.map((path) => ({ path }))
    );

    // Capture git state for verification
    const gitState = await stateVerifier.captureGitState(cwd);

    // Build self-check section with verified metadata
    selfCheckData = {
      verified_at: new Date().toISOString(),
      files: verifiedFiles,
      git: gitState
    };

    console.error(`[checkpoint-writer] Verified ${verifiedFiles.length} file(s), git state: ${gitState.commit_hash.slice(0, 8)}`);
  }

  // Database transactional write
  const db = initDatabase(cwd);

  try {
    const saveTransaction = db.transaction((checkpoint) => {
      // Insert into agent_handoffs with thread support columns
      const insertHandoff = db.prepare(`
        INSERT INTO agent_handoffs (
          checkpoint_id, agent_id, agent_type, phase, plan,
          checkpointed_at, work_summary, pending_tasks, context_for_resume,
          decisions_made, files_modified, token_count, status,
          resumed_at, resumed_by_agent_id, last_error, failed_step, retry_count,
          thread_id, parent_checkpoint_id, self_check
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      insertHandoff.run(
        checkpointId,
        checkpoint.agent_id,
        checkpoint.agent_type,
        checkpoint.phase || null,
        checkpoint.plan || null,
        checkpointedAt,
        checkpoint.work_summary,
        JSON.stringify(checkpoint.pending_tasks),
        JSON.stringify(checkpoint.context_for_resume),
        checkpoint.decisions_made ? JSON.stringify(checkpoint.decisions_made) : null,
        checkpoint.files_modified ? JSON.stringify(checkpoint.files_modified) : null,
        tokenCount,
        'active',
        null, // resumed_at
        null, // resumed_by_agent_id
        checkpoint.last_error || null,
        checkpoint.failed_step || null,
        checkpoint.retry_count || null,
        checkpoint.thread_id || null,
        checkpoint.parent_checkpoint_id || null,
        JSON.stringify(selfCheckData) || null  // Persist self_check data
      );

      // Upsert into agent_sessions
      const upsertSession = db.prepare(`
        INSERT INTO agent_sessions (
          agent_id, agent_type, parent_agent_id, phase, plan, status,
          created_at, updated_at, first_checkpoint_id, last_checkpoint_id,
          checkpoint_count, total_tokens_used
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(agent_id) DO UPDATE SET
          updated_at = excluded.updated_at,
          last_checkpoint_id = excluded.last_checkpoint_id,
          checkpoint_count = agent_sessions.checkpoint_count + 1,
          total_tokens_used = agent_sessions.total_tokens_used + COALESCE(excluded.total_tokens_used, 0)
      `);

      const now = new Date().toISOString();

      upsertSession.run(
        checkpoint.agent_id,
        checkpoint.agent_type,
        null, // parent_agent_id
        checkpoint.phase || null,
        checkpoint.plan || null,
        'working',
        now, // created_at
        now, // updated_at
        checkpointId, // first_checkpoint_id
        checkpointId, // last_checkpoint_id
        1, // checkpoint_count (will be incremented on conflict)
        tokenCount || 0
      );

      return checkpointId;
    });

    saveTransaction(checkpointData);

    // Update thread metadata if thread_id provided
    if (checkpointData.thread_id) {
      const { updateThreadMetadata } = require('./thread-manager');
      updateThreadMetadata(db, checkpointData.thread_id, checkpointId, checkpointData.agent_type, tokenCount || 0);
    }
  } finally {
    db.close();
  }

  return {
    checkpoint_id: checkpointId,
    token_count: tokenCount,
    should_handoff: shouldHandoff,
    self_check: selfCheckData
  };
}

/**
 * Writes an error checkpoint with failure context for recovery.
 *
 * Captures error information and operation context to enable
 * recovery by a continuation agent. Includes last_error, failed_step,
 * and retry_count fields in the checkpoint.
 *
 * @param {string} cwd - Current working directory
 * @param {Error} error - The error that triggered this checkpoint
 * @param {Object} operation - The operation being attempted when error occurred
 * @param {string} operation.name - Name of the failed operation
 * @param {string} [operation.description] - Description of the operation
 * @param {number} [operation.retries] - Number of retry attempts made
 * @param {Object} previousCheckpoint - Previous checkpoint data to carry forward
 * @param {string} previousCheckpoint.agent_id - Agent UUID
 * @param {string} previousCheckpoint.agent_type - Agent type
 * @param {string} [previousCheckpoint.phase] - Phase identifier
 * @param {string} [previousCheckpoint.plan] - Plan identifier
 * @param {Array<string>} [previousCheckpoint.decisions_made] - Previous decisions
 * @param {Array<string>} [previousCheckpoint.files_modified] - Previously modified files
 * @returns {{checkpoint_id: string, token_count: number|null, should_handoff: boolean, self_check: Object|null}}
 * @throws {Error} If validation fails or database write fails
 *
 * @example
 * try {
 *   await riskyOperation();
 * } catch (error) {
 *   const result = await writeErrorCheckpoint(process.cwd(), error, {
 *     name: 'connect_to_database',
 *     description: 'Establish SQLite connection',
 *     retries: 3
 *   }, {
 *     agent_id: currentAgentId,
 *     agent_type: 'gsd-executor',
 *     phase: '03',
 *     plan: '01',
 *     decisions_made: previousDecisions,
 *     files_modified: modifiedFiles
 *   });
 *   // Return HANDOFF signal with result.checkpoint_id
 * }
 */
async function writeErrorCheckpoint(cwd, error, operation, previousCheckpoint) {
  // Truncate stack trace to prevent bloating checkpoint
  let errorMessage = error.message || String(error);
  if (error.stack) {
    // Include first 5 lines of stack for context
    const stackLines = error.stack.split('\n').slice(0, 5);
    errorMessage += '\n' + stackLines.join('\n');
  }

  // Build checkpoint data with error context
  const checkpointData = {
    agent_id: previousCheckpoint.agent_id || randomUUID(),
    agent_type: previousCheckpoint.agent_type,
    phase: previousCheckpoint.phase,
    plan: previousCheckpoint.plan,
    work_summary: `Error checkpoint: ${operation.name} failed`,
    pending_tasks: [operation.description || operation.name],
    context_for_resume: {
      operation: operation.name,
      error: {
        message: error.message,
        code: error.code,
        // Don't include full stack in context_for_resume (already in work_summary)
      },
      previous_context: previousCheckpoint.context_for_resume || {}
    },
    decisions_made: previousCheckpoint.decisions_made,
    files_modified: previousCheckpoint.files_modified,

    // Error context fields (v2 schema)
    last_error: error.message || String(error),
    failed_step: operation.name,
    retry_count: operation.retries || 0
  };

  return writeCheckpoint(cwd, checkpointData);
}

module.exports = {
  generateCheckpointId,
  writeCheckpoint,
  writeErrorCheckpoint
};
