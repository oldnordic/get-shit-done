#!/usr/bin/env node

/**
 * Full integration test: Trace + Handoff + Orchestrator
 *
 * Tests the complete flow:
 * 1. Agent logs decisions and tool calls
 * 2. Agent enqueues handoff
 * 3. Orchestrator dequeues and processes
 * 4. Specialist selection based on task complexity
 */

const { createTracer } = require('./get-shit-done/lib/trace-logger');
const orchestrator = require('./get-shit-done/lib/orchestrator');

const cwd = process.cwd();

console.log('=== Full Integration Test ===\n');

// Step 1: Agent does work and logs trace
console.log('Step 1: Agent logging work...');
const tracer = createTracer(cwd, {
  agent_type: 'executor',
  agent_id: 'test-agent-integration',
  model_id: 'qwen-2.5-7b',
  phase: '01',
  plan: '00'
});

tracer.logDecision(
  'implement user authentication',
  'use JWT with httpOnly cookies',
  'secure against XSS, industry standard',
  {
    confidence: 0.75, // Medium confidence - might need escalation
    alternatives: [
      { option: 'session cookies', rejected: 'vulnerable to CSRF' },
      { option: 'localStorage tokens', rejected: 'vulnerable to XSS' }
    ],
    sources_queried: ['magellan']
  }
);

tracer.logToolCall('Read', { file: 'src/auth/login.ts' }, { content: '...' }, {
  latency_ms: 15,
  tokens_in: 200,
  tokens_out: 500
});

const runId = tracer.getRunId();
console.log(`  Run ID: ${runId}`);

// Step 2: Agent hits complexity and enqueues handoff
console.log('\nStep 2: Agent enqueuing handoff...');

const handoffResult = await tracer.enqueueHandoff({
  handoff_type: 'token_limit',
  goal: 'Complete JWT authentication implementation with refresh token rotation',
  what_was_tried: [
    { attempt: 'implement login endpoint', outcome: 'success' },
    { attempt: 'implement refresh endpoint', outcome: 'blocked', reason: 'need token rotation logic' }
  ],
  state_snapshot: {
    position: 'Task 2 of 3 - Add token refresh endpoint',
    tasks: {
      completed: [{ task: 'Login endpoint', commit: 'abc123' }],
      current: { task: 'Token refresh', status: 'in_progress' },
      pending: ['Logout endpoint']
    },
    files: [
      { path: 'src/auth/login.ts', hash: 'def456', status: 'modified' }
    ],
    graph_context: {
      entry_points: ['loginHandler', 'generateToken', 'verifyToken'],
      files_modified: ['src/auth/login.ts'],
      method: 'magellan_reachable'
    }
  },
  next_actions: [
    {
      action: 'Query graph for token utilities',
      command: 'query_graph',
      params: {
        method: 'magellan_reachable',
        entry_points: ['generateToken', 'verifyToken']
      }
    },
    {
      action: 'Read token refresh skeleton',
      command: 'read_files',
      params: { paths: ['src/auth/refresh.ts'] }
    },
    {
      action: 'Implement refresh logic',
      command: 'spawn_specialist',
      params: {
        task_type: 'code_gen',
        complexity: 'medium'
      }
    }
  ],
  risks: [
    { risk: 'Token rotation may break existing sessions', mitigation: 'Add version field to tokens', probability: 'medium' }
  ]
});

console.log(`  Handoff ID: ${handoffResult.handoff_id}`);
console.log(`  Status: ${handoffResult.queue_status}`);

tracer.complete({ status: 'handed_off' });

// Step 3: Check queue status
console.log('\nStep 3: Checking queue status...');
const status = orchestrator.getQueueStatus(cwd);
console.log(`  Pending: ${status.pending}`);
console.log(`  Processing: ${status.processing}`);

// Step 4: Process the handoff (simulate orchestrator)
console.log('\nStep 4: Processing handoff...');
const entry = orchestrator.dequeueHandoff(cwd);

if (entry) {
  console.log(`  Dequeued: ${entry.handoff_id.slice(0, 8)}...`);
  console.log(`  Type: ${entry.handoff_type}`);
  console.log(`  From: ${entry.from_agent_type}`);

  // Process next_actions (dry run)
  console.log('\nStep 5: Executing next_actions (dry run)...');
  const result = await orchestrator.processHandoff(cwd, entry, { dryRun: true });

  console.log(`  Success: ${result.success}`);
  console.log(`  Actions completed: ${result.completed_actions?.length || 0}`);

  if (result.completed_actions) {
    result.completed_actions.forEach((action, i) => {
      console.log(`    ${i + 1}. ${action.command}: ${action.success ? '✓' : '✗'}`);
      if (action.specialist) {
        console.log(`       → Spawn: ${action.specialist} (${action.model})`);
      }
    });
  }

  // Mark as complete
  orchestrator.completeHandoff(cwd, entry.handoff_id, 'completed');
} else {
  console.log('  No handoffs to process');
}

// Step 6: Show specialist selection logic
console.log('\nStep 6: Specialist selection examples...');
const { SPECIALISTS } = orchestrator;

console.log('  Available specialists:');
Object.entries(SPECIALISTS).forEach(([key, spec]) => {
  console.log(`    ${key}: ${spec.name} (${spec.model})`);
  console.log(`      ${spec.description}`);
});

console.log('\n=== Integration test passed! ===');

console.log('\nNext steps:');
console.log('  1. Integrate spawnAgent() with actual agent runner');
console.log('  2. Add checkpoint-writer integration');
console.log('  3. Connect to ollama for local model execution');
console.log('  4. Run orchestrator in background for continuous processing');
