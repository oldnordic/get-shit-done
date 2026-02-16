/**
 * Progress tracking service for GSD
 *
 * High-level service for tracking task progress, calculating metrics,
 * and managing phase-level progress summaries.
 *
 * @module get-shit-done/lib/progress/service
 */

const storage = require('./storage.js');
const { randomUUID } = require('crypto');

/**
 * Track task start
 *
 * Records when a task begins execution.
 *
 * @param {string} phase - Phase identifier
 * @param {string} plan - Plan identifier
 * @param {string} taskName - Task name
 * @param {Object} [metadata={}] - Additional metadata
 * @param {string} [metadata.agent_id] - Agent ID executing the task
 * @param {string} [metadata.checkpoint_id] - Checkpoint ID if resuming
 * @returns {Object} Created task progress record
 */
function trackTaskStart(phase, plan, taskName, metadata = {}) {
  const now = new Date().toISOString();

  const taskData = {
    id: metadata.task_id || randomUUID(),
    phase,
    plan,
    task_name: taskName,
    status: 'in_progress',
    started_at: now,
    token_count: 0,
    agent_id: metadata.agent_id || null,
    checkpoint_id: metadata.checkpoint_id || null,
    retry_count: metadata.retry_count || 0,
    metadata: metadata.metadata || {}
  };

  const task = storage.saveTaskProgress(taskData);

  // Update phase progress
  updatePhaseProgressFromTasks(phase);

  return task;
}

/**
 * Track task completion
 *
 * Records when a task completes successfully.
 *
 * @param {string} phase - Phase identifier
 * @param {string} plan - Plan identifier
 * @param {string} taskName - Task name
 * @param {Object} [metadata={}] - Additional metadata
 * @param {number} [metadata.token_count] - Token usage for the task
 * @param {string} [metadata.agent_id] - Agent ID that completed the task
 * @returns {Object} Updated task progress record
 */
function trackTaskComplete(phase, plan, taskName, metadata = {}) {
  const now = new Date().toISOString();
  const existing = storage.getTaskProgress(phase, plan, taskName);

  if (!existing) {
    // Create new record with completion
    const taskData = {
      phase,
      plan,
      task_name: taskName,
      status: 'completed',
      started_at: metadata.started_at || now,
      completed_at: now,
      token_count: metadata.token_count || 0,
      agent_id: metadata.agent_id || null,
      metadata: metadata.metadata || {}
    };
    return storage.saveTaskProgress(taskData);
  }

  // Update existing record
  const updateData = {
    id: existing.id,
    phase,
    plan,
    task_name: taskName,
    status: 'completed',
    started_at: existing.started_at,
    completed_at: now,
    token_count: metadata.token_count || existing.token_count,
    agent_id: metadata.agent_id || existing.agent_id,
    checkpoint_id: existing.checkpoint_id,
    error_message: null,
    retry_count: existing.retry_count,
    metadata: { ...existing.metadata, ...(metadata.metadata || {}) }
  };

  const task = storage.saveTaskProgress(updateData);

  // Update phase progress
  updatePhaseProgressFromTasks(phase);

  return task;
}

/**
 * Track task failure
 *
 * Records when a task fails.
 *
 * @param {string} phase - Phase identifier
 * @param {string} plan - Plan identifier
 * @param {string} taskName - Task name
 * @param {string} errorMessage - Error message
 * @param {Object} [metadata={}] - Additional metadata
 * @returns {Object} Updated task progress record
 */
function trackTaskFailure(phase, plan, taskName, errorMessage, metadata = {}) {
  const existing = storage.getTaskProgress(phase, plan, taskName);
  const now = new Date().toISOString();

  const updateData = {
    phase,
    plan,
    task_name: taskName,
    status: 'failed',
    started_at: existing?.started_at || now,
    completed_at: null,
    token_count: metadata.token_count || existing?.token_count || 0,
    agent_id: metadata.agent_id || existing?.agent_id || null,
    checkpoint_id: existing?.checkpoint_id || null,
    error_message: errorMessage,
    retry_count: (existing?.retry_count || 0) + 1,
    metadata: { ...existing?.metadata, ...(metadata.metadata || {}) }
  };

  if (existing) {
    updateData.id = existing.id;
  }

  return storage.saveTaskProgress(updateData);
}

/**
 * Track task as blocked
 *
 * Records when a task is blocked waiting for something.
 *
 * @param {string} phase - Phase identifier
 * @param {string} plan - Plan identifier
 * @param {string} taskName - Task name
 * @param {string} blockReason - Reason for blocking
 * @returns {Object} Updated task progress record
 */
function trackTaskBlocked(phase, plan, taskName, blockReason) {
  const existing = storage.getTaskProgress(phase, plan, taskName);

  const updateData = {
    phase,
    plan,
    task_name: taskName,
    status: 'blocked',
    metadata: {
      ...(existing?.metadata || {}),
      block_reason: blockReason,
      blocked_at: new Date().toISOString()
    }
  };

  if (existing) {
    updateData.id = existing.id;
    updateData.started_at = existing.started_at;
    updateData.token_count = existing.token_count;
    updateData.agent_id = existing.agent_id;
  }

  return storage.saveTaskProgress(updateData);
}

/**
 * Track token usage for a phase
 *
 * Aggregates token usage across all tasks in a phase.
 *
 * @param {string} phase - Phase identifier
 * @param {number} tokenCount - Additional tokens used
 * @returns {number} Total token usage for the phase
 */
function trackTokenUsage(phase, tokenCount) {
  const stats = storage.getTaskStatistics(phase);
  const totalTokens = stats.total_tokens + tokenCount;

  // Update phase progress with new token total
  const phaseProgress = storage.getPhaseProgress(phase);
  if (phaseProgress) {
    storage.savePhaseProgress({
      ...phaseProgress,
      total_token_usage: totalTokens
    });
  }

  return totalTokens;
}

/**
 * Calculate progress percentage for a phase
 *
 * @param {string} phase - Phase identifier
 * @returns {Object} Progress summary with percentage
 */
function calculateProgress(phase) {
  const stats = storage.getTaskStatistics(phase);
  const phaseProgress = storage.getPhaseProgress(phase);

  const totalTasks = stats.total_tasks;
  const completedTasks = stats.completed_tasks;

  // Calculate percentage based on completed tasks
  const progressPercentage = totalTasks > 0
    ? Math.round((completedTasks / totalTasks) * 100)
    : 0;

  return {
    phase,
    total_tasks: totalTasks,
    completed_tasks: completedTasks,
    pending_tasks: stats.pending_tasks,
    in_progress_tasks: stats.in_progress_tasks,
    blocked_tasks: stats.blocked_tasks,
    failed_tasks: stats.failed_tasks,
    progress_percentage: progressPercentage,
    total_tokens: stats.total_tokens,
    estimated_remaining_tokens: estimateRemainingTokens(phase, stats)
  };
}

/**
 * Get blocked tasks for a phase
 *
 * @param {string} phase - Phase identifier
 * @returns {Array<Object>} Array of blocked tasks with reasons
 */
function getBlockedTasks(phase) {
  const blocked = storage.queryTaskProgress({
    phase,
    status: 'blocked',
    sort_by: 'updated_at',
    sort_order: 'DESC'
  });

  return blocked.map(task => ({
    task_name: task.task_name,
    plan: task.plan,
    blocked_at: task.metadata.blocked_at || task.updated_at,
    reason: task.metadata.block_reason || 'Unknown reason',
    duration_ms: task.metadata.blocked_at
      ? Date.now() - new Date(task.metadata.blocked_at).getTime()
      : null
  }));
}

/**
 * Get failed tasks for a phase
 *
 * @param {string} phase - Phase identifier
 * @returns {Array<Object>} Array of failed tasks with error info
 */
function getFailedTasks(phase) {
  const failed = storage.queryTaskProgress({
    phase,
    status: 'failed',
    sort_by: 'updated_at',
    sort_order: 'DESC'
  });

  return failed.map(task => ({
    task_name: task.task_name,
    plan: task.plan,
    error_message: task.error_message,
    retry_count: task.retry_count,
    failed_at: task.updated_at
  }));
}

/**
 * Calculate phase velocity (tasks per minute)
 *
 * @param {string} phase - Phase identifier
 * @returns {Object} Velocity metrics
 */
function getPhaseVelocity(phase) {
  const stats = storage.getTaskStatistics(phase);

  if (!stats.earliest_start || stats.completed_tasks === 0) {
    return {
      phase,
      tasks_per_minute: 0,
      average_task_duration_minutes: 0,
      total_duration_minutes: 0
    };
  }

  const startTime = new Date(stats.earliest_start).getTime();
  const endTime = stats.latest_completion
    ? new Date(stats.latest_completion).getTime()
    : Date.now();

  const totalDurationMinutes = (endTime - startTime) / (1000 * 60);
  const tasksPerMinute = totalDurationMinutes > 0
    ? stats.completed_tasks / totalDurationMinutes
    : 0;
  const avgTaskDuration = totalDurationMinutes > 0 && stats.completed_tasks > 0
    ? totalDurationMinutes / stats.completed_tasks
    : 0;

  return {
    phase,
    tasks_per_minute: parseFloat(tasksPerMinute.toFixed(4)),
    average_task_duration_minutes: parseFloat(avgTaskDuration.toFixed(2)),
    total_duration_minutes: parseFloat(totalDurationMinutes.toFixed(2))
  };
}

/**
 * Get token efficiency metrics
 *
 * @param {string} phase - Phase identifier
 * @returns {Object} Token efficiency metrics
 */
function getTokenEfficiency(phase) {
  const stats = storage.getTaskStatistics(phase);

  const tokensPerTask = stats.completed_tasks > 0
    ? stats.total_tokens / stats.completed_tasks
    : 0;

  return {
    phase,
    total_tokens: stats.total_tokens,
    completed_tasks: stats.completed_tasks,
    tokens_per_task: parseFloat(tokensPerTask.toFixed(0)),
    average_tokens_per_task: stats.average_tokens_per_task
  };
}

/**
 * Estimate remaining tokens for phase completion
 *
 * @param {string} phase - Phase identifier
 * @param {Object} stats - Task statistics (optional, will fetch if not provided)
 * @returns {number} Estimated remaining tokens
 */
function estimateRemainingTokens(phase, stats = null) {
  if (!stats) {
    stats = storage.getTaskStatistics(phase);
  }

  const remainingTasks = stats.total_tasks - stats.completed_tasks;
  // Use 1000 as default if average is null or 0
  const avgTokensPerTask = (stats.average_tokens_per_task && stats.average_tokens_per_task > 0)
    ? stats.average_tokens_per_task
    : 1000;

  // Round to integer for cleaner display
  return Math.round(remainingTasks * avgTokensPerTask);
}

/**
 * Update phase progress from task data
 *
 * Recalculates phase progress based on current task states.
 *
 * @param {string} phase - Phase identifier
 * @returns {Object} Updated phase progress
 */
function updatePhaseProgressFromTasks(phase) {
  const stats = storage.getTaskStatistics(phase);
  const existing = storage.getPhaseProgress(phase);
  const now = new Date().toISOString();

  const totalTasks = stats.total_tasks;
  const completedTasks = stats.completed_tasks;
  const progressPercentage = totalTasks > 0
    ? (completedTasks / totalTasks) * 100
    : 0;

  const phaseData = {
    phase,
    phase_name: existing?.phase_name || null,
    total_plans: existing?.total_plans || 0,
    completed_plans: existing?.completed_plans || 0,
    total_tasks: totalTasks,
    completed_tasks: completedTasks,
    blocked_tasks: stats.blocked_tasks,
    progress_percentage: parseFloat(progressPercentage.toFixed(2)),
    started_at: existing?.started_at || stats.earliest_start || now,
    completed_at: (completedTasks > 0 && completedTasks === totalTasks) ? now : (existing?.completed_at || null),
    total_token_usage: stats.total_tokens,
    estimated_remaining_tokens: estimateRemainingTokens(phase, stats)
  };

  return storage.savePhaseProgress(phaseData);
}

/**
 * Set phase plan counts
 *
 * Updates the total and completed plan counts for a phase.
 *
 * @param {string} phase - Phase identifier
 * @param {number} totalPlans - Total number of plans
 * @param {number} completedPlans - Number of completed plans
 * @returns {Object} Updated phase progress
 */
function setPhasePlanCounts(phase, totalPlans, completedPlans) {
  const existing = storage.getPhaseProgress(phase) || {};

  return storage.savePhaseProgress({
    phase,
    phase_name: existing.phase_name || null,
    total_plans: totalPlans,
    completed_plans: completedPlans,
    total_tasks: existing.total_tasks || 0,
    completed_tasks: existing.completed_tasks || 0,
    blocked_tasks: existing.blocked_tasks || 0,
    progress_percentage: existing.progress_percentage || 0,
    started_at: existing.started_at || null,
    completed_at: existing.completed_at || null,
    total_token_usage: existing.total_token_usage || 0,
    estimated_remaining_tokens: existing.estimated_remaining_tokens || null
  });
}

/**
 * Get complete phase summary
 *
 * Returns a comprehensive summary of phase progress including
 * task stats, velocity, and efficiency metrics.
 *
 * @param {string} phase - Phase identifier
 * @returns {Object} Complete phase summary
 */
function getPhaseSummary(phase) {
  const stats = storage.getTaskStatistics(phase);
  const phaseProgress = storage.getPhaseProgress(phase);
  const velocity = getPhaseVelocity(phase);
  const efficiency = getTokenEfficiency(phase);
  const blockedTasks = getBlockedTasks(phase);
  const failedTasks = getFailedTasks(phase);

  return {
    phase,
    phase_name: phaseProgress?.phase_name || null,
    progress: calculateProgress(phase),
    tasks: {
      by_status: {
        total: stats.total_tasks,
        completed: stats.completed_tasks,
        pending: stats.pending_tasks,
        in_progress: stats.in_progress_tasks,
        blocked: stats.blocked_tasks,
        failed: stats.failed_tasks,
        skipped: stats.skipped_tasks
      },
      blocked: blockedTasks,
      failed: failedTasks
    },
    velocity,
    efficiency,
    plans: {
      total: phaseProgress?.total_plans || 0,
      completed: phaseProgress?.completed_plans || 0
    },
    timing: {
      started_at: phaseProgress?.started_at || stats.earliest_start,
      completed_at: phaseProgress?.completed_at,
      duration_minutes: velocity.total_duration_minutes
    }
  };
}

/**
 * Detect stalled tasks
 *
 * Finds tasks that have been in_progress too long.
 *
 * @param {string} phase - Phase identifier
 * @param {number} [stallThresholdMinutes=60] - Minutes before considering a task stalled
 * @returns {Array<Object>} Array of stalled tasks
 */
function detectStalledTasks(phase, stallThresholdMinutes = 60) {
  const inProgress = storage.queryTaskProgress({
    phase,
    status: 'in_progress'
  });

  const thresholdMs = stallThresholdMinutes * 60 * 1000;
  const now = Date.now();

  return inProgress
    .filter(task => {
      if (!task.started_at) return false;
      const elapsed = now - new Date(task.started_at).getTime();
      return elapsed > thresholdMs;
    })
    .map(task => ({
      task_name: task.task_name,
      plan: task.plan,
      started_at: task.started_at,
      elapsed_minutes: Math.floor((now - new Date(task.started_at).getTime()) / (1000 * 60)),
      agent_id: task.agent_id
    }));
}

/**
 * Record checkpoint event
 *
 * @param {string} checkpointId - Checkpoint ID
 * @param {string} reason - Reason for checkpoint
 * @param {Object} metadata - Additional checkpoint metadata
 * @returns {Object} Created checkpoint log
 */
function recordCheckpoint(checkpointId, reason, metadata = {}) {
  return storage.logCheckpoint({
    checkpoint_id: checkpointId,
    timestamp: new Date().toISOString(),
    phase: metadata.phase || null,
    plan: metadata.plan || null,
    token_count: metadata.token_count || 0,
    reason,
    agent_type: metadata.agent_type || null,
    agent_id: metadata.agent_id || null,
    pending_tasks: metadata.pending_tasks || null
  });
}

/**
 * Get checkpoint history for a phase
 *
 * @param {string} phase - Phase identifier
 * @param {number} [limit=50] - Maximum number of checkpoints to return
 * @returns {Array<Object>} Checkpoint history
 */
function getCheckpointHistory(phase, limit = 50) {
  return storage.queryCheckpointLogs({ phase, limit });
}

/**
 * Save metric for analytics
 *
 * @param {string} phase - Phase identifier
 * @param {string} metricType - Type of metric
 * @param {number} metricValue - Metric value
 * @param {string|null} [metricUnit=null] - Unit of measurement
 * @param {Object} [metadata={}] - Additional metadata
 * @returns {Object} Created metric
 */
function saveMetric(phase, metricType, metricValue, metricUnit = null, metadata = {}) {
  return storage.saveMetric({
    phase,
    metric_type: metricType,
    metric_value: metricValue,
    metric_unit: metricUnit,
    recorded_at: new Date().toISOString(),
    metadata
  });
}

module.exports = {
  trackTaskStart,
  trackTaskComplete,
  trackTaskFailure,
  trackTaskBlocked,
  trackTokenUsage,
  calculateProgress,
  getBlockedTasks,
  getFailedTasks,
  getPhaseVelocity,
  getTokenEfficiency,
  estimateRemainingTokens,
  updatePhaseProgressFromTasks,
  setPhasePlanCounts,
  getPhaseSummary,
  detectStalledTasks,
  recordCheckpoint,
  getCheckpointHistory,
  saveMetric
};
