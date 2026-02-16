/**
 * Checkpoint Compactor Module for GSD Agent Handoff System
 *
 * Provides progressive checkpoint compaction to control token growth in
 * long-running agent threads. Merges older checkpoints into summary
 * checkpoints while preserving thread narrative and final state.
 *
 * Key features:
 * - generateSummaryCheckpoint(): Aggregate multiple checkpoints into summary
 * - compactThread(): Compact checkpoints in a thread with threshold control
 * - compactCheckpointsBefore(): Compact checkpoints older than given date
 * - shouldCompactThread(): Check if thread exceeds compaction threshold
 * - autoCompactIfNeeded(): Automatically compact if threshold exceeded
 *
 * Compaction preserves:
 * - All decisions_made (union of unique decisions)
 * - All files_modified (union of unique file paths)
 * - pending_tasks from most recent checkpoint
 * - context_for_resume merged with latest taking precedence
 *
 * Original checkpoints are archived (status='archived') not deleted,
 * enabling recovery if needed.
 *
 * @module get-shit-done/lib/checkpoint-compactor
 */

const { randomUUID } = require('crypto');
const { initDatabase } = require('./database');
const { loadCheckpoint } = require('./checkpoint-loader');
const { writeCheckpoint } = require('./checkpoint-writer');
const { getThread, getThreadCheckpoints, updateThreadMetadata } = require('./thread-manager');

/**
 * Default compaction threshold - compact when thread has >10 checkpoints
 */
const DEFAULT_COMPACT_THRESHOLD = 10;

/**
 * Default number of recent checkpoints to keep un-compacted
 */
const DEFAULT_KEEP_RECENT = 3;

/**
 * Target token count for generated summary checkpoints
 */
const SUMMARY_TOKEN_TARGET = 5000;

/**
 * Generates a summary checkpoint from multiple checkpoints.
 *
 * Aggregates data from multiple checkpoints into a single summary checkpoint:
 * - work_summary: Concatenated summaries with timestamps
 * - decisions_made: Union of all decisions (unique)
 * - files_modified: Union of all files (unique)
 * - pending_tasks: From most recent checkpoint
 * - context_for_resume: Merge with latest taking precedence
 *
 * Sets is_summary=true, compacted_from=array of source checkpoint IDs.
 *
 * @param {string} cwd - Current working directory
 * @param {string} threadId - Thread UUID
 * @param {Array<Object>} checkpointsToCompact - Array of checkpoint objects from loadCheckpoint
 * @returns {Promise<Object>} Summary checkpoint object
 * @throws {Error} If checkpoints array is empty or write fails
 *
 * @example
 * const summary = await generateSummaryCheckpoint(
 *   process.cwd(),
 *   threadId,
 *   [checkpoint1, checkpoint2, checkpoint3]
 * );
 * console.log('Summary checkpoint ID:', summary.checkpoint_id);
 */
async function generateSummaryCheckpoint(cwd, threadId, checkpointsToCompact) {
  if (!checkpointsToCompact || checkpointsToCompact.length === 0) {
    throw new Error('Cannot generate summary from empty checkpoints array');
  }

  // Sort by checkpointed_at to ensure chronological order
  const sortedCheckpoints = [...checkpointsToCompact].sort((a, b) =>
    new Date(a.checkpointed_at) - new Date(b.checkpointed_at)
  );

  // Get most recent checkpoint for pending_tasks and context
  const mostRecent = sortedCheckpoints[sortedCheckpoints.length - 1];

  // Aggregate decisions (unique, in chronological order)
  const decisionsSet = new Set();
  for (const cp of sortedCheckpoints) {
    if (cp.decisions_made && Array.isArray(cp.decisions_made)) {
      for (const decision of cp.decisions_made) {
        decisionsSet.add(decision);
      }
    }
  }
  const aggregatedDecisions = Array.from(decisionsSet);

  // Aggregate files_modified (unique)
  const filesSet = new Set();
  for (const cp of sortedCheckpoints) {
    if (cp.files_modified && Array.isArray(cp.files_modified)) {
      for (const file of cp.files_modified) {
        filesSet.add(file);
      }
    }
  }
  const aggregatedFiles = Array.from(filesSet);

  // Build concatenated work summary with timestamps
  const summaryParts = sortedCheckpoints.map((cp, idx) => {
    const timestamp = new Date(cp.checkpointed_at).toISOString().slice(0, 19).replace('T', ' ');
    const agentType = cp.agent_type || 'unknown';
    const summary = cp.work_summary || '(no summary)';
    return `[${timestamp} ${agentType}] ${summary}`;
  });
  const aggregatedSummary = summaryParts.join('\n') + '\n';

  // Merge context_for_resume with latest taking precedence
  let mergedContext = {};
  for (const cp of sortedCheckpoints) {
    if (cp.context_for_resume && typeof cp.context_for_resume === 'object') {
      mergedContext = { ...mergedContext, ...cp.context_for_resume };
    }
  }

  // Get phase/plan from most recent or earliest
  const phase = mostRecent.phase || sortedCheckpoints[0].phase;
  const plan = mostRecent.plan || sortedCheckpoints[0].plan;

  // Extract source checkpoint IDs
  const sourceCheckpointIds = sortedCheckpoints.map(cp => cp.checkpoint_id);

  // Build summary checkpoint data
  const summaryCheckpointData = {
    checkpoint_id: randomUUID(),
    agent_id: mostRecent.agent_id,
    agent_type: mostRecent.agent_type,
    phase,
    plan,
    work_summary: `Summary of ${sortedCheckpoints.length} checkpoint(s):\n${aggregatedSummary}`,
    pending_tasks: mostRecent.pending_tasks || [],
    context_for_resume: mergedContext,
    decisions_made: aggregatedDecisions.length > 0 ? aggregatedDecisions : null,
    files_modified: aggregatedFiles.length > 0 ? aggregatedFiles : null,
    thread_id: threadId,
    parent_checkpoint_id: sortedCheckpoints[0].parent_checkpoint_id,
    // Compaction metadata
    compacted_from: sourceCheckpointIds,
    compacted_at: new Date().toISOString(),
    is_summary: true
  };

  // Write summary checkpoint
  const result = await writeCheckpoint(cwd, summaryCheckpointData);

  // Return full checkpoint object with generated fields
  return {
    ...summaryCheckpointData,
    checkpoint_id: result.checkpoint_id,
    token_count: result.token_count,
    checkpointed_at: new Date().toISOString()
  };
}

/**
 * Compacts checkpoints in a thread.
 *
 * Selects oldest checkpoints for compaction based on threshold and keepRecent
 * parameters. Creates a summary checkpoint and archives original checkpoints.
 *
 * @param {string} cwd - Current working directory
 * @param {string} threadId - Thread UUID
 * @param {Object} options - Compaction options
 * @param {number} [options.threshold=10] - Minimum checkpoints before compaction
 * @param {number} [options.keepRecent=3] - Number of recent checkpoints to keep un-compacted
 * @returns {Promise<Object>} Compaction result with compacted count, summary_id, archived_ids
 *
 * @example
 * const result = await compactThread(process.cwd(), threadId, {
 *   threshold: 10,
 *   keepRecent: 3
 * });
 * console.log('Compacted:', result.compressed, 'Summary ID:', result.summary_checkpoint_id);
 */
async function compactThread(cwd, threadId, options = {}) {
  const { threshold = DEFAULT_COMPACT_THRESHOLD, keepRecent = DEFAULT_KEEP_RECENT } = options;

  // Get thread checkpoints (excluding archived)
  const checkpoints = getThreadCheckpoints(cwd, threadId, { includeArchived: false });

  const totalCount = checkpoints.length;
  const compactableCount = totalCount - keepRecent;

  // Check if compaction is needed
  if (compactableCount < threshold) {
    return {
      compacted: 0,
      message: `Thread has ${totalCount} checkpoint(s), threshold is ${threshold} (keeping ${keepRecent} recent)`,
      thread_id: threadId
    };
  }

  // Select oldest compactable checkpoints
  // Sort by checkpointed_at ASC (oldest first), take all but the most recent keepRecent
  const sortedByOldest = [...checkpoints].sort((a, b) =>
    new Date(a.checkpointed_at) - new Date(b.checkpointed_at)
  );
  const toCompact = sortedByOldest.slice(0, compactableCount);

  // Generate summary checkpoint
  const summaryCheckpoint = await generateSummaryCheckpoint(cwd, threadId, toCompact);

  // Archive original checkpoints
  const db = initDatabase(cwd);
  const archivedIds = [];

  try {
    const archiveStmt = db.prepare(`
      UPDATE agent_handoffs
      SET status = 'archived'
      WHERE checkpoint_id = ?
    `);

    for (const cp of toCompact) {
      archiveStmt.run(cp.checkpoint_id);
      archivedIds.push(cp.checkpoint_id);
    }

    // Update thread metadata to reflect reduced checkpoint count
    // We subtract compacted checkpoints from total_checkpoints
    const updateThreadStmt = db.prepare(`
      UPDATE checkpoint_threads
      SET total_checkpoints = total_checkpoints - ?,
          updated_at = ?
      WHERE thread_id = ?
    `);
    updateThreadStmt.run(toCompact.length, new Date().toISOString(), threadId);
  } finally {
    db.close();
  }

  return {
    compacted: toCompact.length,
    summary_checkpoint_id: summaryCheckpoint.checkpoint_id,
    archived_ids: archivedIds,
    thread_id: threadId
  };
}

/**
 * Compacts checkpoints created before a given date.
 *
 * Supports optional thread filtering and dry-run mode for preview.
 * Groups checkpoints by thread and compacts each thread separately.
 *
 * @param {string} cwd - Current working directory
 * @param {string|Date} beforeDate - Date threshold (ISO string or Date object)
 * @param {Object} options - Compaction options
 * @param {string} [options.threadId] - Optional thread ID filter
 * @param {boolean} [options.dryRun=false] - Preview mode, skip actual writes
 * @returns {Promise<Object>} Compaction result with totals and summary IDs
 *
 * @example
 * // Preview compaction
 * const preview = await compactCheckpointsBefore(
 *   process.cwd(),
 *   '2026-02-01T00:00:00Z',
 *   { dryRun: true }
 * );
 *
 * // Execute compaction
 * const result = await compactCheckpointsBefore(
 *   process.cwd(),
 *   '2026-02-01T00:00:00Z'
 * );
 */
async function compactCheckpointsBefore(cwd, beforeDate, options = {}) {
  const { threadId, dryRun = false } = options;

  // Parse date
  const cutoffDate = beforeDate instanceof Date ? beforeDate : new Date(beforeDate);
  const cutoffIso = cutoffDate.toISOString();

  const db = initDatabase(cwd);

  try {
    // Build query for checkpoints to compact
    let sql = `
      SELECT thread_id, COUNT(*) as count
      FROM agent_handoffs
      WHERE checkpointed_at < ? AND status != 'archived'
    `;
    const params = [cutoffIso];

    if (threadId) {
      sql += ' AND thread_id = ?';
      params.push(threadId);
    }

    sql += ' GROUP BY thread_id';

    const threadCounts = db.prepare(sql).all(...params);

    if (dryRun) {
      // Return preview without modifying data
      const preview = {
        dry_run: true,
        cutoff_date: cutoffIso,
        threads_compactable: threadCounts.length,
        threads: threadCounts.map(t => ({
          thread_id: t.thread_id,
          compactable_count: t.count
        }))
      };
      return preview;
    }

    // Compact each thread
    const summaryIds = [];
    let totalCompacted = 0;

    for (const threadRow of threadCounts) {
      const result = await compactThread(cwd, threadRow.thread_id, {
        threshold: 1, // Compact any eligible checkpoints
        keepRecent: 0 // Don't keep recent, compact all before cutoff
      });
      if (result.compressed > 0) {
        totalCompacted += result.compressed;
        summaryIds.push(result.summary_checkpoint_id);
      }
    }

    return {
      compacted_total: totalCompacted,
      threads_compacted: summaryIds.length,
      summary_ids: summaryIds,
      cutoff_date: cutoffIso
    };
  } finally {
    db.close();
  }
}

/**
 * Checks if a thread should be compacted based on threshold.
 *
 * @param {string} cwd - Current working directory
 * @param {string} threadId - Thread UUID
 * @param {number} threshold - Checkpoint count threshold
 * @returns {{shouldCompact: boolean, count: number, threshold: number}} Check result
 *
 * @example
 * const result = shouldCompactThread(process.cwd(), threadId, 10);
 * if (result.shouldCompact) {
 *   console.log('Thread has', result.count, 'checkpoints, exceeding threshold of', result.threshold);
 * }
 */
function shouldCompactThread(cwd, threadId, threshold) {
  const checkpoints = getThreadCheckpoints(cwd, threadId, { includeArchived: false });
  const count = checkpoints.length;

  return {
    shouldCompact: count >= threshold,
    count,
    threshold
  };
}

/**
 * Automatically compacts a thread if it exceeds the default threshold.
 *
 * Checks if thread exceeds DEFAULT_COMPACT_THRESHOLD and compacts if needed.
 *
 * @param {string} cwd - Current working directory
 * @param {string} threadId - Thread UUID
 * @returns {Promise<Object>} Compaction result or { compacted: 0 } if not needed
 *
 * @example
 * const result = await autoCompactIfNeeded(process.cwd(), threadId);
 * if (result.compressed > 0) {
 *   console.log('Auto-compacted', result.compressed, 'checkpoints');
 * }
 */
async function autoCompactIfNeeded(cwd, threadId) {
  const status = shouldCompactThread(cwd, threadId, DEFAULT_COMPACT_THRESHOLD);

  if (!status.shouldCompact) {
    return { compacted: 0, message: 'Thread does not exceed compaction threshold' };
  }

  return compactThread(cwd, threadId, {
    threshold: DEFAULT_COMPACT_THRESHOLD,
    keepRecent: DEFAULT_KEEP_RECENT
  });
}

module.exports = {
  // Constants
  DEFAULT_COMPACT_THRESHOLD,
  DEFAULT_KEEP_RECENT,
  SUMMARY_TOKEN_TARGET,

  // Functions
  generateSummaryCheckpoint,
  compactThread,
  compactCheckpointsBefore,
  shouldCompactThread,
  autoCompactIfNeeded
};
