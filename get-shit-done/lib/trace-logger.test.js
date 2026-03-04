#!/usr/bin/env node

const { createTracer } = require('./trace-logger');
const { execSync } = require('child_process');
const path = require('path');

console.log('Testing trace logging...\n');

const cwd = process.cwd();

// Test 1: Create and complete a run
console.log('Test 1: Basic run');
const tracer = createTracer(cwd, {
  agent_type: 'test_executor',
  agent_id: 'test-agent-001',
  model_id: 'test-model',
  phase: '99',
  plan: '00'
});

const runId = tracer.getRunId();
console.log('  Run ID:', runId);

// Log a decision
const decisionId = tracer.logDecision(
  'test decision',
  'choice A',
  'testing the system',
  {
    confidence: 0.85,
    alternatives: [
      { option: 'choice B', rejected: 'test rejection' }
    ],
    sources_queried: ['test_source']
  }
);
console.log('  Decision ID:', decisionId);

// Log a tool call
tracer.logToolCall('Read', { file: 'test.txt' }, { content: 'test' }, {
  latency_ms: 50,
  tokens_in: 100,
  tokens_out: 200
});

// Log an artifact
const artifactId = tracer.logArtifact('file_created', {
  path: 'test.txt',
  hash: 'abc123',
  size_bytes: 1024
});
console.log('  Artifact ID:', artifactId);

// Complete run
const stats = tracer.complete({ status: 'completed' });
console.log('  Stats:', JSON.stringify(stats, null, 2));

// Test 2: Query the run
console.log('\nTest 2: Query run via CLI');
const result = execSync(`node ${path.join(__dirname, '../bin/trace-cli.js')} analyze ${runId}`, {
  encoding: 'utf-8'
});
console.log(result);

console.log('\n✓ Trace logging test passed!');
