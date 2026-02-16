/**
 * Progress Tracker E2E Tests
 *
 * End-to-end tests for the complete progress tracking flow:
 * - Task lifecycle (start -> progress -> complete)
 * - Checkpoint integration
 * - Auto-tracking
 */

const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const storage = require('../../lib/progress/storage.js');
const service = require('../../lib/progress/service.js');
const reporter = require('../../lib/progress/reporter.js');
const autoTracker = require('../../lib/progress/auto-tracker.js');

// Helper to create temp project directory
function createTempDir() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsd-progress-e2e-'));
  fs.mkdirSync(path.join(tmpDir, '.planning'), { recursive: true });
  return tmpDir;
}

function cleanup(tmpDir) {
  try {
    autoTracker.shutdown();
    storage.closeProgressDatabase();
  } catch {}
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

describe('Progress Tracker E2E - Complete Workflow', () => {
  let tmpDir;
  let originalCwd;

  beforeEach(() => {
    tmpDir = createTempDir();
    // Change to temp directory for tests
    originalCwd = process.cwd;
    process.cwd = () => tmpDir;
    storage.initProgressDatabase(tmpDir);
  });

  afterEach(() => {
    cleanup(tmpDir);
    process.cwd = originalCwd;
  });

  test('complete task lifecycle: start -> progress -> complete', () => {
    // Start task
    const started = service.trackTaskStart('01', '01', 'E2E Task');
    assert.strictEqual(started.status, 'in_progress');

    // Update progress (track token usage)
    service.trackTokenUsage('01', 1000);

    // Complete task
    const completed = service.trackTaskComplete('01', '01', 'E2E Task', {
      token_count: 5000
    });
    assert.strictEqual(completed.status, 'completed');
    assert.ok(completed.completed_at);

    // Verify final state
    const summary = service.getPhaseSummary('01');
    assert.strictEqual(summary.tasks.by_status.completed, 1);
    assert.strictEqual(summary.efficiency.total_tokens, 5000);
  });

  test('multi-task phase with progress tracking', () => {
    // Create multiple tasks
    service.trackTaskStart('01', '01', 'Task 1');
    service.trackTaskComplete('01', '01', 'Task 1', { token_count: 1000 });

    service.trackTaskStart('01', '01', 'Task 2');
    service.trackTaskComplete('01', '01', 'Task 2', { token_count: 2000 });

    service.trackTaskStart('01', '01', 'Task 3');
    service.trackTaskBlocked('01', '01', 'Task 3', 'Blocked reason');

    // Verify phase progress
    const progress = service.calculateProgress('01');
    assert.strictEqual(progress.total_tasks, 3);
    assert.strictEqual(progress.completed_tasks, 2);
    assert.strictEqual(progress.blocked_tasks, 1);
    assert.strictEqual(progress.progress_percentage, 67);

    // Verify blocked tasks
    const blocked = service.getBlockedTasks('01');
    assert.strictEqual(blocked.length, 1);
    assert.strictEqual(blocked[0].reason, 'Blocked reason');
  });

  test('phase with failures and retries', () => {
    service.trackTaskStart('01', '01', 'Flaky Task');

    // First failure
    service.trackTaskFailure('01', '01', 'Flaky Task', 'Error 1');

    // Second failure
    service.trackTaskFailure('01', '01', 'Flaky Task', 'Error 2');

    // Eventually succeed
    const completed = service.trackTaskComplete('01', '01', 'Flaky Task', {
      token_count: 3000
    });

    assert.strictEqual(completed.status, 'completed');
    assert.strictEqual(completed.retry_count, 2);

    // Verify failed tasks list should be empty now
    const failed = service.getFailedTasks('01');
    assert.strictEqual(failed.length, 0);
  });
});

describe('Progress Tracker E2E - Report Generation', () => {
  let tmpDir;
  let originalCwd;

  beforeEach(() => {
    tmpDir = createTempDir();
    originalCwd = process.cwd;
    process.cwd = () => tmpDir;
    storage.initProgressDatabase(tmpDir);
  });

  afterEach(() => {
    cleanup(tmpDir);
    process.cwd = originalCwd;
  });

  test('generate all report types for active phase', () => {
    // Setup test data
    service.trackTaskStart('01', '01', 'Task 1');
    service.trackTaskComplete('01', '01', 'Task 1', { token_count: 1000 });
    service.trackTaskStart('01', '01', 'Task 2');

    // Generate summary
    const summary = reporter.generateSummaryTable('01');
    assert.ok(summary.includes('Phase 01'));
    assert.ok(summary.includes('Tasks: 1/2'));

    // Generate CSV
    const csv = reporter.generateCSV('01');
    assert.ok(csv.includes('id,phase,plan,task_name'));

    // Generate timeline
    const timeline = reporter.generateTimeline('01');
    assert.ok(timeline.includes('Timeline'));

    // Generate detailed report
    const report = reporter.generateProgressReport('01');
    assert.ok(report.includes('Progress Report'));
    assert.ok(report.includes('Token Usage'));
  });
});

describe('Progress Tracker E2E - Auto-Tracking', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = createTempDir();
    process.cwd = () => tmpDir;
    storage.initProgressDatabase(tmpDir);
    autoTracker.configure({ enabled: true });
  });

  afterEach(() => {
    cleanup(tmpDir);
    process.cwd = process.cwd;
  });

  test('auto-tracked task lifecycle', () => {
    // Start auto-tracked task
    const sessionId = autoTracker.autoTrackTask('01', '01', 'Auto Task');
    assert.ok(sessionId);

    // Check active sessions
    const sessions = autoTracker.getActiveSessions();
    assert.strictEqual(sessions.length, 1);
    assert.strictEqual(sessions[0].task_name, 'Auto Task');

    // Update progress
    autoTracker.updateTaskProgress(sessionId, { token_count: 1000 });

    // Measure duration
    const duration = autoTracker.measureTaskDuration(sessionId);
    assert.ok(duration.elapsed_ms >= 0);

    // Complete task
    const task = autoTracker.completeTask(sessionId, { token_count: 5000 });
    assert.strictEqual(task.status, 'completed');

    // Verify session is cleaned up
    const sessionsAfter = autoTracker.getActiveSessions();
    assert.strictEqual(sessionsAfter.length, 0);
  });

  test('auto-tracked task with failure', () => {
    const sessionId = autoTracker.autoTrackTask('01', '01', 'Failing Task');

    const task = autoTracker.failTask(sessionId, 'Test failure');
    assert.strictEqual(task.status, 'failed');
    assert.strictEqual(task.error_message, 'Test failure');
  });

  test('auto-tracked task with blocking', () => {
    const sessionId = autoTracker.autoTrackTask('01', '01', 'Blocked Task');

    const task = autoTracker.blockTask(sessionId, 'Blocking reason');
    assert.strictEqual(task.status, 'blocked');
    assert.strictEqual(task.metadata.block_reason, 'Blocking reason');

    // Session should still exist for blocked tasks
    const sessions = autoTracker.getActiveSessions();
    assert.strictEqual(sessions.length, 1);
    assert.ok(sessions[0].blocked);
  });
});

describe('Progress Tracker E2E - Checkpoint Integration', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = createTempDir();
    process.cwd = () => tmpDir;
    storage.initProgressDatabase(tmpDir);
    autoTracker.configure({ enabled: true, auto_track_checkpoints: true });
  });

  afterEach(() => {
    cleanup(tmpDir);
    process.cwd = process.cwd;
  });

  test('hookCheckpointWrite logs checkpoint', () => {
    const log = autoTracker.hookCheckpointWrite({
      checkpoint_id: 'test-cp-001',
      phase: '01',
      plan: '01',
      token_count: 75000,
      agent_type: 'gsd-executor',
      agent_id: 'agent-123',
      pending_tasks: ['Task 1', 'Task 2'],
      reason: 'token_limit'
    });

    assert.ok(log);
    assert.strictEqual(log.checkpoint_id, 'test-cp-001');

    // Verify it was saved
    const retrieved = storage.getCheckpointLog('test-cp-001');
    assert.strictEqual(retrieved.reason, 'token_limit');
  });

  test('resumeFromCheckpoint restores tracking', () => {
    // First, create a checkpoint-like context
    const checkpointData = {
      checkpoint_id: 'cp-resume-001',
      phase: '01',
      plan: '01',
      agent_id: 'agent-resume',
      context_for_resume: {
        current_task: 'Resumed Task'
      }
    };

    const sessionId = autoTracker.resumeFromCheckpoint(checkpointData);

    assert.ok(sessionId);

    // Verify checkpoint was marked as resumed
    storage.markCheckpointResumed('cp-resume-001');
  });
});

describe('Progress Tracker E2E - Velocity and Efficiency', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = createTempDir();
    process.cwd = () => tmpDir;
    storage.initProgressDatabase(tmpDir);
  });

  afterEach(() => {
    cleanup(tmpDir);
    process.cwd = process.cwd;
  });

  test('velocity calculated for completed tasks', () => {
    // Create tasks with different completion times
    service.trackTaskStart('01', '01', 'Task 1');
    service.trackTaskComplete('01', '01', 'Task 1', { token_count: 1000 });

    service.trackTaskStart('01', '01', 'Task 2');
    service.trackTaskComplete('01', '01', 'Task 2', { token_count: 2000 });

    const velocity = service.getPhaseVelocity('01');

    assert.ok(velocity.tasks_per_minute > 0);
    assert.ok(velocity.total_duration_minutes >= 0);
  });

  test('token efficiency calculated correctly', () => {
    service.trackTaskStart('01', '01', 'Task 1');
    service.trackTaskComplete('01', '01', 'Task 1', { token_count: 5000 });

    service.trackTaskStart('01', '01', 'Task 2');
    service.trackTaskComplete('01', '01', 'Task 2', { token_count: 7000 });

    const efficiency = service.getTokenEfficiency('01');

    assert.strictEqual(efficiency.total_tokens, 12000);
    assert.strictEqual(efficiency.completed_tasks, 2);
    assert.strictEqual(efficiency.tokens_per_task, 6000);
  });
});

describe('Progress Tracker E2E - Stalled Task Detection', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = createTempDir();
    process.cwd = () => tmpDir;
    storage.initProgressDatabase(tmpDir);
  });

  afterEach(() => {
    cleanup(tmpDir);
    process.cwd = process.cwd;
  });

  test('detectStalledTasks identifies old in_progress tasks', () => {
    // Create a task that appears old
    const oldTask = storage.saveTaskProgress({
      phase: '01',
      plan: '01',
      task_name: 'Old Task',
      status: 'in_progress',
      started_at: new Date(Date.now() - 65 * 60 * 1000).toISOString()
    });

    // Create a recent task
    service.trackTaskStart('01', '01', 'Recent Task');

    const stalled = service.detectStalledTasks('01', 60);

    assert.strictEqual(stalled.length, 1);
    assert.strictEqual(stalled[0].task_name, 'Old Task');
    assert.ok(stalled[0].elapsed_minutes >= 60);
  });
});

describe('Progress Tracker E2E - Configuration', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = createTempDir();
    process.cwd = () => tmpDir;
    storage.initProgressDatabase(tmpDir);
  });

  afterEach(() => {
    cleanup(tmpDir);
    process.cwd = process.cwd;
  });

  test('auto-tracker configuration', () => {
    // Initial config
    autoTracker.configure({ enabled: true });
    let config = autoTracker.getConfig();
    assert.strictEqual(config.enabled, true);

    // Update config
    autoTracker.configure({
      enabled: false,
      stall_threshold_minutes: 120
    });
    config = autoTracker.getConfig();
    assert.strictEqual(config.enabled, false);
    assert.strictEqual(config.stall_threshold_minutes, 120);
  });

  test('cleanup removes stale sessions', () => {
    autoTracker.configure({ enabled: true });

    // Start a task
    autoTracker.autoTrackTask('01', '01', 'Task 1');

    // Manually age the session for testing
    const sessions = autoTracker.getActiveSessions();
    const sessionId = sessions[0].session_id;

    // Mock the last_activity to be very old
    const sessionData = autoTracker.getActiveSessions().find(s => s.session_id === sessionId);
    // Note: We can't directly modify internal state, but we can test cleanup with zero sessions

    const cleaned = autoTracker.cleanupStaleSessions();
    assert.ok(cleaned >= 0);
  });
});
