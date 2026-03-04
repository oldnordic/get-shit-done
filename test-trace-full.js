const { createTracer } = require('./get-shit-done/lib/trace-logger');
const { analyzeRun, compareRuns, detectRegressions, generateCostReport } = require('./get-shit-done/lib/trace-analyzer');

const cwd = process.cwd();
console.log('=== Comprehensive Trace Test ===\n');

// Create multiple runs
console.log('1. Creating test runs...');
for (let i = 0; i < 3; i++) {
  const tracer = createTracer(cwd, {
    agent_type: i % 2 === 0 ? 'executor' : 'planner',
    agent_id: `test-agent-${i}`,
    model_id: i % 2 === 0 ? 'claude-opus-4-6' : 'qwen-2.5-7b',
    phase: '01',
    plan: `0${i}`
  });

  tracer.logDecision(`decision-${i}`, `choice-${i}`, `reason-${i}`, {
    confidence: 0.5 + (i * 0.15),
    alternatives: [{ option: 'alt-a', rejected: 'test' }]
  });

  tracer.logToolCall('Read', { file: `test${i}.js` }, { content: 'test' }, {
    latency_ms: 10 + i * 5,
    tokens_in: 50,
    tokens_out: 100
  });

  if (i === 1) {
    tracer.logError(new Error('simulated error'), 'test_error', true);
  }

  tracer.complete({ status: 'completed' });
  console.log(`  Run ${i}: ${tracer.getRunId().slice(0, 8)}...`);
}

// Test analyzeRun
console.log('\n2. Testing analyzeRun...');
const db = require('./get-shit-done/lib/database').initDatabase(cwd);
const runs = db.prepare('SELECT run_id FROM trace_runs ORDER BY started_at DESC LIMIT 1').get();
db.close();

const analysis = analyzeRun(cwd, runs.run_id);
console.log(`  Events: ${analysis.summary.total_steps}`);
console.log(`  Efficiency: ${analysis.efficiency.score}/100`);

// Test compareRuns
console.log('\n3. Testing compareRuns...');
const comparison = compareRuns(cwd, { limit: 5 });
console.log(`  Total runs compared: ${comparison.total_runs}`);

// Test detectRegressions
console.log('\n4. Testing regressions...');
const regressions = detectRegressions(cwd);
console.log(`  Regressions detected: ${regressions.regressions_detected}`);

// Test cost report
console.log('\n5. Testing cost report...');
const cost = generateCostReport(cwd, { days: 1 });
console.log(`  Total cost: $${cost.total_cost_usd.toFixed(4)}`);
console.log(`  Total tokens: ${cost.total_tokens}`);

console.log('\n=== All tests passed! ===');
