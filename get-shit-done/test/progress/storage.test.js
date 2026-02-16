/**
 * Progress Storage Tests
 *
 * Tests for progress tracking storage module including:
 * - Database initialization
 * - Save/load operations
 * - Progress calculation
 * - Error handling
 */

const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const storage = require('../../lib/progress/storage.js');

// Helper to create temp project directory
function createTempDir() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsd-progress-test-'));
  fs.mkdirSync(path.join(tmpDir, '.planning'), { recursive: true });
  return tmpDir;
}

function cleanup(tmpDir) {
  // Close any open database connections
  try {
    storage.closeProgressDatabase();
  } catch {}
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

describe('Progress Storage - Database Initialization', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = createTempDir();
  });

  afterEach(() => {
    cleanup(tmpDir);
  });

  test('initProgressDatabase creates database file', () => {
    const db = storage.initProgressDatabase(tmpDir);
    assert.ok(db, 'Database should be initialized');

    const dbPath = storage.getDatabasePath();
    assert.ok(dbPath, 'Database path should be available');
    assert.ok(fs.existsSync(dbPath), 'Database file should exist');
  });

  test('initProgressDatabase creates schema tables', () => {
    const db = storage.initProgressDatabase(tmpDir);

    // Check that tables exist
    const tables = db.prepare(`
      SELECT name FROM sqlite_master
      WHERE type='table'
      ORDER BY name
    `).all();

    const tableNames = tables.map(t => t.name);
    assert.ok(tableNames.includes('task_progress'), 'task_progress table should exist');
    assert.ok(tableNames.includes('phase_progress'), 'phase_progress table should exist');
    assert.ok(tableNames.includes('checkpoint_logs'), 'checkpoint_logs table should exist');
    assert.ok(tableNames.includes('progress_metrics'), 'progress_metrics table should exist');
  });

  test('getDatabasePath returns correct path', () => {
    storage.initProgressDatabase(tmpDir);
    const dbPath = storage.getDatabasePath();
    assert.ok(dbPath.endsWith('.planning/progress.db'), 'Path should point to progress.db');
  });

  test('closeProgressDatabase closes connection', () => {
    storage.initProgressDatabase(tmpDir);
    storage.closeProgressDatabase();

    // Should be able to reinitialize
    const db2 = storage.initProgressDatabase(tmpDir);
    assert.ok(db2, 'Database should be reinitializable');
  });
});

describe('Progress Storage - Task Progress', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = createTempDir();
    storage.initProgressDatabase(tmpDir);
  });

  afterEach(() => {
    cleanup(tmpDir);
  });

  test('saveTaskProgress creates new task', () => {
    const task = storage.saveTaskProgress({
      phase: '01',
      plan: '01',
      task_name: 'Test task',
      status: 'pending'
    });

    assert.ok(task.id, 'Task should have ID');
    assert.strictEqual(task.phase, '01');
    assert.strictEqual(task.plan, '01');
    assert.strictEqual(task.task_name, 'Test task');
    assert.strictEqual(task.status, 'pending');
  });

  test('saveTaskProgress updates existing task', () => {
    const task1 = storage.saveTaskProgress({
      phase: '01',
      plan: '01',
      task_name: 'Test task',
      status: 'pending'
    });

    const task2 = storage.saveTaskProgress({
      id: task1.id,
      phase: '01',
      plan: '01',
      task_name: 'Test task',
      status: 'completed',
      token_count: 5000
    });

    assert.strictEqual(task2.id, task1.id, 'ID should be the same');
    assert.strictEqual(task2.status, 'completed');
    assert.strictEqual(task2.token_count, 5000);
  });

  test('getTaskProgress retrieves task by phase, plan, name', () => {
    const created = storage.saveTaskProgress({
      phase: '01',
      plan: '01',
      task_name: 'Test task',
      status: 'in_progress'
    });

    const retrieved = storage.getTaskProgress('01', '01', 'Test task');

    assert.ok(retrieved, 'Task should be retrieved');
    assert.strictEqual(retrieved.id, created.id);
    assert.strictEqual(retrieved.status, 'in_progress');
  });

  test('getTaskProgress returns null for non-existent task', () => {
    const result = storage.getTaskProgress('99', '99', 'Non-existent');
    assert.strictEqual(result, null);
  });

  test('queryTaskProgress with filters', () => {
    storage.saveTaskProgress({
      phase: '01',
      plan: '01',
      task_name: 'Task 1',
      status: 'completed'
    });
    storage.saveTaskProgress({
      phase: '01',
      plan: '01',
      task_name: 'Task 2',
      status: 'in_progress'
    });
    storage.saveTaskProgress({
      phase: '02',
      plan: '01',
      task_name: 'Task 3',
      status: 'pending'
    });

    const phase01Tasks = storage.queryTaskProgress({ phase: '01' });
    assert.strictEqual(phase01Tasks.length, 2);

    const completedTasks = storage.queryTaskProgress({ status: 'completed' });
    assert.strictEqual(completedTasks.length, 1);
    assert.strictEqual(completedTasks[0].task_name, 'Task 1');

    const pendingTasks = storage.queryTaskProgress({ status: 'pending' });
    assert.strictEqual(pendingTasks.length, 1);
  });

  test('deleteTaskProgress removes task', () => {
    const task = storage.saveTaskProgress({
      phase: '01',
      plan: '01',
      task_name: 'Test task',
      status: 'pending'
    });

    const deleted = storage.deleteTaskProgress(task.id);
    assert.strictEqual(deleted, true);

    const retrieved = storage.getTaskProgressById(task.id);
    assert.strictEqual(retrieved, null);

    const deletedAgain = storage.deleteTaskProgress(task.id);
    assert.strictEqual(deletedAgain, false);
  });

  test('deleteTaskProgressByPhase removes all phase tasks', () => {
    storage.saveTaskProgress({ phase: '01', plan: '01', task_name: 'Task 1', status: 'pending' });
    storage.saveTaskProgress({ phase: '01', plan: '02', task_name: 'Task 2', status: 'pending' });
    storage.saveTaskProgress({ phase: '02', plan: '01', task_name: 'Task 3', status: 'pending' });

    const deleted = storage.deleteTaskProgressByPhase('01');
    assert.strictEqual(deleted, 2);

    const remaining = storage.queryTaskProgress({ phase: '01' });
    assert.strictEqual(remaining.length, 0);

    const otherPhase = storage.queryTaskProgress({ phase: '02' });
    assert.strictEqual(otherPhase.length, 1);
  });
});

describe('Progress Storage - Phase Progress', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = createTempDir();
    storage.initProgressDatabase(tmpDir);
  });

  afterEach(() => {
    cleanup(tmpDir);
  });

  test('savePhaseProgress creates new phase', () => {
    const phase = storage.savePhaseProgress({
      phase: '01',
      phase_name: 'Foundation',
      total_plans: 5,
      completed_plans: 2,
      total_tasks: 10,
      completed_tasks: 4,
      progress_percentage: 40
    });

    assert.strictEqual(phase.phase, '01');
    assert.strictEqual(phase.phase_name, 'Foundation');
    assert.strictEqual(phase.total_plans, 5);
    assert.strictEqual(phase.completed_plans, 2);
    assert.strictEqual(phase.progress_percentage, 40);
  });

  test('savePhaseProgress updates existing phase', () => {
    storage.savePhaseProgress({
      phase: '01',
      total_plans: 5,
      completed_plans: 2
    });

    const updated = storage.savePhaseProgress({
      phase: '01',
      total_plans: 5,
      completed_plans: 3,
      progress_percentage: 60
    });

    assert.strictEqual(updated.completed_plans, 3);
    assert.strictEqual(updated.progress_percentage, 60);
  });

  test('getPhaseProgress retrieves phase data', () => {
    storage.savePhaseProgress({
      phase: '01',
      phase_name: 'Foundation',
      total_plans: 5
    });

    const retrieved = storage.getPhaseProgress('01');
    assert.ok(retrieved);
    assert.strictEqual(retrieved.phase, '01');
    assert.strictEqual(retrieved.phase_name, 'Foundation');
  });

  test('getPhaseProgress returns null for non-existent phase', () => {
    const result = storage.getPhaseProgress('99');
    assert.strictEqual(result, null);
  });
});

describe('Progress Storage - Checkpoint Logs', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = createTempDir();
    storage.initProgressDatabase(tmpDir);
  });

  afterEach(() => {
    cleanup(tmpDir);
  });

  test('logCheckpoint creates checkpoint log', () => {
    const log = storage.logCheckpoint({
      checkpoint_id: 'cp-123',
      phase: '01',
      plan: '01',
      token_count: 50000,
      reason: 'token_limit',
      agent_type: 'gsd-executor'
    });

    assert.strictEqual(log.checkpoint_id, 'cp-123');
    assert.strictEqual(log.reason, 'token_limit');
    assert.strictEqual(log.token_count, 50000);
    assert.ok(log.timestamp);
  });

  test('getCheckpointLog retrieves checkpoint', () => {
    storage.logCheckpoint({
      checkpoint_id: 'cp-456',
      token_count: 75000,
      reason: 'checkpoint_task'
    });

    const retrieved = storage.getCheckpointLog('cp-456');
    assert.ok(retrieved);
    assert.strictEqual(retrieved.checkpoint_id, 'cp-456');
  });

  test('markCheckpointResumed updates resumed_at', () => {
    storage.logCheckpoint({
      checkpoint_id: 'cp-789',
      token_count: 50000,
      reason: 'token_limit'
    });

    const updated = storage.markCheckpointResumed('cp-789');
    assert.strictEqual(updated, true);

    const log = storage.getCheckpointLog('cp-789');
    assert.ok(log.resumed_at);
  });

  test('queryCheckpointLogs filters by phase', () => {
    storage.logCheckpoint({ checkpoint_id: 'cp-1', phase: '01', token_count: 1000, reason: 'token_limit' });
    storage.logCheckpoint({ checkpoint_id: 'cp-2', phase: '01', token_count: 2000, reason: 'error' });
    storage.logCheckpoint({ checkpoint_id: 'cp-3', phase: '02', token_count: 3000, reason: 'token_limit' });

    const phase01Logs = storage.queryCheckpointLogs({ phase: '01' });
    assert.strictEqual(phase01Logs.length, 2);

    const errorLogs = storage.queryCheckpointLogs({ reason: 'error' });
    assert.strictEqual(errorLogs.length, 1);
    assert.strictEqual(errorLogs[0].checkpoint_id, 'cp-2');
  });
});

describe('Progress Storage - Metrics', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = createTempDir();
    storage.initProgressDatabase(tmpDir);
  });

  afterEach(() => {
    cleanup(tmpDir);
  });

  test('saveMetric creates metric', () => {
    const metric = storage.saveMetric({
      phase: '01',
      metric_type: 'velocity',
      metric_value: 2.5,
      metric_unit: 'tasks_per_minute'
    });

    assert.ok(metric.metric_id);
    assert.strictEqual(metric.metric_type, 'velocity');
    assert.strictEqual(metric.metric_value, 2.5);
  });

  test('queryMetrics retrieves metrics by phase', () => {
    storage.saveMetric({ phase: '01', metric_type: 'velocity', metric_value: 2.5 });
    storage.saveMetric({ phase: '01', metric_type: 'token_efficiency', metric_value: 1000 });
    storage.saveMetric({ phase: '02', metric_type: 'velocity', metric_value: 3.0 });

    const phase01Metrics = storage.queryMetrics('01');
    assert.strictEqual(phase01Metrics.length, 2);

    const velocityMetrics = storage.queryMetrics('01', 'velocity');
    assert.strictEqual(velocityMetrics.length, 1);
    assert.strictEqual(velocityMetrics[0].metric_value, 2.5);
  });
});

describe('Progress Storage - Statistics', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = createTempDir();
    storage.initProgressDatabase(tmpDir);
  });

  afterEach(() => {
    cleanup(tmpDir);
  });

  test('getTaskStatistics returns correct counts', () => {
    storage.saveTaskProgress({ phase: '01', plan: '01', task_name: 'Task 1', status: 'completed', token_count: 1000 });
    storage.saveTaskProgress({ phase: '01', plan: '01', task_name: 'Task 2', status: 'completed', token_count: 2000 });
    storage.saveTaskProgress({ phase: '01', plan: '01', task_name: 'Task 3', status: 'in_progress' });
    storage.saveTaskProgress({ phase: '01', plan: '01', task_name: 'Task 4', status: 'blocked' });
    storage.saveTaskProgress({ phase: '01', plan: '01', task_name: 'Task 5', status: 'pending' });

    const stats = storage.getTaskStatistics('01');

    assert.strictEqual(stats.total_tasks, 5);
    assert.strictEqual(stats.completed_tasks, 2);
    assert.strictEqual(stats.in_progress_tasks, 1);
    assert.strictEqual(stats.blocked_tasks, 1);
    assert.strictEqual(stats.pending_tasks, 1);
    assert.strictEqual(stats.total_tokens, 3000);
  });

  test('getTaskStatistics calculates average correctly', () => {
    storage.saveTaskProgress({ phase: '01', plan: '01', task_name: 'Task 1', status: 'completed', token_count: 1000 });
    storage.saveTaskProgress({ phase: '01', plan: '01', task_name: 'Task 2', status: 'completed', token_count: 3000 });

    const stats = storage.getTaskStatistics('01');
    assert.strictEqual(stats.average_tokens_per_task, 2000);
  });

  test('getTaskStatistics returns zero for empty phase', () => {
    const stats = storage.getTaskStatistics('99');
    assert.strictEqual(stats.total_tasks, 0);
    assert.strictEqual(stats.completed_tasks, 0);
    assert.strictEqual(stats.total_tokens, 0);
  });
});

describe('Progress Storage - Error Handling', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = createTempDir();
    storage.initProgressDatabase(tmpDir);
  });

  afterEach(() => {
    cleanup(tmpDir);
  });

  test('saveTaskProgress throws on missing required fields', () => {
    assert.throws(() => {
      storage.saveTaskProgress({ phase: '01' }); // Missing plan and task_name
    }, /Required fields/);
  });

  test('getDatabase throws before initialization', () => {
    storage.closeProgressDatabase();
    assert.throws(() => {
      storage.getDatabase();
    }, /not initialized/);
  });
});
