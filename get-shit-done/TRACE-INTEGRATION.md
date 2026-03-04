# Trace Logging Integration Summary

## Overview

The trace logging and orchestrator system is now fully integrated into the GSD workflow. When you execute GSD commands like `/gsd:execute-phase` or `/gsd:execute-plan`, the trace system automatically captures all agent operations for auditability, reproducibility, and cost analysis.

## How It Works

### 1. Trace Run Creation

When an agent is spawned, a trace run is automatically created:

```bash
# From execute-plan.md or execute-phase.md
AGENT_ID=$(node -e "console.log(require('crypto').randomUUID())")
TRACE_RESULT=$(node /home/feanor/.claude/get-shit-done/bin/gsd-tools.js trace create \
  --agent-id "$AGENT_ID" \
  --agent-type "gsd-executor" \
  --model "$MODEL" \
  --phase "${PHASE_NUMBER}" \
  --plan "${PLAN_NUMBER}" --raw)
RUN_ID=$(echo "$TRACE_RESULT" | jq -r '.run_id')
export TRACE_RUN_ID="$RUN_ID"
```

### 2. Checkpoint Writes Are Traced

When an agent writes a checkpoint with `run_id` included, the following happens automatically:

```javascript
const result = await writeCheckpoint(cwd, {
  agent_id: currentAgentId,
  run_id: traceRunId,  // Links checkpoint to trace run
  model_id: 'claude-opus-4-6',
  step_id: 5,
  work_summary: '...',
  pending_tasks: [...],
  context_for_resume: {...}
});
```

**Automatic side effects:**
1. `trace.logEvent('checkpoint', ...)` - Event logged to `trace_events` table
2. `trace.logArtifact('checkpoint', ...)` - Artifact indexed in `trace_artifacts` table
3. If token limit reached: Handover contract generated and enqueued to orchestrator

### 3. Handoff Processing

When token limit is reached (or other handoff condition):

```javascript
// Handover contract generated
const handover = generateHandover({
  from_agent_id: checkpointData.agent_id,
  from_agent_type: checkpointData.agent_type,
  run_id: checkpointData.run_id,
  step_id: checkpointData.step_id,
  handoff_type: 'token_limit',
  goal: checkpointData.work_summary,
  what_was_tried: [...],
  state_snapshot: {...},
  next_actions: [...]
});

// Enqueued for orchestrator processing
enqueueHandoff(cwd, handover);
```

The orchestrator:
- Queues handoffs by priority (error > token_limit > task_complete)
- Tracks generation count (max 5 per plan to prevent infinite loops)
- Selects specialist agent for handoff type

### 4. Continuation Agents

When a new agent continues from a checkpoint:
- Same `run_id` is used (continues the trace run)
- `step_id` is incremented
- Agent prompt includes trace context with explicit instructions

```bash
# In agent prompt for continuation agent
<trace_context>
**Agent ID:** {AGENT_ID}
**Trace Run ID:** {RUN_ID}
**Model:** {executor_model}
**IMPORTANT:** Include `run_id: "{RUN_ID}"` in ALL checkpoint writes.
</trace_context>

### 5. Trace Completion

When the plan finishes successfully:

```bash
# From execute-plan.md offer_next step
node /home/feanor/.claude/get-shit-done/bin/gsd-tools.js trace complete \
  --run-id "$TRACE_RUN_ID" \
  --status "completed" \
  --error-count "$ERROR_COUNT" --raw
```

## Database Tables

### trace_runs
Run-level metadata and aggregates:
- Run identification (`run_id`, `agent_id`, `model_id`, `phase`, `plan`)
- Lifecycle (`started_at`, `completed_at`, `status`)
- Aggregates (`total_steps`, `total_tokens_in/out`, `total_cost_usd`)
- Quality metrics (`handoff_count`, `error_count`)

### trace_events
Append-only event log:
- Checkpoint writes (`checkpoint_id`, `token_count`, `files_modified_count`)
- Handoffs (`reason`, `checkpoint_id`)
- Tool calls (`tool_name`, `parameters`, `result`)
- Errors (`error_message`, `stack_trace`)

### trace_decisions
Decision records with rationale:
- Intent (what was being decided)
- Choice (what was selected)
- Why (rationale)
- Alternatives (options not chosen)
- Confidence (0-1)

### trace_artifacts
Artifact index for reproducibility:
- Files (`path`, `hash`, `size_bytes`)
- Checkpoints (`checkpoint_id`, `token_count`)
- Benchmarks (`name`, `score`, `metadata`)
- Citations (`reference`, `context`)

## CLI Commands

```bash
# Create a new trace run
gsd-tools trace create \
  --agent-id "$AGENT_ID" \
  --agent-type "gsd-executor" \
  --model "claude-opus-4-6" \
  --phase "01" \
  --plan "01" \
  --parent-run-id "$PARENT_RUN_ID"  # Optional, for chained runs
  --raw

# Complete a trace run
gsd-tools trace complete \
  --run-id "$RUN_ID" \
  --status "completed"  # or "failed", "cancelled"
  --error-count 0
  --raw

# List trace runs
gsd-tools trace list \
  --phase "01" \
  --agent-type "gsd-executor" \
  --status "running"  # Optional filter
  --limit 10

# Analyze a trace run
gsd-tools trace analyze "$RUN_ID"
```

## Integration Points

| File | Integration Point |
|------|-------------------|
| `lib/checkpoint-writer.js` | Trace logging on checkpoint write (when run_id provided) |
| `lib/trace-logger.js` | Core trace API (logEvent, logDecision, logArtifact, complete) |
| `lib/handover-contract.js` | Handover contract generation for orchestrator |
| `lib/orchestrator.js` | Queue-based handoff processing |
| `bin/gsd-tools.js` | CLI commands for trace operations |
| `workflows/execute-plan.md` | Trace run lifecycle (create, checkpoint, complete) |
| `workflows/execute-phase.md` | Trace context for spawned agents |

## Backward Compatibility

The trace system is **completely optional**:
- Existing code that doesn't provide `run_id` continues to work unchanged
- TraceLogger is lazy-loaded (only activated when needed)
- No changes to existing checkpoint schema (new fields are nullable)

## Query Examples

```sql
-- Find all runs for a phase
SELECT * FROM trace_runs WHERE phase = '01' ORDER BY started_at DESC;

-- Get all events for a run
SELECT * FROM trace_events WHERE run_id = ? ORDER BY step_id;

-- Find high-cost runs
SELECT run_id, agent_type, total_cost_usd
FROM trace_runs
WHERE total_cost_usd > 1.0
ORDER BY total_cost_usd DESC;

-- Find all handoffs in a run
SELECT * FROM trace_events
WHERE run_id = ? AND event_type = 'handoff';

-- Get all artifacts (files modified)
SELECT artifact_type, path, hash
FROM trace_artifacts
WHERE run_id = ? AND artifact_type = 'file';

-- Compare decisions across runs
SELECT run_id, intent, choice, confidence
FROM trace_decisions
WHERE intent LIKE '%authentication%'
ORDER BY confidence DESC;
```

## Files Added/Modified

### New Files
- `lib/trace-logger.js` - Core trace API
- `lib/handover-contract.js` - Handover contract generation
- `lib/orchestrator.js` - Queue-based handoff processing
- `CHANGELOG.md` - Version history

### Modified Files
- `lib/checkpoint-writer.js` - Added trace integration
- `bin/gsd-tools.js` - Added trace CLI commands
- `lib/database.js` - Added v8 schema (trace tables)
- `workflows/execute-plan.md` - Added trace lifecycle
- `workflows/execute-phase.md` - Added trace context for agents

### Schema Changes
- `trace_runs` table - Run metadata
- `trace_events` table - Event log
- `trace_decisions` table - Decision records
- `trace_artifacts` table - Artifact index
- Database schema version: 8

## Next Steps

The trace system is fully integrated. Future enhancements could include:
- Web UI for viewing traces
- Cost analytics dashboard
- Regression detection (comparing decisions across runs)
- Trace replay for debugging
- Export traces for sharing
