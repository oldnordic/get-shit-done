/**
 * End-to-End Checkpoint Flow Tests
 *
 * Tests the complete checkpoint flow:
 * 1. Agent writes checkpoint when approaching token limit
 * 2. HANDOFF signal is generated and parseable
 * 3. Continuation agent loads from checkpoint and resumes work
 * 4. State is preserved across the handoff
 *
 * These tests follow TDD: they are written to fail first, then
 * we implement the integration to make them pass.
 */

const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { randomUUID } = require('crypto');

// Paths to checkpoint modules
const CHECKPOINT_WRITER_PATH = path.join(__dirname, '../get-shit-done/lib/checkpoint-writer.js');
const CHECKPOINT_LOADER_PATH = path.join(__dirname, '../get-shit-done/lib/checkpoint-loader.js');
const HANDOFF_SIGNALER_PATH = path.join(__dirname, '../get-shit-done/lib/handoff-signaler.js');

// Create temp directory structure for testing
function createTempProject() {
  const tmpDir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'gsd-checkpoint-test-'));
  fs.mkdirSync(path.join(tmpDir, '.planning'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'lib'), { recursive: true });

  // Create some test files that are referenced in tests
  fs.writeFileSync(path.join(tmpDir, 'lib', 'checkpoint-writer.js'), '// test file');
  fs.writeFileSync(path.join(tmpDir, 'lib', 'database.js'), '// test file');
  fs.writeFileSync(path.join(tmpDir, 'lib', 'validation.js'), '// test file');
  fs.writeFileSync(path.join(tmpDir, 'lib', 'example.js'), '// test file');

  // Add .gitignore to ignore the database file
  fs.writeFileSync(path.join(tmpDir, '.gitignore'), '.planning/agents.db\n');

  return tmpDir;
}

function cleanup(tmpDir) {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

// Helper to initialize a git repo for state verification
function initGitRepo(cwd) {
  try {
    execSync('git init', { cwd, stdio: 'pipe' });
    execSync('git config user.email "test@example.com"', { cwd, stdio: 'pipe' });
    execSync('git config user.name "Test User"', { cwd, stdio: 'pipe' });
    // Add everything including .planning
    execSync('git add .', { cwd, stdio: 'pipe' });
    execSync('git commit -m "Initial commit"', { cwd, stdio: 'pipe' });
  } catch (err) {
    // Git may not be available, that's OK for some tests
  }
}

describe('Checkpoint Flow E2E', () => {
  let tmpDir;
  let checkpointWriter, checkpointLoader, handoffSignaler;

  beforeEach(() => {
    tmpDir = createTempProject();

    // Require modules fresh for each test
    delete require.cache[require.resolve(CHECKPOINT_WRITER_PATH)];
    delete require.cache[require.resolve(CHECKPOINT_LOADER_PATH)];
    delete require.cache[require.resolve(HANDOFF_SIGNALER_PATH)];

    checkpointWriter = require(CHECKPOINT_WRITER_PATH);
    checkpointLoader = require(CHECKPOINT_LOADER_PATH);
    handoffSignaler = require(HANDOFF_SIGNALER_PATH);

    // Initialize git repo after files are created
    initGitRepo(tmpDir);
  });

  afterEach(() => {
    cleanup(tmpDir);
  });

  describe('Step 1: Write Checkpoint', () => {
    test('should write checkpoint to database with all required fields', async () => {
      const agentId = randomUUID();
      const checkpointData = {
        agent_id: agentId,
        agent_type: 'gsd-executor',
        phase: '03',
        plan: '01',
        work_summary: 'Created checkpoint infrastructure',
        pending_tasks: ['Write e2e tests', 'Create demo example'],
        context_for_resume: {
          task: 1,
          files_modified: ['lib/checkpoint-writer.js']
        },
        decisions_made: ['Use better-sqlite3 for synchronous operations'],
        files_modified: ['lib/checkpoint-writer.js', 'lib/database.js']
      };

      const result = await checkpointWriter.writeCheckpoint(tmpDir, checkpointData);

      // Verify checkpoint was written
      assert.ok(result.checkpoint_id, 'checkpoint_id should be returned');
      assert.strictEqual(typeof result.token_count, 'number', 'token_count should be a number');
      assert.strictEqual(typeof result.should_handoff, 'boolean', 'should_handoff should be boolean');

      // Load and verify the checkpoint
      const loaded = await checkpointLoader.loadCheckpointRaw(tmpDir, result.checkpoint_id);
      assert.ok(loaded, 'Checkpoint should be loadable');
      assert.strictEqual(loaded.agent_id, agentId);
      assert.strictEqual(loaded.agent_type, 'gsd-executor');
      assert.strictEqual(loaded.work_summary, 'Created checkpoint infrastructure');
      assert.deepStrictEqual(loaded.pending_tasks, ['Write e2e tests', 'Create demo example']);
    });
  });

  describe('Step 2: Generate HANDOFF Signal', () => {
    test('should generate parseable HANDOFF signal from checkpoint data', async () => {
      const checkpointId = randomUUID();
      const threadId = randomUUID();

      const handoffData = {
        agentType: 'gsd-executor',
        checkpointId: checkpointId,
        threadId: threadId,
        workSummary: 'Completed checkpoint writer module',
        completedTasks: [
          { description: 'Create checkpoint-writer.js', commit: 'a1b2c3d' }
        ],
        currentTask: { plan: '03', task: '02', status: 'in_progress' },
        pendingTasks: ['Write checkpoint-loader.js', 'Add handoff signal generation'],
        contextForResume: {
          phase: '03',
          plan: '01',
          task: '02',
          files: ['lib/checkpoint-writer.js']
        },
        decisionsMade: ['Use better-sqlite3 for synchronous operations'],
        filesModified: ['lib/checkpoint-writer.js', 'lib/database.js'],
        agentSequence: [
          { checkpoint_id: 'cp1', agent_type: 'gsd-researcher', timestamp: '2024-01-01T00:00:00Z' }
        ]
      };

      const signal = handoffSignaler.generateHandoffSignal(handoffData);

      // Verify signal format
      assert.ok(signal.includes('## HANDOFF'), 'Signal should have HANDOFF header');
      assert.ok(signal.includes('**Agent:** gsd-executor'), 'Should include agent type');
      assert.ok(signal.includes('**Checkpoint ID:** ' + checkpointId), 'Should include checkpoint ID');
      assert.ok(signal.includes('**Thread ID:** ' + threadId), 'Should include thread ID');
    });

    test('should parse HANDOFF signal back into structured data', async () => {
      const originalData = {
        agentType: 'gsd-executor',
        checkpointId: randomUUID(),
        threadId: randomUUID(),
        workSummary: 'Completed checkpoint writer module',
        completedTasks: [
          { description: 'Create checkpoint-writer.js', commit: 'a1b2c3d' }
        ],
        currentTask: { plan: '03', task: '02', status: 'in_progress' },
        pendingTasks: ['Write checkpoint-loader.js'],
        contextForResume: { phase: '03', plan: '01' },
        decisionsMade: ['Use better-sqlite3'],
        filesModified: ['lib/checkpoint-writer.js']
      };

      const signal = handoffSignaler.generateHandoffSignal(originalData);
      const parsed = handoffSignaler.parseHandoffSignal(signal);

      // Verify parsed data matches original
      assert.ok(parsed, 'Signal should be parseable');
      assert.strictEqual(parsed.agentType, originalData.agentType);
      assert.strictEqual(parsed.checkpointId, originalData.checkpointId);
      assert.strictEqual(parsed.threadId, originalData.threadId);
      assert.strictEqual(parsed.workSummary, originalData.workSummary);
      assert.deepStrictEqual(parsed.pendingTasks, originalData.pendingTasks);
      assert.deepStrictEqual(parsed.contextForResume, originalData.contextForResume);
    });

    test('should return null when parsing non-HANDOFF text', async () => {
      const notASignal = 'This is just regular markdown without HANDOFF header';

      const parsed = handoffSignaler.parseHandoffSignal(notASignal);

      assert.strictEqual(parsed, null, 'Should return null for non-HANDOFF text');
    });
  });

  describe('Step 3: Load and Resume from Checkpoint', () => {
    test('should load checkpoint and resume with preserved state', async () => {
      // Write initial checkpoint
      const originalAgentId = randomUUID();
      const checkpointData = {
        agent_id: originalAgentId,
        agent_type: 'gsd-executor',
        phase: '03',
        plan: '01',
        work_summary: 'Started implementation',
        pending_tasks: ['Complete task A', 'Complete task B'],
        context_for_resume: {
          current_file: 'lib/example.js',
          line_number: 42,
          variables: { count: 10 }
        },
        decisions_made: ['Use async/await pattern'],
        files_modified: ['lib/example.js']
      };

      const writeResult = await checkpointWriter.writeCheckpoint(tmpDir, checkpointData);

      // Simulate continuation agent loading checkpoint
      const continuationAgentId = randomUUID();
      const loadedCheckpoint = await checkpointLoader.loadCheckpoint(tmpDir, writeResult.checkpoint_id);

      // Verify all state is preserved
      assert.strictEqual(loadedCheckpoint.agent_id, originalAgentId);
      assert.strictEqual(loadedCheckpoint.agent_type, 'gsd-executor');
      assert.strictEqual(loadedCheckpoint.phase, '03');
      assert.strictEqual(loadedCheckpoint.plan, '01');
      assert.deepStrictEqual(loadedCheckpoint.pending_tasks, ['Complete task A', 'Complete task B']);
      assert.deepStrictEqual(loadedCheckpoint.context_for_resume, {
        current_file: 'lib/example.js',
        line_number: 42,
        variables: { count: 10 }
      });
      assert.deepStrictEqual(loadedCheckpoint.decisions_made, ['Use async/await pattern']);
      assert.deepStrictEqual(loadedCheckpoint.files_modified, ['lib/example.js']);
    });
  });

  describe('Step 4: End-to-End Handoff Flow', () => {
    test('should complete full handoff cycle: write -> signal -> parse -> load -> resume', async () => {
      // Step 1: Original agent writes checkpoint
      const originalAgentId = randomUUID();
      const threadId = randomUUID();
      const checkpointData = {
        agent_id: originalAgentId,
        agent_type: 'gsd-executor',
        phase: '03',
        plan: '01',
        thread_id: threadId,
        work_summary: 'Implemented checkpoint writer with token counting',
        pending_tasks: ['Write e2e tests', 'Create demo', 'Document usage'],
        context_for_resume: {
          task: 2,
          files_written: ['lib/checkpoint-writer.js', 'lib/database.js'],
          next_step: 'write_tests'
        },
        decisions_made: [
          'Use better-sqlite3 for synchronous operations',
          'Implement state verification with git integration'
        ],
        files_modified: ['lib/checkpoint-writer.js', 'lib/database.js', 'lib/validation.js']
      };

      const writeResult = await checkpointWriter.writeCheckpoint(tmpDir, checkpointData);

      // Step 2: Generate HANDOFF signal
      const handoffData = {
        agentType: 'gsd-executor',
        checkpointId: writeResult.checkpoint_id,
        threadId: threadId,
        workSummary: checkpointData.work_summary,
        completedTasks: [
          { description: 'Write checkpoint-writer.js', commit: 'abc123' },
          { description: 'Write database.js', commit: 'def456' }
        ],
        currentTask: { plan: '03', task: '01', status: 'completed' },
        pendingTasks: checkpointData.pending_tasks,
        contextForResume: checkpointData.context_for_resume,
        decisionsMade: checkpointData.decisions_made,
        filesModified: checkpointData.files_modified
      };

      const signal = handoffSignaler.generateHandoffSignal(handoffData);

      // Step 3: Parse HANDOFF signal (orchestrator perspective)
      const parsedSignal = handoffSignaler.parseHandoffSignal(signal);
      assert.ok(parsedSignal, 'Signal should be parseable');
      assert.strictEqual(parsedSignal.checkpointId, writeResult.checkpoint_id);

      // Step 4: Continuation agent loads from checkpoint
      const loadedCheckpoint = await checkpointLoader.loadCheckpoint(
        tmpDir,
        parsedSignal.checkpointId
      );

      // Step 5: Verify state is preserved across handoff
      assert.strictEqual(loadedCheckpoint.work_summary, checkpointData.work_summary);
      assert.deepStrictEqual(loadedCheckpoint.pending_tasks, checkpointData.pending_tasks);
      assert.deepStrictEqual(loadedCheckpoint.context_for_resume, checkpointData.context_for_resume);
      assert.deepStrictEqual(loadedCheckpoint.decisions_made, checkpointData.decisions_made);
      assert.deepStrictEqual(loadedCheckpoint.files_modified, checkpointData.files_modified);
      assert.strictEqual(loadedCheckpoint.thread_id, threadId);

      // Step 6: Continuation agent writes new checkpoint (child of original)
      const continuationAgentId = randomUUID();

      // Create the test file in tmpDir before writing checkpoint
      fs.mkdirSync(path.join(tmpDir, 'test'), { recursive: true });
      fs.writeFileSync(path.join(tmpDir, 'test', 'checkpoint-e2e.test.js'), '// test file');

      const continuationData = {
        agent_id: continuationAgentId,
        agent_type: 'gsd-executor',
        phase: '03',
        plan: '01',
        thread_id: threadId,
        parent_checkpoint_id: writeResult.checkpoint_id,
        work_summary: 'Continued work: wrote e2e tests',
        pending_tasks: ['Create demo', 'Document usage'],
        context_for_resume: {
          ...checkpointData.context_for_resume,
          next_step: 'create_demo'
        },
        decisions_made: [...checkpointData.decisions_made],
        files_modified: [...checkpointData.files_modified, 'test/checkpoint-e2e.test.js']
      };

      const continuationResult = await checkpointWriter.writeCheckpoint(tmpDir, continuationData);

      // Verify parent-child relationship
      const loadedContinuation = await checkpointLoader.loadCheckpointRaw(
        tmpDir,
        continuationResult.checkpoint_id
      );
      assert.strictEqual(
        loadedContinuation.parent_checkpoint_id,
        writeResult.checkpoint_id,
        'Continuation checkpoint should reference original as parent'
      );
      assert.strictEqual(
        loadedContinuation.thread_id,
        threadId,
        'Thread ID should be preserved'
      );
    });
  });

  describe('Integration: Thread Management', () => {
    test('should track agent sequence in thread metadata', async () => {
      const threadId = randomUUID();
      const agent1Id = randomUUID();
      const agent2Id = randomUUID();

      // Agent 1 writes first checkpoint
      const cp1Data = {
        agent_id: agent1Id,
        agent_type: 'gsd-executor',
        phase: '03',
        plan: '01',
        thread_id: threadId,
        work_summary: 'Agent 1 work',
        pending_tasks: ['Task A'],
        context_for_resume: {}
      };

      const cp1 = await checkpointWriter.writeCheckpoint(tmpDir, cp1Data);

      // Agent 2 writes continuation checkpoint
      const cp2Data = {
        agent_id: agent2Id,
        agent_type: 'gsd-executor',
        phase: '03',
        plan: '01',
        thread_id: threadId,
        parent_checkpoint_id: cp1.checkpoint_id,
        work_summary: 'Agent 2 continuation',
        pending_tasks: ['Task B'],
        context_for_resume: {}
      };

      const cp2 = await checkpointWriter.writeCheckpoint(tmpDir, cp2Data);

      // Get thread timeline
      const timeline = await checkpointLoader.getCheckpointTimeline(tmpDir, threadId);

      assert.strictEqual(timeline.length, 2, 'Thread should have 2 checkpoints');
      assert.strictEqual(timeline[0].checkpoint_id, cp1.checkpoint_id);
      assert.strictEqual(timeline[1].checkpoint_id, cp2.checkpoint_id);
    });

    test('should get checkpoint ancestors correctly', async () => {
      const threadId = randomUUID();

      // Create chain: cp1 -> cp2 -> cp3
      const cp1 = await checkpointWriter.writeCheckpoint(tmpDir, {
        agent_id: randomUUID(),
        agent_type: 'gsd-executor',
        thread_id: threadId,
        work_summary: 'First',
        pending_tasks: [],
        context_for_resume: {}
      });

      const cp2 = await checkpointWriter.writeCheckpoint(tmpDir, {
        agent_id: randomUUID(),
        agent_type: 'gsd-executor',
        thread_id: threadId,
        parent_checkpoint_id: cp1.checkpoint_id,
        work_summary: 'Second',
        pending_tasks: [],
        context_for_resume: {}
      });

      const cp3 = await checkpointWriter.writeCheckpoint(tmpDir, {
        agent_id: randomUUID(),
        agent_type: 'gsd-executor',
        thread_id: threadId,
        parent_checkpoint_id: cp2.checkpoint_id,
        work_summary: 'Third',
        pending_tasks: [],
        context_for_resume: {}
      });

      // Get ancestors of cp3
      const ancestors = await checkpointLoader.getCheckpointAncestors(tmpDir, cp3.checkpoint_id);

      assert.strictEqual(ancestors.length, 2, 'Should have 2 ancestors');
      assert.strictEqual(ancestors[0].checkpoint_id, cp1.checkpoint_id);
      assert.strictEqual(ancestors[1].checkpoint_id, cp2.checkpoint_id);
    });
  });
});
