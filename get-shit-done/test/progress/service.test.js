/**
 * Progress Service Tests
 *
 * Tests for progress tracking service module including:
 * - ProgressService methods
 * - ProgressReporter generation
 * - Error handling
 */

const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const storage = require('../../lib/progress/storage.js');
const service = require('../../lib/progress/service.js');
const reporter = require('../../lib/progress/reporter.js');

// Helper to create temp project directory
function createTempDir() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsd-progress-test-'));
  fs.mkdirSync(path.join(tmpDir, '.planning'), { recursive: true });
  return tmpDir;
}

function cleanup(tmpDir) {
  try {
    storage.closeProgressDatabase();
  } catch {}
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

describe('Progress Service - Task Tracking', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = createTempDir();
    storage.initProgressDatabase(tmpDir);
  });

  afterEach(() => {
    cleanup(tmpDir);
  });

  test('trackTaskStart creates task with in_progress status', () => {
    const task = service.trackTaskStart('01', '01', 'Test Task');

    assert.ok(task.id);
    assert.strictEqual(task.status, 'in_progress');
    assert.ok(task.started_at);
  });

  test('trackTaskStart includes metadata', () => {
    const task = service.trackTaskStart('01', '01', 'Test Task', {
      agent_id: 'agent-123',
      checkpoint_id: 'cp-456'
    });

    assert.strictEqual(task.agent_id, 'agent-123');
    assert.strictEqual(task.checkpoint_id, 'cp-456');
  });

  test('trackTaskComplete marks task as completed', () => {
    service.trackTaskStart('01', '01', 'Test Task');
    const task = service.trackTaskComplete('01', '01', 'Test Task', {
      token_count: 5000
    });

    assert.strictEqual(task.status, 'completed');
    assert.ok(task.completed_at);
    assert.strictEqual(task.token_count, 5000);
  });

  test('trackTaskComplete updates existing task', () => {
    const started = service.trackTaskStart('01', '01', 'Test Task');
    const completed = service.trackTaskComplete('01', '01', 'Test Task');

    assert.strictEqual(started.id, completed.id);
  });

  test('trackTaskFailure marks task as failed', () => {
    service.trackTaskStart('01', '01', 'Test Task');
    const task = service.trackTaskFailure('01', '01', 'Test Task', 'Test error');

    assert.strictEqual(task.status, 'failed');
    assert.strictEqual(task.error_message, 'Test error');
    assert.strictEqual(task.retry_count, 1);
  });

  test('trackTaskFailure increments retry count', () => {
    service.trackTaskStart('01', '01', 'Test Task');
    service.trackTaskFailure('01', '01', 'Test Task', 'Error 1');
    const task2 = service.trackTaskFailure('01', '01', 'Test Task', 'Error 2');

    assert.strictEqual(task2.retry_count, 2);
  });

  test('trackTaskBlocked marks task as blocked', () => {
    service.trackTaskStart('01', '01', 'Test Task');
    const task = service.trackTaskBlocked('01', '01', 'Test Task', 'Waiting for input');

    assert.strictEqual(task.status, 'blocked');
    assert.strictEqual(task.metadata.block_reason, 'Waiting for input');
  });

  test('trackTokenUsage updates phase token total', () => {
    service.trackTaskStart('01', '01', 'Task 1');
    service.trackTaskComplete('01', '01', 'Task 1', { token_count: 1000 });

    const total = service.trackTokenUsage('01', 2000);
    assert.strictEqual(total, 3000);
  });
});

describe('Progress Service - Progress Calculation', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = createTempDir();
    storage.initProgressDatabase(tmpDir);
  });

  afterEach(() => {
    cleanup(tmpDir);
  });

  test('calculateProgress returns correct percentage', () => {
    service.trackTaskStart('01', '01', 'Task 1');
    service.trackTaskComplete('01', '01', 'Task 1');
    service.trackTaskStart('01', '01', 'Task 2');
    service.trackTaskStart('01', '01', 'Task 3');

    const progress = service.calculateProgress('01');

    assert.strictEqual(progress.total_tasks, 3);
    assert.strictEqual(progress.completed_tasks, 1);
    assert.strictEqual(progress.progress_percentage, 33);
  });

  test('calculateProgress with zero tasks returns 0%', () => {
    const progress = service.calculateProgress('99');
    assert.strictEqual(progress.total_tasks, 0);
    assert.strictEqual(progress.progress_percentage, 0);
  });

  test('getBlockedTasks returns blocked tasks with reasons', () => {
    service.trackTaskStart('01', '01', 'Task 1');
    service.trackTaskBlocked('01', '01', 'Task 1', 'Reason 1');
    service.trackTaskStart('01', '01', 'Task 2');
    service.trackTaskBlocked('01', '01', 'Task 2', 'Reason 2');

    const blocked = service.getBlockedTasks('01');

    assert.strictEqual(blocked.length, 2);
    assert.ok(blocked[0].reason);
    assert.ok(blocked[0].duration_ms !== undefined);
  });

  test('getFailedTasks returns failed tasks with errors', () => {
    service.trackTaskStart('01', '01', 'Task 1');
    service.trackTaskFailure('01', '01', 'Task 1', 'Error message');

    const failed = service.getFailedTasks('01');

    assert.strictEqual(failed.length, 1);
    assert.strictEqual(failed[0].error_message, 'Error message');
  });

  test('getPhaseVelocity calculates velocity correctly', () => {
    service.trackTaskStart('01', '01', 'Task 1');
    service.trackTaskComplete('01', '01', 'Task 1');

    const velocity = service.getPhaseVelocity('01');

    assert.ok(velocity.tasks_per_minute >= 0);
    assert.strictEqual(velocity.phase, '01');
  });

  test('getTokenEfficiency calculates tokens per task', () => {
    service.trackTaskStart('01', '01', 'Task 1');
    service.trackTaskComplete('01', '01', 'Task 1', { token_count: 5000 });

    const efficiency = service.getTokenEfficiency('01');

    assert.strictEqual(efficiency.total_tokens, 5000);
    assert.strictEqual(efficiency.tokens_per_task, 5000);
  });

  test('getPhaseSummary returns complete summary', () => {
    service.trackTaskStart('01', '01', 'Task 1');
    service.trackTaskComplete('01', '01', 'Task 1');
    service.trackTaskStart('01', '01', 'Task 2');

    const summary = service.getPhaseSummary('01');

    assert.strictEqual(summary.phase, '01');
    assert.ok(summary.progress);
    assert.ok(summary.tasks);
    assert.ok(summary.velocity);
    assert.ok(summary.efficiency);
    assert.ok(summary.timing);
  });
});

describe('Progress Service - Phase Management', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = createTempDir();
    storage.initProgressDatabase(tmpDir);
  });

  afterEach(() => {
    cleanup(tmpDir);
  });

  test('setPhasePlanCounts updates plan counts', () => {
    service.setPhasePlanCounts('01', 10, 3);

    const phase = storage.getPhaseProgress('01');
    assert.strictEqual(phase.total_plans, 10);
    assert.strictEqual(phase.completed_plans, 3);
  });

  test('updatePhaseProgressFromTasks recalculates from tasks', () => {
    service.trackTaskStart('01', '01', 'Task 1');
    service.trackTaskComplete('01', '01', 'Task 1');
    service.trackTaskStart('01', '01', 'Task 2');

    const updated = service.updatePhaseProgressFromTasks('01');

    assert.strictEqual(updated.total_tasks, 2);
    assert.strictEqual(updated.completed_tasks, 1);
    assert.strictEqual(updated.progress_percentage, 50);
  });
});

describe('Progress Service - Stalled Task Detection', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = createTempDir();
    storage.initProgressDatabase(tmpDir);
  });

  afterEach(() => {
    cleanup(tmpDir);
  });

  test('detectStalledTasks finds tasks older than threshold', () => {
    // Create a task with old start time
    const task = storage.saveTaskProgress({
      phase: '01',
      plan: '01',
      task_name: 'Old Task',
      status: 'in_progress',
      started_at: new Date(Date.now() - 61 * 60 * 1000).toISOString() // 61 minutes ago
    });

    const stalled = service.detectStalledTasks('01', 60);

    assert.strictEqual(stalled.length, 1);
    assert.strictEqual(stalled[0].task_name, 'Old Task');
    assert.ok(stalled[0].elapsed_minutes >= 60);
  });

  test('detectStalledTasks ignores recent tasks', () => {
    service.trackTaskStart('01', '01', 'Recent Task');

    const stalled = service.detectStalledTasks('01', 60);

    assert.strictEqual(stalled.length, 0);
  });
});

describe('Progress Service - Checkpoint Recording', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = createTempDir();
    storage.initProgressDatabase(tmpDir);
  });

  afterEach(() => {
    cleanup(tmpDir);
  });

  test('recordCheckpoint creates checkpoint log', () => {
    const cp = service.recordCheckpoint('cp-123', 'token_limit', {
      phase: '01',
      plan: '01',
      token_count: 75000,
      agent_type: 'gsd-executor'
    });

    assert.strictEqual(cp.checkpoint_id, 'cp-123');
    assert.strictEqual(cp.reason, 'token_limit');
  });

  test('getCheckpointHistory returns logs for phase', () => {
    service.recordCheckpoint('cp-1', 'token_limit', { phase: '01', token_count: 50000 });
    service.recordCheckpoint('cp-2', 'error', { phase: '01', token_count: 1000 });
    service.recordCheckpoint('cp-3', 'token_limit', { phase: '02', token_count: 50000 });

    const history = service.getCheckpointHistory('01');

    assert.strictEqual(history.length, 2);
  });
});

describe('Progress Service - Metrics', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = createTempDir();
    storage.initProgressDatabase(tmpDir);
  });

  afterEach(() => {
    cleanup(tmpDir);
  });

  test('saveMetric creates metric record', () => {
    const metric = service.saveMetric('01', 'velocity', 2.5, 'tasks_per_minute');

    assert.ok(metric.metric_id);
    assert.strictEqual(metric.metric_value, 2.5);
  });
});

describe('Progress Reporter - Formatting', () => {
  test('formatDuration formats milliseconds correctly', () => {
    assert.strictEqual(reporter.formatDuration(1000), '1s');
    assert.strictEqual(reporter.formatDuration(60000), '1m');
    assert.strictEqual(reporter.formatDuration(3600000), '1h');
    assert.strictEqual(reporter.formatDuration(3665000), '1h 1m 5s');
  });

  test('formatDuration handles zero', () => {
    assert.strictEqual(reporter.formatDuration(0), '0s');
  });

  test('formatTimestamp formats ISO string', () => {
    const iso = '2026-02-16T12:34:56.789Z';
    const formatted = reporter.formatTimestamp(iso);
    assert.ok(formatted.includes('2026-02-16'));
  });

  test('formatNumber adds thousand separators', () => {
    assert.strictEqual(reporter.formatNumber(1000), '1,000');
    assert.strictEqual(reporter.formatNumber(1000000), '1,000,000');
    assert.strictEqual(reporter.formatNumber(1234.56), '1,234.56');
  });

  test('generateProgressBar creates correct width', () => {
    const bar = reporter.generateProgressBar(50, 10);
    assert.strictEqual(bar.length, 12); // 10 + 2 for brackets
    assert.ok(bar.includes('====='));
  });
});

describe('Progress Reporter - Reports', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = createTempDir();
    storage.initProgressDatabase(tmpDir);
  });

  afterEach(() => {
    cleanup(tmpDir);
  });

  test('generateSummaryTable creates readable summary', () => {
    service.trackTaskStart('01', '01', 'Task 1');
    service.trackTaskComplete('01', '01', 'Task 1');

    const summary = service.getPhaseSummary('01');
    const table = reporter.generateSummaryTable('01', summary);

    assert.ok(table.includes('Phase 01'));
    assert.ok(table.includes('Progress:'));
  });

  test('generateCSV produces valid CSV', () => {
    service.trackTaskStart('01', '01', 'Task 1');

    const csv = reporter.generateCSV('01');

    assert.ok(csv.includes('id,phase,plan'));
    assert.ok(csv.includes('Task 1'));
  });

  test('generateTimeline creates visualization', () => {
    service.trackTaskStart('01', '01', 'Task 1');
    service.trackTaskComplete('01', '01', 'Task 1');

    const timeline = reporter.generateTimeline('01');

    assert.ok(timeline.includes('Timeline: Phase 01'));
    assert.ok(timeline.includes('Task 1'));
  });

  test('generateProgressReport creates detailed report', () => {
    service.trackTaskStart('01', '01', 'Task 1');
    service.trackTaskComplete('01', '01', 'Task 1');

    const report = reporter.generateProgressReport('01');

    assert.ok(report.includes('Progress Report'));
    assert.ok(report.includes('Overall Progress'));
    assert.ok(report.includes('Tasks:'));
  });
});

describe('Progress Reporter - Multi-Phase', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = createTempDir();
    storage.initProgressDatabase(tmpDir);
  });

  afterEach(() => {
    cleanup(tmpDir);
  });

  test('generateMultiPhaseReport shows all phases', () => {
    service.trackTaskStart('01', '01', 'Task 1');
    service.trackTaskComplete('01', '01', 'Task 1');
    service.trackTaskStart('02', '01', 'Task 1');

    const report = reporter.generateMultiPhaseReport(['01', '02']);

    assert.ok(report.includes('01'));
    assert.ok(report.includes('02'));
  });
});
