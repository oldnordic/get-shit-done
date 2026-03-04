#!/usr/bin/env node

/**
 * Full integration test: Trace + Handoff + Orchestrator
 */

async function runTest() {
  const { createTracer } = require('./get-shit-done/lib/trace-logger');
  const orchestrator = require('./get-shit-done/lib/orchestrator');

  const cwd = process.cwd();

  console.log('=== Full Integration Test ===\n');

  // Step 1: Agent logs work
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
    'secure',
    {
      confidence: 0.75,
      alternatives: [
        { option: 'sessions', rejected: 'CSRF' }
      ],
      sources_queried: ['magellan']
    }
  );

  const runId = tracer.getRunId();
  console.log(`  Run ID: ${runId}`);

  // Step 2: Enqueue handoff
  console.log('\nStep 2: Enqueuing handoff...');

  const handoffResult = await tracer.enqueueHandoff({
    handoff_type: 'token_limit',
    goal: 'Complete JWT auth implementation',
    what_was_tried: [
      { attempt: 'login endpoint', outcome: 'success' }
    ],
    state_snapshot: {
      position: 'Task 2 of 3',
      tasks: {
        completed: [{ task: 'Login', commit: 'abc123' }],
        current: { task: 'Refresh', status: 'in_progress' },
        pending: ['Logout']
      },
      graph_context: {
        entry_points: ['loginHandler'],
        method: 'magellan_reachable'
      }
    },
    next_actions: [
      {
        action: 'Query graph',
        command: 'query_graph',
        params: { method: 'magellan_reachable', entry_points: ['loginHandler'] }
      },
      {
        action: 'Implement refresh',
        command: 'spawn_specialist',
        params: { task_type: 'code_gen', complexity: 'medium' }
      }
    ],
    risks: [
      { risk: 'Token rotation breaks sessions', mitigation: 'Version field', probability: 'medium' }
    ]
  });

  console.log(`  Handoff ID: ${handoffResult.handoff_id}`);
  tracer.complete({ status: 'handed_off' });

  // Step 3: Check queue
  console.log('\nStep 3: Queue status...');
  const status = orchestrator.getQueueStatus(cwd);
  console.log(`  Pending: ${status.pending}`);

  // Step 4: Process
  console.log('\nStep 4: Processing handoff...');
  const entry = orchestrator.dequeueHandoff(cwd);

  if (entry) {
    console.log(`  Dequeued: ${entry.handoff_id.slice(0, 8)}...`);
    
    const result = await orchestrator.processHandoff(cwd, entry, { dryRun: true });
    console.log(`  Success: ${result.success}`);
    
    if (result.completed_actions) {
      result.completed_actions.forEach((a, i) => {
        console.log(`    ${i + 1}. ${a.command}: ${a.success ? 'OK' : 'FAIL'}`);
        if (a.specialist) console.log(`       → ${a.specialist} (${a.model})`);
      });
    }

    orchestrator.completeHandoff(cwd, entry.handoff_id, 'completed');
  }

  // Step 5: Show specialists
  console.log('\nStep 5: Available specialists:');
  const { SPECIALISTS } = orchestrator;
  Object.entries(SPECIALISTS).forEach(([k, s]) => {
    console.log(`  ${k}: ${s.name} (${s.model})`);
  });

  console.log('\n=== Integration test passed! ===');
}

runTest().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
