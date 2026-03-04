# Trace System Quick Start

## What Is It?

The trace system provides **auditability** for AI agent execution:
- Every decision logged (intent, choice, alternatives, confidence)
- Every tool call logged (name, args, result, latency, tokens)
- Handoff contracts (JSON truth + human-readable MD)
- Analysis tools (regression detection, cost reporting, patterns)

This is what makes **small models + proper tooling > large models alone**.

---

## 1. Basic Agent Integration

```javascript
const { createTracer } = require('./lib/trace-logger');

// Start tracing
const tracer = createTracer(process.cwd(), {
  agent_type: 'executor',
  agent_id: 'my-uuid',
  model_id: 'claude-opus-4-6',
  phase: '04',
  plan: '02'
});

// ... during execution ...

// Log a decision
tracer.logDecision(
  'implement auth',
  'use JWT',
  'simple, standard, secure',
  {
    confidence: 0.9,
    alternatives: [
      { option: 'sessions', rejected: 'CSRF vulnerable' }
    ]
  }
);

// Log a tool call
tracer.logToolCall('Read', { file: 'src/auth.ts' }, result, {
  latency_ms: 10
});

// Complete
const stats = tracer.complete();
```

---

## 2. CLI Analysis

```bash
# List recent runs
node get-shit-done/bin/trace-cli.js list --limit 10

# Analyze a run
node get-shit-done/bin/trace-cli.js analyze abc123-def4-5678

# See decisions
node get-shit-done/bin/trace-cli.js decisions abc123-def4-5678

# See tool calls
node get-shit-done/bin/trace-cli.js tools abc123-def4-5678

# Cost report (last 7 days)
node get-shit-done/bin/trace-cli.js cost --days 7

# Detect regressions
node get-shit-done/bin/trace-cli.js regressions --phase 04

# Export as markdown
node get-shit-done/bin/trace-cli.js export abc123-def4-5678 --format md
```

---

## 3. Handoff Between Agents

```javascript
const { generateHandover, generateContinuationPrompt } = require('./lib/handover-contract');

// Agent A creates handover
const handover = generateHandover({
  from_agent_id: agentA.id,
  from_agent_type: 'executor',
  model_id: 'claude-opus-4-6',
  run_id: traceRunId,
  step_id: lastStep,
  handoff_type: 'token_limit',
  goal: 'Complete auth middleware implementation',
  what_was_tried: [
    { attempt: 'add login endpoint', outcome: 'success' },
    { attempt: 'add refresh rotation', outcome: 'blocked', reason: 'missing utils' }
  ],
  state_snapshot: {
    position: 'Task 3 of 5 - Add token refresh',
    tasks: {
      completed: [{ task: 'Login endpoint', commit: 'abc123' }],
      current: { task: 'Token refresh', status: 'in_progress' },
      pending: ['Logout endpoint', 'Password reset']
    },
    files: [
      { path: 'src/auth/login.ts', hash: 'def456', status: 'created' }
    ],
    graph_context: {
      entry_points: ['loginHandler', 'generateToken'],
      files_modified: ['src/auth/login.ts'],
      method: 'magellan_reachable'
    }
  },
  next_actions: [
    {
      action: 'Query graph for token utils',
      command: 'query_graph',
      params: { entry_points: ['generateToken', 'verifyToken'] }
    },
    {
      action: 'Read refresh endpoint skeleton',
      command: 'read_files',
      params: { paths: ['src/auth/refresh.ts'] }
    },
    {
      action: 'Implement refresh logic',
      command: 'execute_task',
      params: { task_number: 3 }
    }
  ],
  risks: [
    { risk: 'Token rotation may break existing sessions', mitigation: 'Add version field to tokens' }
  ]
});

// Agent B receives handover and continues
// The JSON has everything needed - no parsing prose!
console.log(handover.next_actions); // ← Execute these deterministically

// Generate prompt for human display
console.log(generateContinuationPrompt(handover));
```

---

## 4. Run Analysis Output

```
## Run: abc123-de...

Agent: executor (claude-opus-4-6)
Phase: 04 Plan: 02
Status: completed
Started: 2026-02-27T10:00:00Z | Completed: 2026-02-27T10:15:00Z

### Summary
Duration: 900s | Steps: 47 | Tokens: 125,430 | Handoffs: 2 | Errors: 0

### Tool Calls (156)
  - Read: 67x
  - llmgrep: 34x
  - Write: 18x
  - Bash: 9x

### Decisions (23)
Avg Confidence: 85%
Low Confidence: 3 | High Confidence: 18

### Efficiency: 82/100 (B)

### Recommendations
  [HIGH] 3 low-confidence decisions - consider escalating
  [MEDIUM] High frequency of Read calls (67) - use graph queries
  [INFO] 2 handoffs - agent hitting token limits
```

---

## 5. Key Metrics

| Metric | Why It Matters |
|--------|----------------|
| **Median time-to-fix** | Speed of resolution |
| **Tool-call count per task** | Fewer = better efficiency |
| **Regression rate** | Repeating mistakes = bad |
| **Rerun reproducibility** | Same input = same output? |
| **Cost per completion** | Economic efficiency |
| **Decision confidence** | Low = escalation point |

---

## 6. Database Schema

```sql
-- Run metadata
trace_runs: run_id, agent_type, model_id, started_at, completed_at,
            total_steps, total_tokens_in, total_tokens_out, handoff_count, error_count

-- Append-only event log
trace_events: event_id, run_id, step_id, event_type, data,
              tokens_in, tokens_out, latency_ms, success, error_message

-- Decision records
trace_decisions: decision_id, run_id, step_id, intent, choice, why,
                 alternatives, confidence, sources_queried

-- Artifact index
trace_artifacts: artifact_id, run_id, step_id, artifact_type,
                 path, hash, size_bytes, reference, metadata
```

---

## 7. Files Reference

| File | Purpose |
|------|---------|
| `schemas/trace-v1.json` | Trace event schema |
| `schemas/handover-v1.json` | Handover contract schema |
| `lib/trace-database.js` | Trace DB functions |
| `lib/trace-logger.js` | **Main API for agents** |
| `lib/trace-analyzer.js` | Analysis functions |
| `lib/handover-contract.js` | Handover generation |
| `bin/trace-cli.js` | CLI tool |
| `STRUCTURED-HANDOVER.md` | Full documentation |

---

## 8. Porting to odincode

The trace system is **language-agnostic architecture**:

1. **Database**: SQLite with 4 tables (trace_runs, trace_events, trace_decisions, trace_artifacts)
2. **API**: Start run → Log events → Log decisions → Complete run
3. **Analysis**: Query traces, detect patterns, calculate efficiency

Key ports needed:
- [ ] TraceLogger class wrapper in your language
- [ ] SQLite migrations (same SQL)
- [ ] Handover contract JSON schema (same structure)
- [ ] CLI commands for analysis

The schema and contracts can be used as-is.
