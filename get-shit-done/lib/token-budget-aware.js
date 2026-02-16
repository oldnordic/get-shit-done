/**
 * Token Budget Awareness Module for GSD Agent Handoff System
 *
 * Provides token budget monitoring and auto-compaction triggering for
 * long-running agent threads. Monitors thread token usage and automatically
 * triggers compaction when approaching context limits to prevent token exhaustion.
 *
 * Key features:
 * - getThreadTokenBudget(): Calculate thread token usage and remaining budget
 * - shouldAutoCompact(): Determine if thread needs compaction based on thresholds
 * - monitorTokenBudget(): Callback-based monitoring with optional auto-compact
 * - triggerAutoCompact(): Execute compaction with logging and result tracking
 * - getSystemTokenStats(): System-wide token statistics across all threads
 *
 * @module get-shit-done/lib/token-budget-aware
 */

const { getThreadCheckpoints, getThread } = require('./thread-manager');
const { compactThread } = require('./checkpoint-compactor');
const { MAX_CONTEXT_TOKENS } = require('./token-counter');

/**
 * Auto-compaction threshold - trigger compaction at 75K tokens
 * This is 37.5% of 200K context window, leaving buffer for continued work
 */
const AUTO_COMPACT_THRESHOLD = 75000;

/**
 * Auto-compaction percentage - compact when thread uses 75% of budget
 */
const AUTO_COMPACT_PERCENTAGE = 0.75;

/**
 * Critical threshold - warning at 75% of context (150K tokens)
 */
const CRITICAL_THRESHOLD = 150000;

/**
 * Gets token budget information for a thread.
 *
 * Calculates total token usage across all checkpoints in a thread,
 * including summary checkpoint token savings from compaction.
 * Returns budget status with remaining tokens and status indicator.
 *
 * @param {string} cwd - Current working directory
 * @param {string} threadId - Thread UUID
 * @returns {{total_tokens_used: number, checkpoint_count: number, average_tokens: number, budget_remaining: number, budget_percent: number, status: string}}
 * @throws {Error} If thread not found or database query fails
 *
 * @example
 * const budget = getThreadTokenBudget(process.cwd(), threadId);
 * console.log(`Used: ${budget.total_tokens_used} / ${MAX_CONTEXT_TOKENS}`);
 * console.log(`Status: ${budget.status}`); // 'ok' | 'warning' | 'critical'
 */
function getThreadTokenBudget(cwd, threadId) {
  const thread = getThread(cwd, threadId);

  if (!thread) {
    throw new Error(`Thread not found: ${threadId}`);
  }

  // Get thread checkpoints (excluding archived)
  const checkpoints = getThreadCheckpoints(cwd, threadId, { includeArchived: false });

  let totalTokensUsed = 0;
  for (const cp of checkpoints) {
    totalTokensUsed += cp.token_count || 0;
  }

  const checkpointCount = checkpoints.length;
  const averageTokens = checkpointCount > 0 ? Math.round(totalTokensUsed / checkpointCount) : 0;
  const budgetRemaining = Math.max(0, MAX_CONTEXT_TOKENS - totalTokensUsed);
  const budgetPercent = totalTokensUsed / MAX_CONTEXT_TOKENS;

  // Determine status based on usage
  let status = 'ok';
  if (totalTokensUsed >= CRITICAL_THRESHOLD) {
    status = 'critical';
  } else if (totalTokensUsed >= AUTO_COMPACT_THRESHOLD) {
    status = 'warning';
  }

  return {
    total_tokens_used: totalTokensUsed,
    checkpoint_count: checkpointCount,
    average_tokens: averageTokens,
    budget_remaining: budgetRemaining,
    budget_percent: budgetPercent,
    status
  };
}

/**
 * Determines if a thread should be auto-compacted based on thresholds.
 *
 * Checks both absolute token threshold (AUTO_COMPACT_THRESHOLD) and
 * percentage threshold (AUTO_COMPACT_PERCENTAGE). Returns detailed
 * reasoning for the decision.
 *
 * @param {string} cwd - Current working directory
 * @param {string} threadId - Thread UUID
 * @param {Object} options - Threshold options
 * @param {number} [options.threshold=AUTO_COMPACT_THRESHOLD] - Absolute token threshold
 * @param {number} [options.percentage=AUTO_COMPACT_PERCENTAGE] - Percentage threshold (0-1)
 * @returns {{shouldCompact: boolean, reason: string, current_tokens: number, threshold: number, percentage: number}}
 *
 * @example
 * const result = shouldAutoCompact(process.cwd(), threadId);
 * if (result.shouldCompact) {
 *   console.log(`Compaction needed: ${result.reason}`);
 *   console.log(`Current: ${result.current_tokens}, Threshold: ${result.threshold}`);
 * }
 */
function shouldAutoCompact(cwd, threadId, options = {}) {
  const {
    threshold = AUTO_COMPACT_THRESHOLD,
    percentage = AUTO_COMPACT_PERCENTAGE
  } = options;

  const budget = getThreadTokenBudget(cwd, threadId);
  const currentTokens = budget.total_tokens_used;
  const currentPercent = budget.budget_percent;

  // Check absolute threshold
  if (currentTokens >= threshold) {
    return {
      shouldCompact: true,
      reason: 'threshold_exceeded',
      current_tokens: currentTokens,
      threshold,
      percentage: currentPercent
    };
  }

  // Check percentage threshold
  if (currentPercent >= percentage) {
    return {
      shouldCompact: true,
      reason: 'percentage_exceeded',
      current_tokens: currentTokens,
      threshold: Math.round(MAX_CONTEXT_TOKENS * percentage),
      percentage: currentPercent
    };
  }

  return {
    shouldCompact: false,
    reason: 'none',
    current_tokens: currentTokens,
    threshold,
    percentage: currentPercent
  };
}

/**
 * Monitors token budget with optional callback and auto-compaction.
 *
 * Calculates current budget status and calls the onThreshold callback
 * if provided. If auto_compact is true and compaction is needed,
 * triggers compaction automatically.
 *
 * @param {string} cwd - Current working directory
 * @param {string} threadId - Thread UUID
 * @param {Function} [onThreshold] - Callback function receiving budget status
 * @param {Object} options - Monitoring options
 * @param {boolean} [options.auto_compact=false] - Whether to auto-compact if needed
 * @returns {Object} Budget status object with optional compaction result
 *
 * @example
 * // Monitor with callback
 * monitorTokenBudget(process.cwd(), threadId, (status) => {
 *   console.log(`Budget status: ${status.status}`);
 * });
 *
 * @example
 * // Monitor with auto-compaction
 * const result = monitorTokenBudget(process.cwd(), threadId, null, {
 *   auto_compact: true
 * });
 * if (result.compacted) {
 *   console.log('Auto-compacted', result.compacted_count, 'checkpoints');
 * }
 */
function monitorTokenBudget(cwd, threadId, onThreshold, options = {}) {
  const { auto_compact = false } = options;

  // Get current budget status
  const budget = getThreadTokenBudget(cwd, threadId);

  // Call threshold callback if provided
  if (typeof onThreshold === 'function') {
    try {
      onThreshold(budget);
    } catch (err) {
      console.error(`[token-budget-aware] Threshold callback error: ${err.message}`);
    }
  }

  // Auto-compact if enabled and needed
  let compactionResult = null;
  if (auto_compact) {
    const shouldCompact = shouldAutoCompact(cwd, threadId);

    if (shouldCompact.shouldCompact) {
      console.error(`[token-budget-aware] Auto-compaction triggered for thread ${threadId}`);
      console.error(`  Reason: ${shouldCompact.reason}`);
      console.error(`  Current tokens: ${shouldCompact.current_tokens}`);

      compactionResult = triggerAutoCompact(cwd, threadId, {
        force: true // Already checked shouldCompact
      });
    }
  }

  return {
    ...budget,
    compacted: compactionResult ? compactionResult.compressed : 0
  };
}

/**
 * Triggers auto-compaction for a thread with logging.
 *
 * Executes compaction on the thread, logs results to stderr,
 * and returns detailed compaction result including tokens saved.
 *
 * @param {string} cwd - Current working directory
 * @param {string} threadId - Thread UUID
 * @param {Object} options - Compaction options
 * @param {boolean} [options.force=false] - Force compaction regardless of threshold
 * @param {boolean} [options.dryRun=false] - Preview mode, don't actually compact
 * @returns {{compacted: number, summary_checkpoint_id: string|null, tokens_saved: number|null}}
 *
 * @example
 * const result = triggerAutoCompact(process.cwd(), threadId, {
 *   force: true
 * });
 * console.log('Compacted:', result.compacted);
 * console.log('Summary ID:', result.summary_checkpoint_id);
 */
function triggerAutoCompact(cwd, threadId, options = {}) {
  const { force = false, dryRun = false } = options;

  // Check if compaction is needed (unless forced)
  if (!force) {
    const check = shouldAutoCompact(cwd, threadId);
    if (!check.shouldCompact) {
      console.error(`[token-budget-aware] No compaction needed for thread ${threadId}`);
      console.error(`  Current tokens: ${check.current_tokens}`);
      console.error(`  Threshold: ${check.threshold}`);
      return {
        compacted: 0,
        summary_checkpoint_id: null,
        tokens_saved: null
      };
    }
  }

  // Execute compaction
  console.error(`[token-budget-aware] Starting compaction for thread ${threadId}`);

  const result = compactThread(cwd, threadId, {
    threshold: 1, // Compact any eligible checkpoints
    keepRecent: 3
  });

  if (dryRun) {
    console.error(`[token-budget-aware] Dry run - would compact ${result.message}`);
    return {
      compacted: 0,
      summary_checkpoint_id: null,
      tokens_saved: null,
      dry_run: true,
      message: result.message
    };
  }

  if (result.compressed > 0) {
    console.error(`[token-budget-aware] Compaction complete`);
    console.error(`  Compacted ${result.compressed} checkpoint(s)`);
    console.error(`  Summary checkpoint ID: ${result.summary_checkpoint_id}`);
    console.error(`  Archived checkpoint IDs: ${result.archived_ids.join(', ')}`);

    // Calculate tokens saved (estimate from archived checkpoints)
    const db = require('./database').initDatabase(cwd);
    try {
      let tokensSaved = 0;
      for (const archivedId of result.archived_ids) {
        const row = db.prepare('SELECT token_count FROM agent_handoffs WHERE checkpoint_id = ?').get(archivedId);
        if (row) {
          tokensSaved += row.token_count || 0;
        }
      }

      // Get summary checkpoint token count
      let summaryTokens = 0;
      if (result.summary_checkpoint_id) {
        const summaryRow = db.prepare('SELECT token_count FROM agent_handoffs WHERE checkpoint_id = ?').get(result.summary_checkpoint_id);
        if (summaryRow) {
          summaryTokens = summaryRow.token_count || 0;
        }
      }

      const netTokensSaved = tokensSaved - summaryTokens;

      console.error(`  Tokens saved (gross): ${tokensSaved}`);
      console.error(`  Summary checkpoint tokens: ${summaryTokens}`);
      console.error(`  Net tokens saved: ${netTokensSaved}`);

      return {
        compacted: result.compressed,
        summary_checkpoint_id: result.summary_checkpoint_id,
        archived_ids: result.archived_ids,
        tokens_saved: netTokensSaved
      };
    } finally {
      db.close();
    }
  } else {
    console.error(`[token-budget-aware] No compaction performed: ${result.message}`);
    return {
      compacted: 0,
      summary_checkpoint_id: null,
      tokens_saved: null,
      message: result.message
    };
  }
}

/**
 * Gets system-wide token statistics across all threads.
 *
 * Queries all threads from checkpoint_threads and aggregates token usage.
 * Returns list of threads needing compaction and overall system status.
 *
 * @param {string} cwd - Current working directory
 * @returns {{total_threads: number, total_tokens: number, average_per_thread: number, threads_needing_compaction: Array, overall_status: string}}
 *
 * @example
 * const stats = getSystemTokenStats(process.cwd());
 * console.log(`Total threads: ${stats.total_threads}`);
 * console.log(`Total tokens: ${stats.total_tokens}`);
 * console.log(`Threads needing compaction: ${stats.threads_needing_compaction.length}`);
 * stats.threads_needing_compaction.forEach(t => {
 *   console.log(`  - ${t.thread_id}: ${t.reason} (${t.current_tokens} tokens)`);
 * });
 */
function getSystemTokenStats(cwd) {
  const db = require('./database').initDatabase(cwd);

  try {
    // Get all threads
    const threads = db.prepare('SELECT thread_id FROM checkpoint_threads').all();

    const totalThreads = threads.length;
    let totalTokens = 0;
    const threadsNeedingCompaction = [];

    for (const threadRow of threads) {
      try {
        const budget = getThreadTokenBudget(cwd, threadRow.thread_id);
        totalTokens += budget.total_tokens_used;

        // Check if thread needs compaction
        const shouldCompact = shouldAutoCompact(cwd, threadRow.thread_id);
        if (shouldCompact.shouldCompact) {
          threadsNeedingCompaction.push({
            thread_id: threadRow.thread_id,
            reason: shouldCompact.reason,
            current_tokens: shouldCompact.current_tokens,
            threshold: shouldCompact.threshold
          });
        }
      } catch (err) {
        // Skip threads that error (may be deleted/inconsistent)
        console.error(`[token-budget-aware] Error processing thread ${threadRow.thread_id}: ${err.message}`);
      }
    }

    const averagePerThread = totalThreads > 0 ? Math.round(totalTokens / totalThreads) : 0;

    // Determine overall system status
    let overallStatus = 'ok';
    if (threadsNeedingCompaction.length > 0) {
      overallStatus = 'warning';
    }
    if (totalTokens > totalThreads * AUTO_COMPACT_THRESHOLD) {
      overallStatus = 'critical';
    }

    return {
      total_threads: totalThreads,
      total_tokens: totalTokens,
      average_per_thread: averagePerThread,
      threads_needing_compaction: threadsNeedingCompaction,
      overall_status: overallStatus
    };
  } finally {
    db.close();
  }
}

module.exports = {
  // Constants
  AUTO_COMPACT_THRESHOLD,
  AUTO_COMPACT_PERCENTAGE,
  CRITICAL_THRESHOLD,

  // Functions
  getThreadTokenBudget,
  shouldAutoCompact,
  monitorTokenBudget,
  triggerAutoCompact,
  getSystemTokenStats
};
