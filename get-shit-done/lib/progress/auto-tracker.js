/**
 * Automatic progress tracking integration for GSD
 *
 * Integrates progress tracking with checkpoint system to automatically
 * track task execution, detect stalled tasks, and save progress during
 * execution.
 *
 * @module get-shit-done/lib/progress/auto-tracker
 */

const storage = require('./storage.js');
const service = require('./service.js');
const { randomUUID } = require('crypto');

/**
 * Default configuration for auto-tracking
 */
const DEFAULT_CONFIG = {
  enabled: true,
  stall_threshold_minutes: 60,
  progress_save_interval_minutes: 5,
  auto_track_checkpoints: true
};

/**
 * Current configuration
 */
let config = { ...DEFAULT_CONFIG };

/**
 * Active task tracking sessions
 * @type {Map<string, Object>}
 */
const activeSessions = new Map();

/**
 * Configure auto-tracking behavior
 *
 * @param {Object} options - Configuration options
 * @param {boolean} [options.enabled=true] - Enable/disable auto-tracking
 * @param {number} [options.stall_threshold_minutes=60] - Stall detection threshold
 * @param {number} [options.progress_save_interval_minutes=5] - Progress save interval
 * @param {boolean} [options.auto_track_checkpoints=true] - Auto-track checkpoint events
 */
function configure(options = {}) {
  if (options.enabled !== undefined) {
    config.enabled = options.enabled;
  }
  if (options.stall_threshold_minutes !== undefined) {
    config.stall_threshold_minutes = options.stall_threshold_minutes;
  }
  if (options.progress_save_interval_minutes !== undefined) {
    config.progress_save_interval_minutes = options.progress_save_interval_minutes;
  }
  if (options.auto_track_checkpoints !== undefined) {
    config.auto_track_checkpoints = options.auto_track_checkpoints;
  }
}

/**
 * Get current configuration
 *
 * @returns {Object} Current configuration
 */
function getConfig() {
  return { ...config };
}

/**
 * Start tracking a task automatically
 *
 * Creates a tracking session that will monitor the task execution.
 * Returns a session ID that can be used to update or complete the task.
 *
 * @param {string} phase - Phase identifier
 * @param {string} plan - Plan identifier
 * @param {string} taskName - Task name
 * @param {Object} [metadata={}] - Additional metadata
 * @returns {string} Session ID for this tracking session
 */
function autoTrackTask(phase, plan, taskName, metadata = {}) {
  if (!config.enabled) {
    return null;
  }

  storage.initProgressDatabase(process.cwd());

  // Start the task
  const task = service.trackTaskStart(phase, plan, taskName, {
    agent_id: metadata.agent_id,
    checkpoint_id: metadata.checkpoint_id
  });

  // Create a tracking session
  const sessionId = randomUUID();
  activeSessions.set(sessionId, {
    task_id: task.id,
    phase,
    plan,
    task_name: taskName,
    started_at: new Date(),
    last_activity: new Date(),
    metadata
  });

  console.error(`[auto-tracker] Started tracking: ${taskName} (${task.id})`);

  return sessionId;
}

/**
 * Update task progress with token count and metadata
 *
 * @param {string} sessionId - Session ID from autoTrackTask
 * @param {Object} update - Progress update
 * @param {number} [update.token_count] - Additional tokens used
 * @param {Object} [update.metadata] - Additional metadata
 * @returns {boolean} True if updated successfully
 */
function updateTaskProgress(sessionId, update = {}) {
  if (!config.enabled) {
    return false;
  }

  const session = activeSessions.get(sessionId);
  if (!session) {
    console.error(`[auto-tracker] Session not found: ${sessionId}`);
    return false;
  }

  session.last_activity = new Date();

  // Update task if token count provided
  if (update.token_count) {
    const existing = storage.getTaskProgress(session.phase, session.plan, session.task_name);
    if (existing) {
      storage.saveTaskProgress({
        ...existing,
        token_count: existing.token_count + update.token_count
      });
    }
  }

  // Check for stalled tasks periodically
  const elapsedMinutes = (Date.now() - session.started_at.getTime()) / (1000 * 60);
  if (elapsedMinutes > config.stall_threshold_minutes) {
    console.error(`[auto-tracker] WARNING: Task ${session.task_name} may be stalled (${elapsedMinutes.toFixed(0)}min elapsed)`);
  }

  return true;
}

/**
 * Complete a tracked task
 *
 * @param {string} sessionId - Session ID from autoTrackTask
 * @param {Object} [completion={}] - Completion data
 * @param {number} [completion.token_count] - Total token usage
 * @param {string} [completion.agent_id] - Agent ID
 * @returns {Object} Completed task record
 */
function completeTask(sessionId, completion = {}) {
  if (!config.enabled) {
    return null;
  }

  const session = activeSessions.get(sessionId);
  if (!session) {
    console.error(`[auto-tracker] Session not found: ${sessionId}`);
    return null;
  }

  session.last_activity = new Date();

  // Complete the task
  const task = service.trackTaskComplete(
    session.phase,
    session.plan,
    session.task_name,
    {
      token_count: completion.token_count,
      agent_id: completion.agent_id || session.metadata.agent_id
    }
  );

  // Remove from active sessions
  activeSessions.delete(sessionId);

  console.error(`[auto-tracker] Completed tracking: ${session.task_name} (${task.id})`);

  return task;
}

/**
 * Fail a tracked task
 *
 * @param {string} sessionId - Session ID from autoTrackTask
 * @param {string} errorMessage - Error message
 * @returns {Object} Failed task record
 */
function failTask(sessionId, errorMessage) {
  if (!config.enabled) {
    return null;
  }

  const session = activeSessions.get(sessionId);
  if (!session) {
    console.error(`[auto-tracker] Session not found: ${sessionId}`);
    return null;
  }

  // Fail the task
  const task = service.trackTaskFailure(
    session.phase,
    session.plan,
    session.task_name,
    errorMessage
  );

  // Remove from active sessions
  activeSessions.delete(sessionId);

  console.error(`[auto-tracker] Failed tracking: ${session.task_name} - ${errorMessage}`);

  return task;
}

/**
 * Block a tracked task
 *
 * @param {string} sessionId - Session ID from autoTrackTask
 * @param {string} reason - Block reason
 * @returns {Object} Blocked task record
 */
function blockTask(sessionId, reason) {
  if (!config.enabled) {
    return null;
  }

  const session = activeSessions.get(sessionId);
  if (!session) {
    console.error(`[auto-tracker] Session not found: ${sessionId}`);
    return null;
  }

  // Block the task
  const task = service.trackTaskBlocked(
    session.phase,
    session.plan,
    session.task_name,
    reason
  );

  // Keep session active as blocked tasks may be unblocked
  session.blocked = true;
  session.blocked_at = new Date();
  session.block_reason = reason;

  console.error(`[auto-tracker] Blocked tracking: ${session.task_name} - ${reason}`);

  return task;
}

/**
 * Measure task execution time
 *
 * @param {string} sessionId - Session ID from autoTrackTask
 * @returns {Object} Timing information
 */
function measureTaskDuration(sessionId) {
  const session = activeSessions.get(sessionId);
  if (!session) {
    return null;
  }

  const now = Date.now();
  const elapsed = now - session.started_at.getTime();

  return {
    session_id: sessionId,
    task_name: session.task_name,
    started_at: session.started_at.toISOString(),
    elapsed_ms: elapsed,
    elapsed_minutes: elapsed / (1000 * 60),
    elapsed_formatted: formatDuration(elapsed)
  };
}

/**
 * Detect stalled tasks across all active sessions
 *
 * @returns {Array<Object>} Array of stalled tasks
 */
function detectStalledTasks() {
  if (!config.enabled) {
    return [];
  }

  const thresholdMs = config.stall_threshold_minutes * 60 * 1000;
  const now = Date.now();
  const stalled = [];

  for (const [sessionId, session] of activeSessions.entries()) {
    const elapsed = now - session.started_at.getTime();
    if (elapsed > thresholdMs && !session.blocked) {
      stalled.push({
        session_id: sessionId,
        task_name: session.task_name,
        phase: session.phase,
        plan: session.plan,
        elapsed_minutes: elapsed / (1000 * 60),
        started_at: session.started_at.toISOString()
      });
    }
  }

  return stalled;
}

/**
 * Auto-save progress for a session
 *
 * @param {string} sessionId - Session ID from autoTrackTask
 * @param {Object} data - Progress data to save
 * @returns {boolean} True if saved successfully
 */
function autoSaveProgress(sessionId, data = {}) {
  if (!config.enabled) {
    return false;
  }

  const session = activeSessions.get(sessionId);
  if (!session) {
    return false;
  }

  // Save checkpoint log if configured
  if (config.auto_track_checkpoints && data.checkpoint_id) {
    service.recordCheckpoint(
      data.checkpoint_id,
      data.reason || 'checkpoint_task',
      {
        phase: session.phase,
        plan: session.plan,
        token_count: data.token_count || 0,
        agent_type: data.agent_type,
        agent_id: data.agent_id,
        pending_tasks: data.pending_tasks
      }
    );
  }

  return true;
}

/**
 * Hook into checkpoint write to include progress data
 *
 * This should be called after a checkpoint is written to also
 * log it in the progress tracking system.
 *
 * @param {Object} checkpointData - Checkpoint data from checkpoint-writer
 * @returns {Object|null} Created checkpoint log or null if disabled
 */
function hookCheckpointWrite(checkpointData) {
  if (!config.enabled || !config.auto_track_checkpoints) {
    return null;
  }

  storage.initProgressDatabase(process.cwd());

  // Convert pending_tasks array to JSON string for storage
  const pendingTasksJson = checkpointData.pending_tasks
    ? JSON.stringify(checkpointData.pending_tasks)
    : null;

  return service.recordCheckpoint(
    checkpointData.checkpoint_id,
    checkpointData.reason || 'token_limit',
    {
      phase: checkpointData.phase,
      plan: checkpointData.plan,
      token_count: checkpointData.token_count || 0,
      agent_type: checkpointData.agent_type,
      agent_id: checkpointData.agent_id,
      pending_tasks: pendingTasksJson
    }
  );
}

/**
 * Resume task from checkpoint
 *
 * Called when a checkpoint is resumed to restore tracking state.
 *
 * @param {Object} checkpointData - Checkpoint data from checkpoint-loader
 * @returns {string|null} New session ID for resumed task
 */
function resumeFromCheckpoint(checkpointData) {
  if (!config.enabled) {
    return null;
  }

  const phase = checkpointData.phase;
  const plan = checkpointData.plan;
  const checkpointId = checkpointData.checkpoint_id;

  if (!phase || !plan) {
    console.error('[auto-tracker] Cannot resume: missing phase/plan in checkpoint');
    return null;
  }

  // Get current task from checkpoint context
  const context = checkpointData.context_for_resume || {};
  const currentTask = context.current_task;

  if (!currentTask) {
    console.error('[auto-tracker] Cannot resume: no current_task in checkpoint context');
    return null;
  }

  // Mark checkpoint as resumed in logs
  storage.initProgressDatabase(process.cwd());
  storage.markCheckpointResumed(checkpointId);

  // Start new tracking session for resumed task
  const sessionId = autoTrackTask(phase, plan, currentTask.name || currentTask, {
    agent_id: checkpointData.agent_id,
    checkpoint_id: checkpointId,
    resumed_from: checkpointId
  });

  console.error(`[auto-tracker] Resumed from checkpoint: ${checkpointId} -> session ${sessionId}`);

  return sessionId;
}

/**
 * Get all active tracking sessions
 *
 * @returns {Array<Object>} Array of active sessions
 */
function getActiveSessions() {
  return Array.from(activeSessions.entries()).map(([id, session]) => ({
    session_id: id,
    ...session,
    started_at: session.started_at.toISOString(),
    elapsed_minutes: (Date.now() - session.started_at.getTime()) / (1000 * 60)
  }));
}

/**
 * Clean up stale sessions
 *
 * Removes sessions that have been inactive for more than 24 hours.
 *
 * @returns {number} Number of sessions cleaned up
 */
function cleanupStaleSessions() {
  const staleThresholdMs = 24 * 60 * 60 * 1000; // 24 hours
  const now = Date.now();
  let cleaned = 0;

  for (const [sessionId, session] of activeSessions.entries()) {
    const inactive = now - session.last_activity.getTime();
    if (inactive > staleThresholdMs) {
      activeSessions.delete(sessionId);
      cleaned++;
      console.error(`[auto-tracker] Cleaned up stale session: ${sessionId}`);
    }
  }

  return cleaned;
}

/**
 * Format duration in milliseconds to human-readable string
 *
 * @param {number} ms - Duration in milliseconds
 * @returns {string} Formatted duration
 */
function formatDuration(ms) {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);

  if (hours > 0) {
    return `${hours}h ${minutes % 60}m`;
  } else if (minutes > 0) {
    return `${minutes}m ${seconds % 60}s`;
  } else {
    return `${seconds}s`;
  }
}

/**
 * Stop tracking and clean up all sessions
 *
 * @returns {number} Number of sessions closed
 */
function shutdown() {
  const count = activeSessions.size;
  activeSessions.clear();
  console.error(`[auto-tracker] Shutdown: closed ${count} tracking session(s)`);
  return count;
}

module.exports = {
  configure,
  getConfig,
  autoTrackTask,
  updateTaskProgress,
  completeTask,
  failTask,
  blockTask,
  measureTaskDuration,
  detectStalledTasks,
  autoSaveProgress,
  hookCheckpointWrite,
  resumeFromCheckpoint,
  getActiveSessions,
  cleanupStaleSessions,
  shutdown,
  DEFAULT_CONFIG
};
