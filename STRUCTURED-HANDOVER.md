# Structured Handover: Why Vendors Avoid This

**Date:** 2026-02-27
**Status:** Design Document
**Related:** Conversation with ChatGPT about AI agent architecture

---

## The Problem

Current AI agent systems (including GSD) suffer from a fundamental flaw: **handoff is prose, not contract**.

### Symptoms

1. **Full markdown everywhere** - Subagents receive entire context as prose
2. **No audit trail** - Decisions, tool calls, and outcomes are lost in conversation
3. **Goldfish memory** - Each agent starts fresh, re-deriving plans, re-discovering context
4. **Context bloat** - 200K tokens consumed because agent must "remember" everything
5. **Deference and stubs** - Under pressure, agents start deferring or writing TODOs instead of completing work

### What Vendors Won't Tell You

> "Every decision recorded, every tool call reproducible, every failure attributable, every improvement measurable."

This makes it obvious that **more parameters ≠ more efficiency**. The system does the heavy lifting, not parameter count.

---

## The Solution: Structured Handover

### Core Principles

1. **JSON is truth, markdown is for humans** - Handover is a structured contract, not prose
2. **Append-only trace log** - Every decision, tool call, and outcome is recorded
3. **Queryable context** - Small models query graph DB, don't need full injection
4. **Deterministic next actions** - Continuation agent gets 1-3 specific actions to execute
5. **Replayable runs** - Full audit trail enables debugging and improvement

### Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    Small Orchestrator (1-3B)                   │
│                    - Selects tools                             │
│                    - Enforces schemas                          │
│                    - Writes trace + handover                   │
│                    - Decides next step                         │
└────────────────────────┬────────────────────────────────────────┘
                         │
                    Queries Graph
                         │
         ┌───────────────┴───────────────┐
         │     SQLiteGraph + Trace DB    │
         │  - Run history                │
         │  - Decision records           │
         │  - Tool call logs             │
         │  - Artifacts index            │
         └───────────────┬───────────────┘
                         │
         ┌───────────────┴────────────────┐
         │                                │
    ┌────▼─────┐                    ┌────▼─────┐
    │ Query    │                    │ Load     │
    │ Magellan │                    │ Handover │
    └────┬─────┘                    └────┬─────┘
         │                                │
         └───────────────┬────────────────┘
                         │
                    ┌────▼─────┐
                    │ Specialist│
                    │ Agent     │
                    │ (loaded   │
                    │  on       │
                    │  demand)  │
                    └───────────┘
```

---

## Schema Design

### 1. Trace Events (Append-Only)

```sql
CREATE TABLE trace_events (
  event_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  step_id INTEGER NOT NULL,
  timestamp TEXT NOT NULL,
  event_type TEXT NOT NULL,  -- decision, tool_call, handoff, completion, error
  data TEXT NOT NULL,        -- JSON payload
  tokens_in INTEGER,
  tokens_out INTEGER,
  latency_ms INTEGER,
  success INTEGER,
  error_message TEXT
);
```

**Why append-only?**
- Immutable audit trail
- Can replay any run from trace
- Detect regressions by comparing traces
- Measure true cost per outcome

### 2. Decision Records

```sql
CREATE TABLE trace_decisions (
  decision_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  step_id INTEGER NOT NULL,
  intent TEXT NOT NULL,        -- What was being attempted
  choice TEXT NOT NULL,        -- What was chosen
  why TEXT NOT NULL,           -- Rationale
  alternatives TEXT,           -- JSON array of rejected options
  confidence REAL,             -- 0-1 score
  sources_queried TEXT         -- External sources (Magellan, llmgrep)
);
```

**Why decisions matter:**
- Low confidence decisions = escalation points
- Alternatives rejected = won't retry same failures
- Sources queried = reproducible research

### 3. Artifact Index

```sql
CREATE TABLE trace_artifacts (
  artifact_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  step_id INTEGER NOT NULL,
  artifact_type TEXT NOT NULL,  -- file_created, file_modified, diff, benchmark
  path TEXT,
  hash TEXT,
  size_bytes INTEGER,
  reference TEXT                -- URL, citation
);
```

**Why artifacts matter:**
- Link outputs to decisions
- Diff-based change tracking
- Benchmark regression detection

### 4. Handover Contract

```json
{
  "handover_id": "uuid",
  "from_agent": { "agent_type", "model_id", "run_id", "step_id" },
  "handoff_type": "token_limit | checkpoint | approval | completion",
  "goal": "Current objective",
  "what_was_tried": [
    { "attempt": "...", "outcome": "success|failure", "reason": "..." }
  ],
  "state_snapshot": {
    "position": "Task 3 of 5",
    "tasks": { "completed": [...], "current": {...}, "pending": [...] },
    "files": [...],
    "commits": [...],
    "decisions": [...],
    "graph_context": {
      "entry_points": ["function_name"],
      "files_modified": ["path/to/file"],
      "method": "magellan_reachable | llmgrep_semantic"
    }
  },
  "next_actions": [
    { "action": "...", "command": "query_graph | read_files | execute_task", "params": {...} }
  ],
  "risks": [...],
  "unknowns": [...],
  "trace_refs": [{ "run_id", "step_start", "step_end" }]
}
```

**Key insight:** `next_actions` is 1-3 **deterministic** commands. Small model doesn't need to "think" - it executes.

---

## Integration with GSD

### Current GSD Handoff (Markdown)

```markdown
## HANDOFF

**Agent:** gsd-executor
**Checkpoint ID:** abc123...

### Work Summary
Completed checkpoint schema extension...

### Completed Tasks
| Task | Name | Commit |
...
```

**Problem:** Prose is not machine-readable. Continuation agent must parse markdown to extract state.

### New Structured Handoff (JSON + minimal MD)

```javascript
// handover.json (TRUTH)
{
  "handover_id": "uuid",
  "next_actions": [
    { "action": "Query graph for function context", "command": "query_graph", "params": {...} },
    { "action": "Read modified files", "command": "read_files", "params": {...} },
    { "action": "Continue task 3", "command": "execute_task", "params": {...} }
  ],
  "state_snapshot": { ... }
}

// handover.md (FOR HUMANS)
# Handover: Phase 04, Plan 02

**Position:** Task 3 of 5 - Implementing auth middleware
**Status:** Token limit reached, handing off for continuation

...
```

**Benefit:** Continuation agent reads JSON, gets exact state. Humans read MD for understanding.

---

## The "Dangerous" Workflow

Why this is "dangerous" to vendor narratives:

### 1. Orchestrator (1-3B, CPU)

```bash
# Runs on ollama/llama.cpp
MODEL=qwen-2.5-3b-instruct-q4

# Orchestrator loop:
while work_remaining:
    # Query graph for context (NOT full repo read)
    context = magellan reachable --db codegraph.db --symbol "$current_function"

    # Check decision history (don't repeat mistakes)
    decisions = sqlite trace.db "SELECT * FROM decisions WHERE run_id = ?"

    # Decide next action
    action = $MODEL --context "$context" --decisions "$decisions" --goal "$goal"

    # Execute and log
    result = execute "$action"
    log_event "$action" "$result"
```

**Cost:** ~$0 (runs locally on CPU)
**Speed:** Fast (small model inference)
**Quality:** High (grounded in graph, not hallucinating)

### 2. Specialist Models (loaded on demand)

```bash
# Load specialist only when needed
case "$action.type" in
    "code_gen")
        MODEL=deepseek-coder-6b-q4  # 6B code specialist
        ;;
    "refactor")
        MODEL=starcoder2-15b-q4     # 15B refactor specialist
        ;;
    "cfg_analysis")
        MODEL=sonnet-4.6            # For complex CFG only
        ;;
esac

# Execute with handover contract
handover = get_handover "$run_id"
result = $MODEL --handover "$handover"
```

**Cost:** Pay for specialist only when needed
**Speed:** Fast (specialized = faster convergence)
**Quality:** High (specialist better than generalist)

---

## Killer Metrics

### What to Track

Instead of "model score," track:

| Metric | Why It Matters |
|--------|----------------|
| Median time-to-fix | Speed of resolution |
| Tool-call count per task | Efficiency (fewer = better) |
| Regression rate | Quality (repeating mistakes = bad) |
| Rerun reproducibility | Determinism (same input = same output?) |
| Cost per completion | Economic efficiency |
| Decision confidence distribution | When to escalate |

### Example Report

```
## Run Analysis: Phase 04 - Auth Implementation

**Duration:** 47 minutes
**Total Cost:** $0.12 (vs $2.40 with GPT-4 continuous)
**Model Usage:**
  - Orchestrator (Qwen 2.5 3B): 89% of steps
  - Specialist (DeepSeek Coder 6B): 9% of steps
  - Escalation (Sonnet 4.6): 2% of steps (1 decision)

**Decisions:** 47 total
  - High confidence (>0.9): 38
  - Medium confidence (0.7-0.9): 7
  - Low confidence (<0.7): 2 (escalated to human)

**Tool Calls:** 156 total
  - Magellan queries: 67 (43%) - graph-based context
  - llmgrep search: 34 (22%) - semantic code search
  - Read: 28 (18%) - targeted file reads
  - Write/Edit: 18 (11%) - actual edits
  - Bash: 9 (6%) - commands

**Regression Detection:**
  - Repeated patterns: 3 (acceptable - similar tasks)
  - Repeated failures: 0 (no mistakes repeated)
  - Decision flip-flops: 0

**Verdict:** Small orchestrator + targeted specialists = 20x cost savings with same quality.
```

---

## Implementation Status

### Completed

- [x] `schemas/trace-v1.json` - Trace event schema
- [x] `schemas/handover-v1.json` - Handover contract schema
- [x] `lib/trace-database.js` - Trace logging implementation
- [x] `lib/handover-contract.js` - Handover generation/parsing
- [x] `lib/trace-logger.js` - TraceLogger wrapper API for agents
- [x] `lib/trace-analyzer.js` - Trace analysis (patterns, regressions, cost)
- [x] `bin/trace-cli.js` - CLI tool for trace queries
- [x] `lib/database.js` - Schema v8 migration added

### Usage Examples

```javascript
// In your agent code:
const { createTracer } = require('./lib/trace-logger');

const tracer = createTracer(process.cwd(), {
  agent_type: 'executor',
  agent_id: 'uuid',
  model_id: 'claude-opus-4-6',
  phase: '04',
  plan: '02'
});

// Log decisions with full audit trail
tracer.logDecision(
  'implement authentication',
  'use JWT with httpOnly cookies',
  'secure against XSS, industry standard',
  {
    alternatives: [
      { option: 'session cookies', rejected: 'vulnerable to CSRF' },
      { option: 'localStorage tokens', rejected: 'vulnerable to XSS' }
    ],
    confidence: 0.9,
    sources_queried: ['magella', 'llmgrep']
  }
);

// Log tool calls
tracer.logToolCall('Read', { file_path: 'src/auth.ts' }, result, {
  latency_ms: 12,
  tokens_in: 150,
  tokens_out: 500
});

// Complete and get stats
const stats = tracer.complete({ status: 'completed' });
console.log(`Efficiency: ${stats.efficiency.score}/100`);
```

```bash
# CLI tool for analysis
node get-shit-done/bin/trace-cli.js list --limit 10
node get-shit-done/bin/trace-cli.js analyze <run-id>
node get-shit-done/bin/trace-cli.js cost --days 7
node get-shit-done/bin/trace-cli.js regressions --phase 04
```

### In Progress

- [ ] Integrate trace logging into gsd-executor agent
- [ ] Add Magellan/llmgrep query hooks to agents
- [ ] Build orchestrator that runs on small models

### Future

- [ ] CPU-only orchestrator (ollama integration)
- [ ] Specialist model auto-selection
- [ ] Decision confidence-based escalation
- [ ] Trace replay debugging
- [ ] Cost optimization dashboard

---

## References

- Conversation with ChatGPT about structured handover (2026-02-27)
- GSD checkpoint system (`get-shit-done/schemas/checkpoint-v5.json`)
- SQLiteGraph pattern (`/home/feanor/Projects/CLAUDE.md`)
- Magellan call graph indexer (`cargo install magellan`)
- llmgrep semantic search (`cargo install llmgrep`)

---

## Quote

> "If you implement one thing first: mandatory subagent handover. Each subagent must output handover.json + handover.md (md is human, json is truth). Parent merges JSON into DB, and only then continues. That's exactly the 'vendors avoid it' part: once you have replayable runs + decision logs, the 'bigger model = better' marketing starts sweating."

— ChatGPT, 2026-02-27
