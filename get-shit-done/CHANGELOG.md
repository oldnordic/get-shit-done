# Changelog

All notable changes to the Get Shit Done (GSD) system will be documented in this file.

## [Unreleased] - 2026-02-27

### Added - Structured Handover & Trace Logging System

This release adds complete trace logging infrastructure for agent handoffs, enabling:
- **Append-only audit trails** for every agent operation
- **Structured handover contracts** for agent-to-agent communication
- **Reproducible runs** with full event replay capability
- **Cost analysis** with true token tracking per outcome
- **Regression detection** by comparing decisions across runs

#### New Database Schema (v8)

Four new tables for complete traceability:

**`trace_runs`** - Run metadata and aggregate statistics
- `run_id`: Primary key UUID
- `parent_run_id`: Links to parent run (for handoff chains)
- `agent_type`, `agent_id`, `model_id`: Agent identification
- `phase`, `plan`: Planning context
- `started_at`, `completed_at`, `status`: Lifecycle tracking
- `total_steps`, `total_tokens_in/out`: Aggregate metrics
- `total_cost_usd`: Computed cost from actual usage
- `checkpoint_id`: Linked checkpoint for recovery
- `handoff_count`, `error_count`: Quality metrics

**`trace_events`** - Append-only event log
- `event_id`: Primary key
- `run_id`: Foreign key to trace_runs
- `step_id`, `parent_step_id`: Step hierarchy
- `event_type`: checkpoint, handoff, tool_call, error
- `data`: JSON payload with event details
- `tokens_in/out`, `latency_ms`: Performance metrics
- `success`, `error_message`: Outcome tracking

**`trace_decisions`** - Decision records with full audit trail
- `decision_id`: Primary key
- `run_id`: Foreign key to trace_runs
- `intent`: What the agent was trying to do
- `plan_step`: Which step this corresponds to
- `choice`: What option was selected
- `why`: Rationale for the choice
- `alternatives`: Options considered but not chosen
- `confidence`: Agent's confidence level (0-1)
- `sources_queried`: What data was consulted

**`trace_artifacts`** - Artifact index for reproducibility
- `artifact_id`: Primary key
- `run_id`: Foreign key to trace_runs
- `artifact_type`: file, diff, benchmark, citation
- `path`, `hash`, `size_bytes`: Artifact metadata
- `reference`: Link to external resource
- `metadata`: Additional context

#### New Modules

**`lib/trace-logger.js`** - Core trace logging API
```javascript
const { TraceLogger } = require('./trace-logger');

const trace = new TraceLogger(cwd, {
  run_id: 'uuid',
  agent_id: 'uuid',
  agent_type: 'gsd-executor',
  model_id: 'claude-opus-4-6',
  phase: '01',
  plan: '01'
});

// Log events
trace.logEvent('checkpoint', { checkpoint_id: '...', token_count: 12345 });
trace.logEvent('handoff', { reason: 'token_limit', checkpoint_id: '...' });

// Log decisions
trace.logDecision({
  intent: 'Select next task from plan',
  choice: 'Implement authentication',
  why: 'Highest priority, unblocks other tasks',
  alternatives: ['Setup database', 'Write tests'],
  confidence: 0.9
});

// Log artifacts
trace.logArtifact('file', 'src/auth.js', { hash: '...', size_bytes: 1234 });
trace.logArtifact('checkpoint', checkpointId, { token_count: 12345 });

// Complete run
trace.complete('completed', { error_count: 0, handoff_count: 2 });
```

**`lib/handover-contract.js`** - Structured handoff generation
```javascript
const { generateHandover } = require('./handover-contract');

const handover = generateHandover({
  from_agent_id: '...',
  from_agent_type: 'gsd-executor',
  model_id: 'claude-opus-4-6',
  run_id: '...',
  step_id: 5,
  handoff_type: 'token_limit',
  goal: 'Continue from checkpoint',
  what_was_tried: [
    { attempt: 'Batch execution', outcome: 'token_limit_reached', reason: '...' }
  ],
  state_snapshot: {
    position: 'Phase 01, Plan 01',
    tasks: { completed: [...], current: {...}, pending: [...] },
    files: [...],
    commits: [...],
    decisions: [...]
  },
  next_actions: [
    { action: 'resume_from_checkpoint', command: 'load_checkpoint', params: {...} }
  ]
});
```

**`lib/orchestrator.js`** - Queue-based handoff processing
- `enqueueHandoff()` - Queue handoff for processing
- `dequeueHandoff()` - Retrieve next pending handoff
- `selectSpecialist()` - Choose best agent for handoff type
- `completeHandoff()` - Mark handoff as processed
- Prioritization by handoff type (error > token_limit > task_complete)
- Max 5 generations per plan to prevent infinite loops

#### New CLI Commands

```bash
# Create a new trace run
gsd-tools trace create \
  --agent-id "$AGENT_ID" \
  --agent-type "gsd-executor" \
  --model "claude-opus-4-6" \
  --phase "01" \
  --plan "01" \
  --raw

# Complete a trace run
gsd-tools trace complete \
  --run-id "$RUN_ID" \
  --status "completed" \
  --error-count 0

# List trace runs
gsd-tools trace list \
  --phase "01" \
  --agent-type "gsd-executor" \
  --limit 10

# Analyze a trace run
gsd-tools trace analyze "$RUN_ID"
```

#### Modified Modules

**`lib/checkpoint-writer.js`**
- Added lazy-loaded TraceLogger integration
- When `run_id` is provided in checkpoint data:
  - Automatically logs checkpoint event
  - Creates checkpoint artifact
  - On token limit: generates handover contract and enqueues to orchestrator
- Backward compatible - trace logging only activates when run_id is provided

**`bin/gsd-tools.js`**
- Added `trace` command with subcommands: `create`, `complete`, `list`, `analyze`
- Returns JSON output with `--raw` flag for scripting

#### Workflow Updates

**`workflows/execute-plan.md`**
- Creates trace run in `init_agent_tracking` step
- Includes `run_id`, `model_id`, `step_id` in all checkpoint writes
- Completes trace run in `offer_next` step when plan finishes
- Counts errors from SUMMARY.md for trace completion

**`workflows/execute-phase.md`**
- Creates trace run for each spawned executor agent
- Includes trace context block in agent prompt with instructions
- Continuation agents continue same trace run with incremented step_id
- Handoff tracking across agent generations

#### Migration Notes

When upgrading to this version, the database schema will automatically migrate from v7 to v8:
- The four trace tables will be created
- Existing checkpoints are unaffected
- No data migration required (tables are independent)

#### Usage Examples

**Automatic trace creation in workflows:**
```bash
# workflows/execute-plan.md automatically creates trace runs
TRACE_RESULT=$(node /path/to/gsd-tools.js trace create \
  --agent-id "$AGENT_ID" \
  --agent-type "gsd-executor" \
  --model "$MODEL" \
  --phase "${PHASE_NUMBER}" \
  --plan "${PLAN_NUMBER}" --raw)
RUN_ID=$(echo "$TRACE_RESULT" | jq -r '.run_id')
export TRACE_RUN_ID="$RUN_ID"
```

**Trace-aware checkpoint writes:**
```javascript
const result = await writeCheckpoint(cwd, {
  agent_id: currentAgentId,
  run_id: traceRunId,  // Links checkpoint to trace run
  model_id: 'claude-opus-4-6',
  step_id: 5,
  // ... other fields
});
```

**Querying trace data:**
```sql
-- Find all handoffs for a run
SELECT * FROM trace_events WHERE run_id = ? AND event_type = 'handoff';

-- Get aggregate statistics
SELECT * FROM trace_runs WHERE phase = '01' ORDER BY started_at DESC;

-- Find high-confidence decisions
SELECT * FROM trace_decisions WHERE confidence > 0.8;
```

---

## [0.9.0] - Previous Release

### Added
- Thread support for multi-agent coordination
- Self-check verification for checkpoint claims
- Graph-based context boundary queries
- Entry points tracking for symbol navigation

---

## Format

This changelog follows the [Keep a Changelog](https://keepachangelog.com/en/1.0.0/) format:
- **Added** - New features
- **Changed** - Changes to existing functionality
- **Deprecated** - Soon-to-be removed features
- **Removed** - Removed features
- **Fixed** - Bug fixes
- **Security** - Security vulnerability fixes
