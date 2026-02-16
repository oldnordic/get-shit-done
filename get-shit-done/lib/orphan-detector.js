/**
 * Orphan Detection Module for GSD Agent Handoff System
 *
 * Detects and cleans up orphaned checkpoints from crashed or abandoned
 * agent sessions. Orphaned checkpoints are checkpoints that were never
 * resumed (resumed_at is NULL) and are older than a threshold.
 *
 * Orphan types:
 * - NEVER_RESUMED: Checkpoint written but never loaded (resumed_at IS NULL, status='active')
 * - ABANDONED_THREAD: Checkpoint where thread has no more checkpoints after this one
 * - FAILED_HANDOFF: Checkpoint with HANDOFF signal but no continuation agent
 *
 * Key features:
 * - detectOrphans(): Find abandoned checkpoints by type and age
 * - getOrphanStats(): Group orphans by type with totals and token waste
 * - markOrphans(): Update status without deletion (mark as 'orphan')
 * - cleanupOrphans(): Remove orphans with dry-run safety
 * - adoptOrphan(): Reassign orphan to new thread
 *
 * @module get-shit-done/lib/orphan-detector
 */

const { initDatabase } = require('./database');
const { loadCheckpointRaw } = require('./checkpoint-loader');

/**
 * Orphan type enum
 *
 * Defines the different categories of orphaned checkpoints:
 * - NEVER_RESUMED: Checkpoint was written but never loaded by a continuation agent
 * - ABANDONED_THREAD: Thread has no activity after this checkpoint
 * - FAILED_HANDOFF: HANDOFF signal detected but no continuation agent spawned
 */
const OrphanType = {
  NEVER_RESUMED: 'never_resumed',
  ABANDONED_THREAD: 'abandoned_thread',
  FAILED_HANDOFF: 'failed_handoff'
};

/**
 * Default age threshold for orphan detection (24 hours)
 * Checkpoints younger than this are not considered orphans
 */
const DEFAULT_ORPHAN_AGE_HOURS = 24;

/**
 * Detects orphaned checkpoints in the database.
 *
 * Finds checkpoints that meet orphan criteria:
 * - resumed_at IS NULL or empty string
 * - status != 'archived'
 * - checkpointed_at is older than age threshold
 *
 * Supports filtering by orphan type and thread ID.
 *
 * @param {string} cwd - Current working directory
 * @param {Object} options - Detection options
 * @param {string} [options.type] - Filter by orphan type (never_resumed, abandoned_thread, failed_handoff)
 * @param {string} [options.threadId] - Filter by thread ID
 * @param {number} [options.olderThan=DEFAULT_ORPHAN_AGE_HOURS] - Age threshold in hours
 * @returns {Array<Object>} Array of orphan checkpoint objects
 *
 * @example
 * const orphans = detectOrphans(process.cwd(), {
 *   type: 'never_resumed',
 *   olderThan: 48
 * });
 * console.log(`Found ${orphans.length} orphans`);
 * orphans.forEach(o => {
 *   console.log(`  - ${o.checkpoint_id}: ${o.orphan_type}, ${o.age_hours}h old`);
 * });
 */
function detectOrphans(cwd, options = {}) {
  const {
    type = null,
    threadId = null,
    olderThan = DEFAULT_ORPHAN_AGE_HOURS
  } = options;

  const db = initDatabase(cwd);

  try {
    // Build query for orphan detection
    let sql = `
      SELECT
        checkpoint_id,
        thread_id,
        agent_id,
        agent_type,
        phase,
        plan,
        checkpointed_at,
        work_summary,
        token_count,
        status,
        resumed_at
      FROM agent_handoffs
      WHERE (resumed_at IS NULL OR resumed_at = '')
        AND status != 'archived'
        AND datetime(checkpointed_at) < datetime('now', '-${olderThan} hours')
    `;
    const params = [];

    // Add thread filter
    if (threadId) {
      sql += ' AND thread_id = ?';
      params.push(threadId);
    }

    // Add type filter (requires additional logic)
    let typeFilter = null;
    if (type === OrphanType.NEVER_RESUMED) {
      // Default query already covers this
      typeFilter = OrphanType.NEVER_RESUMED;
    } else if (type === OrphanType.ABANDONED_THREAD) {
      // Need to check if thread has newer checkpoints
      typeFilter = OrphanType.ABANDONED_THREAD;
    } else if (type === OrphanType.FAILED_HANDOFF) {
      // Check if work_summary contains HANDOFF signal
      sql += " AND work_summary LIKE '%## HANDOFF%'";
      typeFilter = OrphanType.FAILED_HANDOFF;
    }

    sql += ' ORDER BY checkpointed_at ASC';

    const rows = db.prepare(sql).all(...params);

    // Calculate age and classify orphan type
    const now = new Date();
    const orphans = [];

    for (const row of rows) {
      const checkpointedAt = new Date(row.checkpointed_at);
      const ageMs = now - checkpointedAt;
      const ageHours = Math.round(ageMs / (1000 * 60 * 60));

      let orphanType = typeFilter;

      // Auto-determine orphan type if not filtered
      if (!orphanType) {
        // Check for FAILED_HANDOFF pattern
        if (row.work_summary && row.work_summary.includes('## HANDOFF')) {
          orphanType = OrphanType.FAILED_HANDOFF;
        } else {
          // Default to NEVER_RESUMED
          orphanType = OrphanType.NEVER_RESUMED;
        }
      }

      // Check for ABANDONED_THREAD if requested or auto-detecting
      if (orphanType === OrphanType.ABANDONED_THREAD || !type) {
        // Check if thread has any newer checkpoints
        const newerCheck = db.prepare(`
          SELECT COUNT(*) as count
          FROM agent_handoffs
          WHERE thread_id = ?
            AND checkpointed_at > ?
            AND status != 'archived'
        `).get(row.thread_id, row.checkpointed_at);

        if (newerCheck.count === 0) {
          orphanType = OrphanType.ABANDONED_THREAD;
        } else if (!type) {
          orphanType = OrphanType.NEVER_RESUMED;
        }
      }

      orphans.push({
        checkpoint_id: row.checkpoint_id,
        thread_id: row.thread_id,
        agent_id: row.agent_id,
        agent_type: row.agent_type,
        phase: row.phase,
        plan: row.plan,
        checkpointed_at: row.checkpointed_at,
        work_summary: row.work_summary,
        token_count: row.token_count,
        age_hours: ageHours,
        orphan_type: orphanType
      });
    }

    // Filter by type if specified (and not already applied in query)
    if (type && type !== OrphanType.FAILED_HANDOFF) {
      return orphans.filter(o => o.orphan_type === type);
    }

    return orphans;
  } finally {
    db.close();
  }
}

/**
 * Gets orphan statistics grouped by type.
 *
 * Detects all orphans and aggregates statistics:
 * - Total orphan count
 * - Count by orphan type
 * - Total tokens wasted
 * - Oldest orphan
 *
 * @param {string} cwd - Current working directory
 * @returns {{total_orphans: number, by_type: Object, total_tokens_wasted: number, oldest_orphan: Object|null}}
 *
 * @example
 * const stats = getOrphanStats(process.cwd());
 * console.log(`Total orphans: ${stats.total_orphans}`);
 * console.log(`By type:`, stats.by_type);
 * console.log(`Tokens wasted: ${stats.total_tokens_wasted}`);
 * console.log(`Oldest: ${stats.oldest_orphan.checkpoint_id} (${stats.oldest_orphan.age_hours}h)`);
 */
function getOrphanStats(cwd) {
  const orphans = detectOrphans(cwd);

  // Group by type
  const byType = {
    [OrphanType.NEVER_RESUMED]: 0,
    [OrphanType.ABANDONED_THREAD]: 0,
    [OrphanType.FAILED_HANDOFF]: 0
  };

  let totalTokensWasted = 0;
  let oldestOrphan = null;
  let maxAge = 0;

  for (const orphan of orphans) {
    byType[orphan.orphan_type] = (byType[orphan.orphan_type] || 0) + 1;
    totalTokensWasted += orphan.token_count || 0;

    if (orphan.age_hours > maxAge) {
      maxAge = orphan.age_hours;
      oldestOrphan = orphan;
    }
  }

  return {
    total_orphans: orphans.length,
    by_type: byType,
    total_tokens_wasted: totalTokensWasted,
    oldest_orphan: oldestOrphan
  };
}

/**
 * Marks orphaned checkpoints with a specified status.
 *
 * Updates the status column for specified checkpoint IDs.
 * Uses transaction for batch update safety.
 *
 * @param {string} cwd - Current working directory
 * @param {Array<string>} orphanIds - Array of checkpoint IDs to mark
 * @param {string} [status='orphan'] - Status value to set
 * @returns {{marked_count: number, status: string}}
 *
 * @example
 * const result = markOrphans(process.cwd(), [
 *   'abc-123', 'def-456'
 * ], 'orphan');
 * console.log(`Marked ${result.marked_count} checkpoints as ${result.status}`);
 */
function markOrphans(cwd, orphanIds, status = 'orphan') {
  if (!Array.isArray(orphanIds) || orphanIds.length === 0) {
    return { marked_count: 0, status };
  }

  const db = initDatabase(cwd);

  try {
    const markStmt = db.prepare(`
      UPDATE agent_handoffs
      SET status = ?
      WHERE checkpoint_id = ?
    `);

    const markMany = db.transaction((ids) => {
      let count = 0;
      for (const id of ids) {
        const result = markStmt.run(status, id);
        if (result.changes > 0) {
          count++;
        }
      }
      return count;
    });

    const markedCount = markMany(orphanIds);

    return {
      marked_count: markedCount,
      status
    };
  } finally {
    db.close();
  }
}

/**
 * Cleans up orphaned checkpoints with dry-run safety.
 *
 * Detects orphans and either:
 * - Dry run: Returns preview without changes
 * - Mark only: Updates status to 'orphan' without deletion
 * - Full cleanup: Deletes orphans from agent_handoffs and thread_approvals
 *
 * @param {string} cwd - Current working directory
 * @param {Object} options - Cleanup options
 * @param {boolean} [options.dryRun=false] - Preview mode, don't modify data
 * @param {number} [options.olderThan=DEFAULT_ORPHAN_AGE_HOURS] - Age threshold in hours
 * @param {boolean} [options.markOnly=false] - Mark as orphan instead of deleting
 * @returns {{deleted_count: number, marked_count: number, tokens_freed: number, preview: Array|null}}
 *
 * @example
 * // Preview cleanup
 * const preview = cleanupOrphans(process.cwd(), { dryRun: true });
 * console.log(`Would delete ${preview.deleted_count} orphans`);
 * console.log(`Would free ${preview.tokens_freed} tokens`);
 *
 * @example
 * // Execute cleanup
 * const result = cleanupOrphans(process.cwd());
 * console.log(`Deleted ${result.deleted_count} orphans`);
 * console.log(`Freed ${result.tokens_freed} tokens`);
 */
function cleanupOrphans(cwd, options = {}) {
  const {
    dryRun = false,
    olderThan = DEFAULT_ORPHAN_AGE_HOURS,
    markOnly = false
  } = options;

  // Detect orphans
  const orphans = detectOrphans(cwd, { olderThan });

  if (dryRun) {
    // Return preview without modifications
    const totalTokens = orphans.reduce((sum, o) => sum + (o.token_count || 0), 0);

    return {
      deleted_count: orphans.length,
      marked_count: 0,
      tokens_freed: totalTokens,
      preview: orphans.map(o => ({
        checkpoint_id: o.checkpoint_id,
        thread_id: o.thread_id,
        orphan_type: o.orphan_type,
        age_hours: o.age_hours,
        token_count: o.token_count
      }))
    };
  }

  if (markOnly) {
    // Mark orphans without deletion
    const orphanIds = orphans.map(o => o.checkpoint_id);
    const result = markOrphans(cwd, orphanIds, 'orphan');

    return {
      deleted_count: 0,
      marked_count: result.marked_count,
      tokens_freed: 0
    };
  }

  // Full cleanup - delete orphans
  const db = initDatabase(cwd);
  const orphanIds = orphans.map(o => o.checkpoint_id);
  let deletedCount = 0;
  let tokensFreed = 0;

  try {
    const deleteHandoffs = db.prepare(`
      DELETE FROM agent_handoffs
      WHERE checkpoint_id = ?
    `);

    const deleteApprovals = db.prepare(`
      DELETE FROM thread_approvals
      WHERE checkpoint_id = ?
    `);

    const deleteMany = db.transaction((ids) => {
      let count = 0;
      let tokens = 0;

      for (const id of ids) {
        // Get token count before deletion
        const row = db.prepare('SELECT token_count FROM agent_handoffs WHERE checkpoint_id = ?').get(id);
        if (row) {
          tokens += row.token_count || 0;
        }

        // Delete from both tables
        deleteApprovals.run(id);
        const result = deleteHandoffs.run(id);
        if (result.changes > 0) {
          count++;
        }
      }

      return { count, tokens };
    });

    const result = deleteMany(orphanIds);
    deletedCount = result.count;
    tokensFreed = result.tokens;

    return {
      deleted_count: deletedCount,
      marked_count: 0,
      tokens_freed: tokensFreed
    };
  } finally {
    db.close();
  }
}

/**
 * Adopts an orphan checkpoint by reassigning it to a new thread.
 *
 * Updates the thread_id and status for an orphan checkpoint,
 * effectively "adopting" it into a new thread for continuation.
 *
 * @param {string} cwd - Current working directory
 * @param {string} checkpointId - Checkpoint UUID to adopt
 * @param {string} newThreadId - New thread UUID to assign
 * @returns {{adopted: boolean, checkpoint_id: string, new_thread_id: string}}
 * @throws {Error} If checkpoint not found or database update fails
 *
 * @example
 * const result = adoptOrphan(process.cwd(), 'abc-123', 'new-thread-456');
 * if (result.adopted) {
 *   console.log(`Adopted checkpoint ${result.checkpoint_id} into thread ${result.new_thread_id}`);
 * }
 */
function adoptOrphan(cwd, checkpointId, newThreadId) {
  const db = initDatabase(cwd);

  try {
    // Check if checkpoint exists
    const existing = db.prepare('SELECT checkpoint_id FROM agent_handoffs WHERE checkpoint_id = ?').get(checkpointId);

    if (!existing) {
      throw new Error(`Checkpoint not found: ${checkpointId}`);
    }

    // Update checkpoint with new thread and active status
    const stmt = db.prepare(`
      UPDATE agent_handoffs
      SET thread_id = ?, status = 'active'
      WHERE checkpoint_id = ?
    `);

    const result = stmt.run(newThreadId, checkpointId);

    if (result.changes === 0) {
      throw new Error(`Failed to adopt checkpoint: ${checkpointId}`);
    }

    return {
      adopted: true,
      checkpoint_id: checkpointId,
      new_thread_id: newThreadId
    };
  } finally {
    db.close();
  }
}

module.exports = {
  // Constants
  OrphanType,
  DEFAULT_ORPHAN_AGE_HOURS,

  // Functions
  detectOrphans,
  getOrphanStats,
  markOrphans,
  cleanupOrphans,
  adoptOrphan
};
