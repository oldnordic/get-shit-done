/**
 * Checkpoint Loader Module for GSD Agent Handoff System
 *
 * Provides checkpoint loading with state verification and drift detection.
 * Ensures checkpoint claims accurately reflect filesystem and git reality
 * before allowing agent resumption. Includes time travel functions for
 * checkpoint timeline queries and ancestor/descendant traversal.
 *
 * Key features:
 * - parseCheckpoint(): Parse JSON columns from database row
 * - verifyCheckpointState(): Verify self_check claims against reality
 * - loadCheckpointRaw(): Load checkpoint without verification
 * - loadCheckpoint(): Load checkpoint with optional verification
 * - repairCheckpoint(): Update checkpoint with current state
 * - listCheckpoints(): List checkpoints with verification status
 * - getCheckpointTimeline(): Get chronological checkpoint list for a thread
 * - getCheckpointAncestors(): Find all parent checkpoints via parent chain
 * - getCheckpointDescendants(): Find all child checkpoints
 * - getCheckpointWithContext(): Get checkpoint with ancestors and descendants
 *
 * @module get-shit-done/lib/checkpoint-loader
 */

const { initDatabase } = require('./database');
const stateVerifier = require('./state-verifier');

/**
 * Checkpoint verification error class
 * Includes checkpoint_id and detailed mismatch information
 */
class CheckpointVerificationError extends Error {
  /**
   * Create a checkpoint verification error
   * @param {string} message - Error message
   * @param {Object} details - Verification details
   * @param {string} details.checkpointId - Checkpoint ID
   * @param {Array} details.mismatches - Array of mismatch objects
   * @param {Array} details.repairSuggestions - Array of repair suggestions
   */
  constructor(message, details = {}) {
    super(message);
    this.name = 'CheckpointVerificationError';
    this.checkpointId = details.checkpointId || null;
    this.mismatches = details.mismatches || [];
    this.repairSuggestions = details.repairSuggestions || [];
  }

  /**
   * Format error as diagnostic string
   * @returns {string} Formatted error with details
   */
  toString() {
    let msg = `${this.name}: ${this.message}`;
    if (this.checkpointId) {
      msg += `\n  Checkpoint ID: ${this.checkpointId}`;
    }
    if (this.mismatches.length > 0) {
      msg += '\n  Mismatches:';
      this.mismatches.forEach((m, i) => {
        msg += `\n    ${i + 1}. [${m.type}] ${m.path}`;
        if (m.expected !== undefined) {
          msg += `\n       Expected: ${JSON.stringify(m.expected)}`;
        }
        if (m.actual !== undefined) {
          msg += `\n       Actual: ${JSON.stringify(m.actual)}`;
        }
      });
    }
    if (this.repairSuggestions.length > 0) {
      msg += '\n  Repair suggestions:';
      this.repairSuggestions.forEach((s, i) => {
        msg += `\n    ${i + 1}. ${s}`;
      });
    }
    return msg;
  }
}

/**
 * Parse checkpoint database row into object
 *
 * Parses JSON columns (pending_tasks, context_for_resume, decisions_made,
 * files_modified, self_check) from raw database row.
 *
 * @param {Object} row - Database row from agent_handoffs table
 * @returns {Object} Parsed checkpoint object
 * @internal
 */
function parseCheckpoint(row) {
  if (!row) {
    return null;
  }

  return {
    checkpoint_id: row.checkpoint_id,
    agent_id: row.agent_id,
    agent_type: row.agent_type,
    phase: row.phase,
    plan: row.plan,
    checkpointed_at: row.checkpointed_at,
    work_summary: row.work_summary,
    pending_tasks: row.pending_tasks ? JSON.parse(row.pending_tasks) : [],
    context_for_resume: row.context_for_resume ? JSON.parse(row.context_for_resume) : {},
    decisions_made: row.decisions_made ? JSON.parse(row.decisions_made) : null,
    files_modified: row.files_modified ? JSON.parse(row.files_modified) : null,
    token_count: row.token_count,
    status: row.status,
    resumed_at: row.resumed_at,
    resumed_by_agent_id: row.resumed_by_agent_id,
    last_error: row.last_error,
    failed_step: row.failed_step,
    retry_count: row.retry_count,
    thread_id: row.thread_id,
    parent_checkpoint_id: row.parent_checkpoint_id,
    self_check: row.self_check ? JSON.parse(row.self_check) : null
  };
}

/**
 * Verify checkpoint state against filesystem and git reality
 *
 * Verifies that the self_check data captured at checkpoint write time
 * matches the current state of the filesystem and git repository.
 *
 * @param {string} cwd - Current working directory
 * @param {Object} selfCheck - Self-check object from checkpoint
 * @param {Object} selfCheck.files - Array of verified file metadata
 * @param {Object} selfCheck.git - Git state at checkpoint write time
 * @returns {Promise<{valid: true, warnings: Array}>} Verification result
 * @throws {CheckpointVerificationError} If verification fails
 *
 * @example
 * const result = await verifyCheckpointState(process.cwd(), checkpoint.self_check);
 * console.log(result.valid); // true
 * console.log(result.warnings); // []
 */
async function verifyCheckpointState(cwd, selfCheck) {
  if (!selfCheck) {
    // No self_check data - checkpoint from before v5
    return { valid: true, warnings: ['No self_check data - checkpoint from before schema v5'] };
  }

  const mismatches = [];
  const warnings = [];

  // Verify file claims
  if (selfCheck.files && Array.isArray(selfCheck.files)) {
    for (const fileClaim of selfCheck.files) {
      try {
        await stateVerifier.verifyFileClaim(cwd, fileClaim);
      } catch (err) {
        if (err.name === 'VerificationError') {
          mismatches.push({
            type: 'file',
            path: fileClaim.path,
            expected: { hash: fileClaim.hash, size: fileClaim.size, exists: fileClaim.exists },
            actual: err.actual || { exists: false },
            message: err.message
          });
        } else {
          warnings.push(`File verification error for ${fileClaim.path}: ${err.message}`);
        }
      }
    }
  }

  // Verify git state
  if (selfCheck.git) {
    try {
      await stateVerifier.verifyGitState(cwd, selfCheck.git);
    } catch (err) {
      if (err.name === 'VerificationError') {
        mismatches.push({
          type: 'git',
          path: 'git',
          expected: err.expected,
          actual: err.actual,
          message: err.message
        });
      } else {
        warnings.push(`Git verification error: ${err.message}`);
      }
    }
  }

  if (mismatches.length > 0) {
    const suggestions = generateRepairSuggestions(mismatches);
    throw new CheckpointVerificationError(
      `Checkpoint verification failed: ${mismatches.length} mismatch(es) detected`,
      { mismatches, repairSuggestions: suggestions }
    );
  }

  return { valid: true, warnings };
}

/**
 * Generate repair suggestions based on mismatches
 *
 * @param {Array} mismatches - Array of mismatch objects
 * @returns {Array<string>} Repair suggestions
 * @internal
 */
function generateRepairSuggestions(mismatches) {
  const suggestions = [];

  const hasFileIssues = mismatches.some(m => m.type === 'file');
  const hasGitIssues = mismatches.some(m => m.type === 'git');

  if (hasFileIssues) {
    suggestions.push('File state drift detected - files may have been modified or deleted');
    suggestions.push('Use "node gsd-tools.js checkpoint repair <id>" to update checkpoint with current state');
  }

  if (hasGitIssues) {
    suggestions.push('Git state drift detected - repository may have new commits or uncommitted changes');
    suggestions.push('Commit or stash changes before resuming, or use repair command to update checkpoint');
  }

  if (hasFileIssues && hasGitIssues) {
    suggestions.push('Consider creating a new checkpoint from current state instead of repairing');
  }

  return suggestions;
}

/**
 * Load checkpoint from database without verification
 *
 * Loads checkpoint data from database and returns parsed object.
 * Does NOT verify state against filesystem or git reality.
 *
 * @param {string} cwd - Current working directory
 * @param {string} checkpointId - Checkpoint UUID
 * @returns {Promise<Object|null>} Parsed checkpoint object or null if not found
 *
 * @example
 * const checkpoint = await loadCheckpointRaw(process.cwd(), checkpointId);
 * if (checkpoint) {
 *   console.log('Found checkpoint:', checkpoint.checkpoint_id);
 * }
 */
async function loadCheckpointRaw(cwd, checkpointId) {
  const db = initDatabase(cwd);

  try {
    const stmt = db.prepare(`
      SELECT * FROM agent_handoffs
      WHERE checkpoint_id = ?
    `);
    const row = stmt.get(checkpointId);

    if (!row) {
      return null;
    }

    return parseCheckpoint(row);
  } finally {
    db.close();
  }
}

/**
 * Load checkpoint with optional state verification
 *
 * Loads checkpoint and optionally verifies self_check claims against
 * filesystem and git reality. Throws verification error if state has
 * drifted since checkpoint was written.
 *
 * @param {string} cwd - Current working directory
 * @param {string} checkpointId - Checkpoint UUID
 * @param {Object} options - Loading options
 * @param {boolean} [options.verify=true] - Whether to verify state
 * @returns {Promise<Object>} Parsed checkpoint object
 * @throws {Error} If checkpoint not found
 * @throws {CheckpointVerificationError} If verification fails
 *
 * @example
 * // Load with verification (default)
 * const checkpoint = await loadCheckpoint(process.cwd(), checkpointId);
 *
 * @example
 * // Load without verification
 * const checkpoint = await loadCheckpoint(process.cwd(), checkpointId, { verify: false });
 */
async function loadCheckpoint(cwd, checkpointId, options = {}) {
  const verify = options.verify !== false;

  const checkpoint = await loadCheckpointRaw(cwd, checkpointId);

  if (!checkpoint) {
    throw new Error(`Checkpoint not found: ${checkpointId}`);
  }

  if (verify && checkpoint.self_check) {
    try {
      const result = await verifyCheckpointState(cwd, checkpoint.self_check);

      if (result.warnings.length > 0) {
        console.error(`[checkpoint-loader] Warnings for ${checkpointId}:`);
        result.warnings.forEach(w => console.error(`  - ${w}`));
      }
    } catch (err) {
      if (err.name === 'CheckpointVerificationError') {
        err.checkpointId = checkpointId;
        console.error(`[checkpoint-loader] Verification failed for ${checkpointId}:`);
        console.error(err.toString());
        throw err;
      }
      throw err;
    }
  }

  return checkpoint;
}

/**
 * Repair checkpoint with current actual state
 *
 * Loads checkpoint without verification, captures current filesystem
 * and git state, and updates the checkpoint's self_check data.
 *
 * This is useful when state drift is acceptable and the checkpoint
 * should be updated to reflect current reality.
 *
 * @param {string} cwd - Current working directory
 * @param {string} checkpointId - Checkpoint UUID
 * @returns {Promise<Object>} Updated checkpoint object
 * @throws {Error} If checkpoint not found or database update fails
 *
 * @example
 * const updated = await repairCheckpoint(process.cwd(), checkpointId);
 * console.log('Repaired checkpoint:', updated.checkpoint_id);
 */
async function repairCheckpoint(cwd, checkpointId) {
  // Load checkpoint without verification
  const checkpoint = await loadCheckpointRaw(cwd, checkpointId);

  if (!checkpoint) {
    throw new Error(`Checkpoint not found: ${checkpointId}`);
  }

  // Capture current state
  const newSelfCheck = {
    verified_at: new Date().toISOString(),
    files: [],
    git: null
  };

  // Verify files if files_modified exists
  if (checkpoint.files_modified && checkpoint.files_modified.length > 0) {
    try {
      newSelfCheck.files = await stateVerifier.verifyFileClaims(
        cwd,
        checkpoint.files_modified.map((path) => ({ path }))
      );
    } catch (err) {
      // If verification fails, capture current metadata anyway
      for (const filepath of checkpoint.files_modified) {
        try {
          const metadata = await stateVerifier.captureFileMetadata(cwd, filepath);
          newSelfCheck.files.push(metadata);
        } catch (captureErr) {
          // Skip files that can't be captured
        }
      }
    }
  }

  // Capture git state
  try {
    newSelfCheck.git = await stateVerifier.captureGitState(cwd);
  } catch (gitErr) {
    console.error(`[checkpoint-loader] Failed to capture git state: ${gitErr.message}`);
  }

  // Update checkpoint in database
  const db = initDatabase(cwd);

  try {
    const stmt = db.prepare(`
      UPDATE agent_handoffs
      SET self_check = ?
      WHERE checkpoint_id = ?
    `);

    stmt.run(JSON.stringify(newSelfCheck), checkpointId);

    // Update checkpoint object with new self_check
    checkpoint.self_check = newSelfCheck;
  } finally {
    db.close();
  }

  return checkpoint;
}

/**
 * List checkpoints with optional filters
 *
 * Queries checkpoints from database and returns array with
 * verification status field.
 *
 * @param {string} cwd - Current working directory
 * @param {Object} filters - Optional filters
 * @param {string} [filters.agent_id] - Filter by agent ID
 * @param {string} [filters.thread_id] - Filter by thread ID
 * @param {string} [filters.status] - Filter by status
 * @returns {Promise<Array<Object>>} Array of checkpoint objects
 *
 * @example
 * // List all checkpoints
 * const checkpoints = await listCheckpoints(process.cwd());
 *
 * @example
 * // List checkpoints for specific agent
 * const checkpoints = await listCheckpoints(process.cwd(), { agent_id: 'abc-123' });
 */
async function listCheckpoints(cwd, filters = {}) {
  const db = initDatabase(cwd);

  try {
    let sql = 'SELECT checkpoint_id, agent_id, agent_type, phase, plan, checkpointed_at, work_summary, status, token_count, self_check FROM agent_handoffs WHERE 1=1';
    const params = [];

    if (filters.agent_id) {
      sql += ' AND agent_id = ?';
      params.push(filters.agent_id);
    }

    if (filters.thread_id) {
      sql += ' AND thread_id = ?';
      params.push(filters.thread_id);
    }

    if (filters.status) {
      sql += ' AND status = ?';
      params.push(filters.status);
    }

    sql += ' ORDER BY checkpointed_at DESC';

    const stmt = db.prepare(sql);
    const rows = stmt.all(...params);

    return rows.map((row) => {
      const parsed = parseCheckpoint(row);

      // Add verification status
      if (parsed.self_check) {
        parsed.verification_status = 'verified';
      } else {
        parsed.verification_status = 'unverified';
      }

      return parsed;
    });
  } finally {
    db.close();
  }
}

/**
 * Get checkpoint timeline for a thread
 *
 * Returns all checkpoints for a thread in chronological order with commit hashes.
 * Useful for visualizing the full history of work in a thread.
 *
 * @param {string} cwd - Current working directory
 * @param {string} threadId - Thread UUID
 * @returns {Promise<Array<Object>>} Array of checkpoint objects with commit_hash
 * @throws {Error} If database query fails
 *
 * @example
 * const timeline = await getCheckpointTimeline(process.cwd(), threadId);
 * timeline.forEach(cp => {
 *   console.log(`${cp.checkpointed_at}: ${cp.work_summary}`);
 *   console.log(`  Commit: ${cp.commit_hash?.slice(0, 8) || 'N/A'}`);
 * });
 */
async function getCheckpointTimeline(cwd, threadId) {
  const db = initDatabase(cwd);

  try {
    const stmt = db.prepare(`
      SELECT checkpoint_id, agent_id, agent_type, phase, plan,
             checkpointed_at, work_summary, pending_tasks,
             context_for_resume, self_check, status, token_count
      FROM agent_handoffs
      WHERE thread_id = ?
      ORDER BY checkpointed_at ASC
    `);

    const rows = stmt.all(threadId);

    return rows.map((row) => {
      const parsed = parseCheckpoint(row);

      // Extract commit_hash from self_check.git if available
      if (parsed.self_check && parsed.self_check.git) {
        parsed.commit_hash = parsed.self_check.git.commit_hash;
      }

      return parsed;
    });
  } finally {
    db.close();
  }
}

/**
 * Get checkpoint ancestors via parent chain
 *
 * Recursively finds all parent checkpoints by following parent_checkpoint_id.
 * Returns array ordered from oldest to newest (root ancestor first).
 *
 * @param {string} cwd - Current working directory
 * @param {string} checkpointId - Checkpoint UUID
 * @returns {Promise<Array<Object>>} Array of ancestor checkpoint objects
 * @throws {Error} If checkpoint not found
 *
 * @example
 * const ancestors = await getCheckpointAncestors(process.cwd(), checkpointId);
 * console.log(`Has ${ancestors.length} ancestors`);
 * ancestors.forEach(anc => console.log(`  - ${anc.checkpoint_id.slice(0, 8)}`));
 */
async function getCheckpointAncestors(cwd, checkpointId) {
  const db = initDatabase(cwd);

  try {
    const ancestors = [];
    let currentId = checkpointId;

    while (currentId) {
      const stmt = db.prepare(`
        SELECT checkpoint_id, agent_id, agent_type, phase, plan,
               checkpointed_at, work_summary, pending_tasks,
               context_for_resume, self_check, parent_checkpoint_id
        FROM agent_handoffs
        WHERE checkpoint_id = ?
      `);

      const row = stmt.get(currentId);

      if (!row) {
        throw new Error(`Checkpoint not found: ${currentId}`);
      }

      // Don't include the starting checkpoint in ancestors
      if (row.checkpoint_id !== checkpointId) {
        const parsed = parseCheckpoint(row);

        // Extract commit_hash from self_check.git if available
        if (parsed.self_check && parsed.self_check.git) {
          parsed.commit_hash = parsed.self_check.git.commit_hash;
        }

        ancestors.unshift(parsed); // Add to beginning to maintain order
      }

      currentId = row.parent_checkpoint_id;
    }

    return ancestors;
  } finally {
    db.close();
  }
}

/**
 * Get checkpoint descendants
 *
 * Recursively finds all child checkpoints by searching for checkpoints
 * where parent_checkpoint_id matches. Returns array ordered oldest to newest.
 *
 * @param {string} cwd - Current working directory
 * @param {string} checkpointId - Parent checkpoint UUID
 * @returns {Promise<Array<Object>>} Array of descendant checkpoint objects
 *
 * @example
 * const descendants = await getCheckpointDescendants(process.cwd(), checkpointId);
 * console.log(`Has ${descendants.length} descendants`);
 * descendants.forEach(desc => console.log(`  - ${desc.checkpoint_id.slice(0, 8)}`));
 */
async function getCheckpointDescendants(cwd, checkpointId) {
  const db = initDatabase(cwd);

  try {
    const descendants = [];
    const toProcess = [checkpointId];
    const seen = new Set([checkpointId]);

    while (toProcess.length > 0) {
      const currentId = toProcess.shift();

      const stmt = db.prepare(`
        SELECT checkpoint_id, agent_id, agent_type, phase, plan,
               checkpointed_at, work_summary, pending_tasks,
               context_for_resume, self_check, parent_checkpoint_id
        FROM agent_handoffs
        WHERE parent_checkpoint_id = ?
        ORDER BY checkpointed_at ASC
      `);

      const rows = stmt.all(currentId);

      for (const row of rows) {
        if (!seen.has(row.checkpoint_id)) {
          seen.add(row.checkpoint_id);
          toProcess.push(row.checkpoint_id);

          const parsed = parseCheckpoint(row);

          // Extract commit_hash from self_check.git if available
          if (parsed.self_check && parsed.self_check.git) {
            parsed.commit_hash = parsed.self_check.git.commit_hash;
          }

          descendants.push(parsed);
        }
      }
    }

    return descendants;
  } finally {
    db.close();
  }
}

/**
 * Get checkpoint with ancestors and descendants
 *
 * Returns the checkpoint with its full context including parent chain
 * and all descendant checkpoints. Useful for timeline visualization.
 *
 * @param {string} cwd - Current working directory
 * @param {string} checkpointId - Checkpoint UUID
 * @returns {Promise<Object>} Checkpoint with ancestors and descendants arrays
 * @throws {Error} If checkpoint not found
 *
 * @example
 * const context = await getCheckpointWithContext(process.cwd(), checkpointId);
 * console.log(`Checkpoint: ${context.checkpoint.checkpoint_id.slice(0, 8)}`);
 * console.log(`Ancestors: ${context.ancestors.length}`);
 * console.log(`Descendants: ${context.descendants.length}`);
 */
async function getCheckpointWithContext(cwd, checkpointId) {
  // Load the target checkpoint
  const checkpoint = await loadCheckpointRaw(cwd, checkpointId);

  if (!checkpoint) {
    throw new Error(`Checkpoint not found: ${checkpointId}`);
  }

  // Extract commit_hash from self_check.git if available
  if (checkpoint.self_check && checkpoint.self_check.git) {
    checkpoint.commit_hash = checkpoint.self_check.git.commit_hash;
  }

  // Get ancestors (parent chain)
  let ancestors = [];
  if (checkpoint.parent_checkpoint_id) {
    // Get the thread_id for filtering ancestors
    const db = initDatabase(cwd);
    try {
      const stmt = db.prepare('SELECT thread_id FROM agent_handoffs WHERE checkpoint_id = ?');
      const row = stmt.get(checkpointId);
      const threadId = row ? row.thread_id : null;
      db.close();

      // Get all ancestors by walking up the parent chain
      ancestors = await getCheckpointAncestors(cwd, checkpointId);
    } finally {
      if (db.open) db.close();
    }
  }

  // Get descendants
  const descendants = await getCheckpointDescendants(cwd, checkpointId);

  return {
    checkpoint,
    ancestors,
    descendants
  };
}

module.exports = {
  // Error class
  CheckpointVerificationError,

  // Loader functions
  loadCheckpoint,
  loadCheckpointRaw,
  parseCheckpoint,

  // Verification functions
  verifyCheckpointState,
  repairCheckpoint,

  // List functions
  listCheckpoints,

  // Time travel functions
  getCheckpointTimeline,
  getCheckpointAncestors,
  getCheckpointDescendants,
  getCheckpointWithContext
};
