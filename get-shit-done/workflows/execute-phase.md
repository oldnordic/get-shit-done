<purpose>
Execute all plans in a phase using wave-based parallel execution. Orchestrator stays lean — delegates plan execution to subagents.
</purpose>

<core_principle>
Orchestrator coordinates, not executes. Each subagent loads the full execute-plan context. Orchestrator: discover plans → analyze deps → group waves → spawn agents → handle checkpoints → collect results.
</core_principle>

<required_reading>
Read STATE.md before any operation to load project context.
@/home/feanor/.claude/get-shit-done/references/code-graph-workflow.md
</required_reading>

<process>

<step name="initialize" priority="first">
Load all context in one call:

```bash
INIT=$(node /home/feanor/.claude/get-shit-done/bin/gsd-tools.js init execute-phase "${PHASE_ARG}")
```

Parse JSON for: `executor_model`, `verifier_model`, `commit_docs`, `parallelization`, `branching_strategy`, `branch_name`, `phase_found`, `phase_dir`, `phase_number`, `phase_name`, `phase_slug`, `plans`, `incomplete_plans`, `plan_count`, `incomplete_count`, `state_exists`, `roadmap_exists`.

**If `phase_found` is false:** Error — phase directory not found.
**If `plan_count` is 0:** Error — no plans found in phase.
**If `state_exists` is false but `.planning/` exists:** Offer reconstruct or continue.

When `parallelization` is false, plans within a wave execute sequentially.
</step>

<step name="handle_branching">
Check `branching_strategy` from init:

**"none":** Skip, continue on current branch.

**"phase" or "milestone":** Use pre-computed `branch_name` from init:
```bash
git checkout -b "$BRANCH_NAME" 2>/dev/null || git checkout "$BRANCH_NAME"
```

All subsequent commits go to this branch. User handles merging.
</step>

<step name="validate_phase">
From init JSON: `phase_dir`, `plan_count`, `incomplete_count`.

Report: "Found {plan_count} plans in {phase_dir} ({incomplete_count} incomplete)"
</step>

<step name="discover_and_group_plans">
Load plan inventory with wave grouping in one call:

```bash
PLAN_INDEX=$(node /home/feanor/.claude/get-shit-done/bin/gsd-tools.js phase-plan-index "${PHASE_NUMBER}")
```

Parse JSON for: `phase`, `plans[]` (each with `id`, `wave`, `autonomous`, `objective`, `files_modified`, `task_count`, `has_summary`), `waves` (map of wave number → plan IDs), `incomplete`, `has_checkpoints`.

**Filtering:** Skip plans where `has_summary: true`. If `--gaps-only`: also skip non-gap_closure plans. If all filtered: "No matching incomplete plans" → exit.

Report:
```
## Execution Plan

**Phase {X}: {Name}** — {total_plans} plans across {wave_count} waves

| Wave | Plans | What it builds |
|------|-------|----------------|
| 1 | 01-01, 01-02 | {from plan objectives, 3-8 words} |
| 2 | 01-03 | ... |
```
</step>

<step name="execute_waves">
Execute each wave in sequence. Within a wave: parallel if `PARALLELIZATION=true`, sequential if `false`.

**For each wave:**

1. **Describe what's being built (BEFORE spawning):**

   Read each plan's `<objective>`. Extract what's being built and why.

   ```
   ---
   ## Wave {N}

   **{Plan ID}: {Plan Name}**
   {2-3 sentences: what this builds, technical approach, why it matters}

   Spawning {count} agent(s)...
   ---
   ```

   - Bad: "Executing terrain generation plan"
   - Good: "Procedural terrain generator using Perlin noise — creates height maps, biome zones, and collision meshes. Required before vehicle physics can interact with ground."

2. **Spawn executor agents:**

   Pass paths only — executors read files themselves with their fresh 200k context.
   This keeps orchestrator context lean (~10-15%).

   ```
   Task(
     subagent_type="gsd-executor",
     model="{executor_model}",
     prompt="
       <objective>
       Execute plan {plan_number} of phase {phase_number}-{phase_name}.
       Commit each task atomically. Create SUMMARY.md. Update STATE.md.
       </objective>

       <execution_context>
       @/home/feanor/.claude/get-shit-done/workflows/execute-plan.md
       @/home/feanor/.claude/get-shit-done/templates/summary.md
       @/home/feanor/.claude/get-shit-done/references/checkpoints.md
       @/home/feanor/.claude/get-shit-done/references/tdd.md
       </execution_context>

       <files_to_read>
       Read these files at execution start using the Read tool:
       - Plan: {phase_dir}/{plan_file}
       - State: .planning/STATE.md
       - Config: .planning/config.json (if exists)
       </files_to_read>

       <success_criteria>
       - [ ] All tasks executed
       - [ ] Each task committed individually
       - [ ] SUMMARY.md created in plan directory
       - [ ] STATE.md updated with position and decisions
       </success_criteria>
     "
   )
   ```

3. **Wait for all agents in wave to complete.**

4. **Detect HANDOFF signals from agent responses:**

   After agent tasks complete, check each response for `## HANDOFF` header. This indicates the agent hit token limits and wrote a checkpoint for continuation.

   ```javascript
   // In orchestrator implementation after Task() returns
   const { parseHandoffSignal } = require('../get-shit-done/lib/handoff-signaler');

   function detectHandoff(agentResponse) {
     if (!agentResponse || typeof agentResponse !== 'string') {
       return null;
     }

     // Check for HANDOFF header
     if (!agentResponse.includes('## HANDOFF')) {
       return null;
     }

     // Parse using existing function from handoff-signaler.js
     const handoff = parseHandoffSignal(agentResponse);

     if (!handoff) {
       console.error('[orchestrator] HANDOFF signal detected but parsing failed');
       return null;
     }

     return handoff;
   }
   ```

   **For each agent response:**

   1. Check for `## HANDOFF` header in the response text
   2. If found, call `parseHandoffSignal()` to extract structured data
   3. Extract from parsed handoff:
      - `agentType`: Type of agent that handed off (e.g., "gsd-executor")
      - `checkpointId`: UUID of checkpoint written to database
      - `workSummary`: Summary of completed work
      - `completedTasks`: Table of tasks completed with commits
      - `currentTask`: Current task that was in progress
      - `pendingTasks`: List of remaining task descriptions
      - `contextForResume`: JSON object with resume context
      - `decisionsMade`: Decisions made during this batch
      - `filesModified`: Files modified in this batch
   4. Store handoff data for continuation spawning (see plan 04-02)
   5. Log errors if parsing fails but continue normal completion flow

   **Important:** Detection happens AFTER agent task completion, not during. The agent's full response is available for parsing.

   **If HANDOFF detected:** Continue to step 5 for spot-checks, then handoff handling will occur (deferred to plan 04-02: continuation agent spawning).

5. **Report completion — spot-check claims first:**

   For each SUMMARY.md:
   - Verify first 2 files from `key-files.created` exist on disk
   - Check `git log --oneline --all --grep="{phase}-{plan}"` returns ≥1 commit
   - Check for `## Self-Check: FAILED` marker

   If ANY spot-check fails: report which plan failed, route to failure handler — ask "Retry plan?" or "Continue with remaining waves?"

   If pass:
   ```
   ---
   ## Wave {N} Complete

   **{Plan ID}: {Plan Name}**
   {What was built — from SUMMARY.md}
   {Notable deviations, if any}

   {If more waves: what this enables for next wave}
   ---
   ```

   - Bad: "Wave 2 complete. Proceeding to Wave 3."
   - Good: "Terrain system complete — 3 biome types, height-based texturing, physics collision meshes. Vehicle physics (Wave 3) can now reference ground surfaces."

6. **Handle failures:**

   **Known Claude Code bug (classifyHandoffIfNeeded):** If an agent reports "failed" with error containing `classifyHandoffIfNeeded is not defined`, this is a Claude Code runtime bug — not a GSD or agent issue. The error fires in the completion handler AFTER all tool calls finish. In this case: run the same spot-checks as step 4 (SUMMARY.md exists, git commits present, no Self-Check: FAILED). If spot-checks PASS → treat as **successful**. If spot-checks FAIL → treat as real failure below.

   For real failures: report which plan failed → ask "Continue?" or "Stop?" → if continue, dependent plans may also fail. If stop, partial completion report.

7. **Execute checkpoint plans between waves** — see `<checkpoint_handling>`.

8. **Proceed to next wave.**
</step>

<step name="checkpoint_handling">
Plans with `autonomous: false` require user interaction.

**Flow:**

1. Spawn agent for checkpoint plan
2. Agent runs until checkpoint task or auth gate → returns structured state
3. Agent return includes: completed tasks table, current task + blocker, checkpoint type/details, what's awaited
4. **Present to user:**
   ```
   ## Checkpoint: [Type]

   **Plan:** 03-03 Dashboard Layout
   **Progress:** 2/3 tasks complete

   [Checkpoint Details from agent return]
   [Awaiting section from agent return]
   ```
5. User responds: "approved"/"done" | issue description | decision selection
6. **Spawn continuation agent (NOT resume)** using continuation-prompt.md template:
   - `{completed_tasks_table}`: From checkpoint return
   - `{resume_task_number}` + `{resume_task_name}`: Current task
   - `{user_response}`: What user provided
   - `{resume_instructions}`: Based on checkpoint type
7. Continuation agent verifies previous commits, continues from resume point
8. Repeat until plan completes or user stops

**Why fresh agent, not resume:** Resume relies on internal serialization that breaks with parallel tool calls. Fresh agents with explicit state are more reliable.

**Checkpoints in parallel waves:** Agent pauses and returns while other parallel agents may complete. Present checkpoint, spawn continuation, wait for all before next wave.
</step>

<step name="batch_checkpoint_handling">
**Context-aware batch checkpoints:** When an agent self-monitors and reaches ~50% context:

**Detection:** Agent returns with checkpoint message:
```
📋 Batch Checkpoint: {plan} - tasks {completed} done, next is {current}

Completed tasks: {task_list}
Commits: {commit_hashes}

Next agent should resume from task {current}
```

**Handling:**

1. **Acknowledge batch completion:**
   ```
   ---
   ## Batch Handoff: {plan}

   Completed {N} tasks in this batch:
   - Task 1: {description}
   - Task 2: {description}
   ...

   Checkpoint created. Spawning fresh agent to continue from task {current}.
   ---
   ```

2. **List existing checkpoints** (for debugging):
   ```bash
   node /home/feanor/.claude/get-shit-done/bin/gsd-tools.js checkpoint list --phase "{phase_number}"
   ```

3. **Spawn continuation agent** with checkpoint context:
   ```
   Task(
     subagent_type="gsd-executor",
     model="{executor_model}",
     prompt="
       <objective>
       Resume execution of {plan_number} from task {current_task}.
       Previous batch completed {completed_count} tasks.
       </objective>

       <execution_context>
       @/home/feanor/.claude/get-shit-done/workflows/execute-plan.md
       </execution_context>

       <checkpoint_data>
       Load checkpoint: node /home/feanor/.claude/get-shit-done/bin/gsd-tools.js checkpoint load --plan \"{plan_path}\"
       </checkpoint_data>

       <graph_boundary>
       Query graph boundary: node /home/feanor/.claude/get-shit-done/bin/gsd-tools.js graph boundary \"{checkpoint_id}\"
       Read the returned files_to_read list for precise context.
       </graph_boundary>

       <files_to_read>
       - Graph boundary result (files_to_read from graph boundary command)
       - Plan: {phase_dir}/{plan_file}
       - State: .planning/STATE.md
       - Config: .planning/config.json (if exists)
       </files_to_read>

       <resume_instructions>
       1. **First: Query graph boundary and read files_to_read** - this is your precise context
       2. Load checkpoint data (completed_tasks, current_task, commits)
       3. Skip tasks in completed_tasks list
       4. Start execution from current_task
       5. Track NEW commits separately from checkpoint commits
       6. Apply same context batching rules (~50% threshold)
       </resume_instructions>

       <success_criteria>
       - [ ] Resume from checkpoint and continue execution
       - [ ] Complete remaining tasks or hit next 50% threshold
       - [ ] If threshold hit, create new checkpoint
       - [ ] If all tasks done, create SUMMARY.md
       </success_criteria>
     "
   )
   ```

4. **After all batches complete** (SUMMARY.md exists):
   ```bash
   # Clear checkpoint (archives to .checkpoints/archive/)
   node /home/feanor/.claude/get-shit-done/bin/gsd-tools.js checkpoint clear \
       --plan "{plan_path}"
   ```

**Benefits:**
- Each agent works with fresh context
- No context degradation across long-running plans
- Checkpoints enable clean recovery from interruption
</step>

<step name="aggregate_results">
After all waves:

```markdown
## Phase {X}: {Name} Execution Complete

**Waves:** {N} | **Plans:** {M}/{total} complete

| Wave | Plans | Status |
|------|-------|--------|
| 1 | plan-01, plan-02 | ✓ Complete |
| CP | plan-03 | ✓ Verified |
| 2 | plan-04 | ✓ Complete |

### Plan Details
1. **03-01**: [one-liner from SUMMARY.md]
2. **03-02**: [one-liner from SUMMARY.md]

### Issues Encountered
[Aggregate from SUMMARYs, or "None"]
```
</step>

<step name="verify_phase_goal">
Verify phase achieved its GOAL, not just completed tasks.

```
Task(
  prompt="Verify phase {phase_number} goal achievement.
Phase directory: {phase_dir}
Phase goal: {goal from ROADMAP.md}
Check must_haves against actual codebase. Create VERIFICATION.md.",
  subagent_type="gsd-verifier",
  model="{verifier_model}"
)
```

Read status:
```bash
grep "^status:" "$PHASE_DIR"/*-VERIFICATION.md | cut -d: -f2 | tr -d ' '
```

| Status | Action |
|--------|--------|
| `passed` | → update_roadmap |
| `human_needed` | Present items for human testing, get approval or feedback |
| `gaps_found` | Present gap summary, offer `/gsd:plan-phase {phase} --gaps` |

**If human_needed:**
```
## ✓ Phase {X}: {Name} — Human Verification Required

All automated checks passed. {N} items need human testing:

{From VERIFICATION.md human_verification section}

"approved" → continue | Report issues → gap closure
```

**If gaps_found:**
```
## ⚠ Phase {X}: {Name} — Gaps Found

**Score:** {N}/{M} must-haves verified
**Report:** {phase_dir}/{phase}-VERIFICATION.md

### What's Missing
{Gap summaries from VERIFICATION.md}

---
## ▶ Next Up

`/gsd:plan-phase {X} --gaps`

<sub>`/clear` first → fresh context window</sub>

Also: `cat {phase_dir}/{phase}-VERIFICATION.md` — full report
Also: `/gsd:verify-work {X}` — manual testing first
```

Gap closure cycle: `/gsd:plan-phase {X} --gaps` reads VERIFICATION.md → creates gap plans with `gap_closure: true` → user runs `/gsd:execute-phase {X} --gaps-only` → verifier re-runs.
</step>

<step name="update_roadmap">
Mark phase complete in ROADMAP.md (date, status).

```bash
node /home/feanor/.claude/get-shit-done/bin/gsd-tools.js commit "docs(phase-{X}): complete phase execution" --files .planning/ROADMAP.md .planning/STATE.md .planning/phases/{phase_dir}/*-VERIFICATION.md .planning/REQUIREMENTS.md
```
</step>

<step name="offer_next">

**If more phases:**
```
## Next Up

**Phase {X+1}: {Name}** — {Goal}

`/gsd:plan-phase {X+1}`

<sub>`/clear` first for fresh context</sub>
```

**If milestone complete:**
```
MILESTONE COMPLETE!

All {N} phases executed.

`/gsd:complete-milestone`
```
</step>

</process>

<context_efficiency>
Orchestrator: ~10-15% context. Subagents: fresh 200k each. No polling (Task blocks). No context bleed.

**Context Batching:** Long-running plans use checkpoint system at ~50% context. Each batch spawns fresh agent with checkpoint data. Total tokens used is lower than single agent running to 100% context.

**Handoff Loop Token Management:** When agents hit ~50% context, they write checkpoint and return HANDOFF signal. Orchestrator parses signal, spawns fresh continuation agent with checkpoint context via --resume-checkpoint flag. Each handoff generation gets fresh 200K context. Max 5 generations prevents infinite loops.

</context_efficiency>

<handoff_flow>

## HANDOFF Flow Documentation

The HANDOFF flow enables agents to transparently continue work across token budget boundaries by spawning fresh continuation agents with checkpoint context.

### Complete Flow with Examples

**Step 1: Agent detects token limit**
```javascript
// Agent monitors context usage during execution
const { shouldCheckpoint } = require('/home/feanor/Projects/get-shit-done/get-shit-done/lib/token-counter');

const currentTokens = estimateContextUsage();
const { shouldCheckpoint: shouldHandoff } = shouldCheckpoint(currentTokens);

if (shouldHandoff) {
  // Time to handoff - write checkpoint and return HANDOFF signal
  await writeCheckpointAndHandoff();
  return;
}
```

**Step 2: Agent writes checkpoint via checkpoint_writer**
```javascript
const { writeCheckpoint } = require('/home/feanor/Projects/get-shit-done/get-shit-done/lib/checkpoint-writer');

const result = await writeCheckpoint(process.cwd(), {
  agent_id: currentAgentId,
  agent_type: 'gsd-executor',
  phase: '04',
  plan: '04',
  work_summary: 'Completed HANDOFF return instructions documentation',
  pending_tasks: ['Add handoff flow documentation', 'Add troubleshooting section'],
  context_for_resume: {
    phase: '04',
    plan: '04',
    current_task: 2,
    completed_tasks: [1],
    commits: ['ec3ea42']
  },
  decisions_made: ['Add <handoff_return> section to execute-plan.md'],
  files_modified: ['get-shit-done/workflows/execute-plan.md']
});
// Returns: { checkpoint_id: 'uuid...', token_count: 42000, should_handoff: true }
```

**Step 3: Agent returns HANDOFF signal via handoff_signaler**
```javascript
const { generateHandoffSignal } = require('/home/feanor/Projects/get-shit-done/get-shit-done/lib/handoff-signaler');

const handoffSignal = generateHandoffSignal({
  agentType: 'gsd-executor',
  checkpointId: result.checkpoint_id,
  workSummary: 'Completed HANDOFF return instructions documentation',
  completedTasks: [
    { description: 'Add HANDOFF return instructions', commit: 'ec3ea42' }
  ],
  currentTask: { plan: '04', task: 2, status: 'pending' },
  pendingTasks: ['Add handoff flow documentation', 'Add troubleshooting section'],
  contextForResume: {
    phase: '04',
    plan: '04',
    current_task: 2,
    completed_tasks: [1],
    commits: ['ec3ea42']
  },
  decisionsMade: ['Add <handoff_return> section to execute-plan.md'],
  filesModified: ['get-shit-done/workflows/execute-plan.md']
});
// Returns formatted markdown with ## HANDOFF header
```

**Step 4: Orchestrator detects and parses HANDOFF**
```javascript
// In execute-phase.md orchestrator workflow
const { parseHandoffSignal } = require('/home/feanor/Projects/get-shit-done/get-shit-done/lib/handoff-signaler');

const agentResponse = await agentTask; // Wait for agent completion

if (agentResponse && agentResponse.includes('## HANDOFF')) {
  const handoff = parseHandoffSignal(agentResponse);
  if (!handoff) {
    console.error('[orchestrator] HANDOFF signal detected but parsing failed');
    return null;
  }
  // handoff contains: { agentType, checkpointId, workSummary, ... }
  return handoff;
}
```

**Step 5: Orchestrator spawns continuation with --resume-checkpoint**
```bash
# Load checkpoint context via init command
INIT=$(node /home/feanor/.claude/get-shit-done/bin/gsd-tools.js init execute-phase "04" \
  --resume-checkpoint "${checkpointId}" --include state)

# Parse checkpoint_data from JSON
CHECKPOINT_DATA=$(echo "$INIT" | jq -r '.checkpoint_data')
```

```javascript
// Spawn fresh agent with continuation prompt
Task(
  subagent_type="gsd-executor",
  model=executor_model,
  prompt=generateContinuationPrompt(handoff)
)
```

**Step 6: Continuation agent loads checkpoint and resumes**
```javascript
// Continuation agent loads checkpoint
const checkpointData = loadCheckpoint(checkpointId);

// Skips completed tasks, starts from current_task
const { current_task, completed_tasks, commits } = checkpointData;

// Continues execution with fresh 200K context
// Applies same deviation rules
// Writes next checkpoint when approaching 50% context again
```

### Generation Tracking and Limits

To prevent infinite handoff loops, track generations:

| Agent Type | Max Generations | Rationale |
|------------|----------------|-----------|
| Executor (gsd-executor) | 5 | Long-running plans may need multiple handoffs |
| Planner (gsd-planner) | 3 | Planning is less token-intensive |
| Researcher (gsd-phase-researcher) | 3 | Research documents are concise |
| Verifier (gsd-verifier) | 2 | Verification is focused |

**Implementation:**
```javascript
// In orchestrator state tracking
const handoffGenerations = new Map(); // checkpointId -> generation count

function canContinueHandoff(checkpointId) {
  const generation = handoffGenerations.get(checkpointId) || 0;
  const maxGenerations = getMaxGenerations(agentType);
  return generation < maxGenerations;
}

function incrementHandoffGeneration(checkpointId) {
  const current = handoffGenerations.get(checkpointId) || 0;
  handoffGenerations.set(checkpointId, current + 1);
}
```

### Troubleshooting

**Problem: Agent not returning HANDOFF before token limit**

Symptoms:
- Agent hits 200K context and crashes
- No HANDOFF signal in agent response
- Continuation never spawned

Solutions:
1. Verify agent is calling `shouldCheckpoint()` before expensive operations
2. Check CHECKPOINT_THRESHOLD (85K) is configured correctly in token-counter.js
3. Ensure agent has access to checkpoint-writer and handoff-signaler modules
4. Review agent execution context for token budget monitoring code

Verification:
```bash
# Check if checkpoint was written
node /home/feanor/.claude/get-shit-done/bin/gsd-tools.js checkpoint list --agent "$AGENT_ID"

# Check for HANDOFF header in agent response logs
grep "## HANDOFF" /path/to/agent/logs
```

**Problem: Orchestrator not detecting HANDOFF signal**

Symptoms:
- Agent returns HANDOFF but orchestrator continues normally
- No continuation agent spawned
- Work appears incomplete

Solutions:
1. Verify orchestrator checks for `## HANDOFF` header after agent completion
2. Confirm `parseHandoffSignal()` is called on agent response
3. Check for errors in orchestrator logs related to handoff parsing
4. Ensure HANDOFF signal format matches expected structure

Verification:
```javascript
// Test parseHandoffSignal with sample signal
const { parseHandoffSignal } = require('/home/feanor/Projects/get-shit-done/get-shit-done/lib/handoff-signaler');
const sampleSignal = `## HANDOFF\n\n**Agent:** gsd-executor\n**Checkpoint ID:** test-uuid\n...`;
const parsed = parseHandoffSignal(sampleSignal);
console.log(parsed); // Should return object with agentType, checkpointId, etc.
```

**Problem: Continuation agent failing to load checkpoint**

Symptoms:
- Continuation agent spawned but reports "checkpoint not found"
- Agent cannot resume from previous state
- Work repeats from beginning

Solutions:
1. Verify checkpoint_id exists in database before spawning continuation
2. Check `--resume-checkpoint` flag is passed to init command
3. Ensure checkpoint_data is included in init JSON response
4. Validate database connection and agent_handoffs table exists

Verification:
```bash
# Load checkpoint directly
node /home/feanor/.claude/get-shit-done/bin/gsd-tools.js checkpoint load \
  --checkpoint-id "$CHECKPOINT_ID"

# Verify checkpoint in database
node -e "
const db = require('/home/feanor/Projects/get-shit-done/get-shit-done/lib/database').initDatabase(process.cwd());
const row = db.prepare('SELECT * FROM agent_handoffs WHERE checkpoint_id = ?').get('$CHECKPOINT_ID');
console.log(row || 'Not found');
"
```

**Problem: Infinite handoff loops**

Symptoms:
- Agent hands off, continuation immediately hands off again
- Multiple spawns within seconds
- Token waste without progress

Solutions:
1. Implement generation tracking (see above)
2. Stop after max generations (5 for executors, 3 for planners)
3. Require user approval for continued handoffs beyond limit
4. Check if checkpoint token_count already exceeds threshold

Verification:
```bash
# Check handoff generation count
node -e "
const generations = ${HANDOFF_GENERATIONS};
const checkpointId = '$CHECKPOINT_ID';
const count = generations.get(checkpointId) || 0;
console.log(\`Generation: \${count}/Max: 5\`);
if (count >= 5) console.error('Max generations exceeded!');
"
```

**Problem: Lost context across handoff**

Symptoms:
- Continuation agent asks questions already answered
- Work repeats instead of continuing
- Decisions from previous batch lost

Solutions:
1. Ensure checkpoint includes all context_for_resume fields
2. Verify continuation prompt includes checkpoint data
3. Check that decisions_made and files_modified are preserved
4. Confirm agent loads checkpoint before resuming work

Verification:
```javascript
// Verify checkpoint context completeness
const checkpoint = await loadCheckpoint(checkpointId);
const requiredFields = ['work_summary', 'pending_tasks', 'context_for_resume', 'decisions_made', 'files_modified'];
const missing = requiredFields.filter(field => !checkpoint[field]);
if (missing.length > 0) {
  console.error('Missing checkpoint fields:', missing);
}
```

</handoff_flow>

<checkpoint_verification>

## Checkpoint Verification on Resume

When loading a checkpoint for resumption, the checkpoint state should be verified against filesystem and git reality to prevent resuming from stale state.

### When to Verify

Checkpoint verification should occur:
1. **Before spawning continuation agent** - Verify checkpoint state is still valid
2. **After loading checkpoint in continuation agent** - Confirm state matches reality
3. **Before resuming work** - Ensure no drift has occurred

### Verification API

Use the `loadCheckpoint` function from checkpoint-loader module:

```javascript
const { loadCheckpoint } = require('/home/feanor/Projects/get-shit-done/get-shit-done/lib/checkpoint-loader');

// Load with verification (default)
const checkpoint = await loadCheckpoint(process.cwd(), checkpointId, { verify: true });
```

### Verification Behavior

**When `verify: true` (default):**
- Verifies file hashes match those captured at checkpoint write time
- Verifies git state (commit hash, branch, working tree status)
- Throws `CheckpointVerificationError` if mismatches detected
- Returns checkpoint with warnings if non-critical issues found

**When `verify: false`:**
- Loads checkpoint without state verification
- Use only when repair is needed or state drift is acceptable

### Verification Error Handling

When verification fails, the error contains diagnostic information:

```javascript
try {
  const checkpoint = await loadCheckpoint(cwd, checkpointId, { verify: true });
} catch (err) {
  if (err.name === 'CheckpointVerificationError') {
    console.error('Checkpoint verification failed:');
    console.error('  Checkpoint ID:', err.checkpointId);
    console.error('  Mismatches:', err.mismatches.length);

    // Each mismatch includes:
    // - type: 'file' | 'git'
    // - path: affected file path
    // - expected: claimed state
    // - actual: current state
    // - message: description of mismatch

    // Options:
    // 1. Repair checkpoint with current state
    // 2. Create new checkpoint from current state
    // 3. Abort and investigate state drift
  }
}
```

### Repair Workflow

If state drift is acceptable and checkpoint should be updated:

```bash
# View verification errors
node /home/feanor/Projects/get-shit-done/bin/gsd-tools.js checkpoint verify <checkpoint-id>

# Repair checkpoint with current state (requires GSD_AUTO_REPAIR=1)
GSD_AUTO_REPAIR=1 node /home/feanor/Projects/get-shit-done/bin/gsd-tools.js checkpoint repair <checkpoint-id>
```

**Repair workflow:**
1. Verify checkpoint to see what changed
2. If changes are acceptable, run repair command
3. Repair updates `self_check` with current file and git state
4. Checkpoint can then be used for resumption

### CLI Commands

**Verify checkpoint:**
```bash
node /home/feanor/Projects/get-shit-done/bin/gsd-tools.js checkpoint verify <checkpoint-id> [--raw]
```

**List checkpoints with verification status:**
```bash
node /home/feanor/Projects/get-shit-done/bin/gsd-tools.js checkpoint list-status [--agent-id X] [--thread-id Y] [--status Z] [--raw]
```

**Repair checkpoint:**
```bash
node /home/feanor/Projects/get-shit-done/bin/gsd-tools.js checkpoint repair <checkpoint-id> [--raw]
```

### loadCheckpoint vs loadCheckpointRaw

- **loadCheckpoint**: Loads with verification (default `verify: true`). Throws on state drift.
- **loadCheckpointRaw**: Loads without verification. Returns checkpoint even if state drifted.

Use `loadCheckpointRaw` when:
- You need to inspect checkpoint despite verification failures
- You're implementing repair workflow
- State drift is expected and acceptable

### Integration Example

```javascript
// In orchestrator, before spawning continuation
const { loadCheckpoint, CheckpointVerificationError } = require('../lib/checkpoint-loader');

async function resumeFromCheckpoint(checkpointId) {
  try {
    // Verify state before spawning continuation
    const checkpoint = await loadCheckpoint(cwd, checkpointId);

    // State verified - spawn continuation
    return spawnContinuationAgent(checkpoint);
  } catch (err) {
    if (err.name === 'CheckpointVerificationError') {
      // State drift detected - handle appropriately
      console.error('Cannot resume: checkpoint state does not match reality');
      console.error('Mismatches:', err.mismatches);
      console.error('Suggestions:', err.repairSuggestions);

      // Options: repair, create new checkpoint, or abort
      throw new Error(`Checkpoint verification failed: ${err.message}`);
    }
    throw err;
  }
}
```

</checkpoint_verification>

<failure_handling>
- **classifyHandoffIfNeeded false failure:** Agent reports "failed" but error is `classifyHandoffIfNeeded is not defined` → Claude Code bug, not GSD. Spot-check (SUMMARY exists, commits present) → if pass, treat as success
- **Agent fails mid-plan:** Missing SUMMARY.md → report, ask user how to proceed
- **Dependency chain breaks:** Wave 1 fails → Wave 2 dependents likely fail → user chooses attempt or skip
- **All agents in wave fail:** Systemic issue → stop, report for investigation
- **Checkpoint unresolvable:** "Skip this plan?" or "Abort phase execution?" → record partial progress in STATE.md
</failure_handling>

<resumption>
Re-run `/gsd:execute-phase {phase}` → discover_plans finds completed SUMMARYs → skips them → resumes from first incomplete plan → continues wave execution.

STATE.md tracks: last completed plan, current wave, pending checkpoints.
</resumption>

<step name="handoff_loop">
**HANDOFF Loop for Continuation Agents**

When an executor agent returns a HANDOFF signal:

1. **Parse HANDOFF signal** using `detectHandoff()` function:
   ```javascript
   const { parseHandoffSignal } = require('../get-shit-done/lib/handoff-signaler');

   function detectHandoff(agentResponse) {
     if (!agentResponse || typeof agentResponse !== 'string') {
       return null;
     }
     if (!agentResponse.includes('## HANDOFF')) {
       return null;
     }
     const handoff = parseHandoffSignal(agentResponse);
     if (!handoff) {
       console.error('[orchestrator] HANDOFF signal detected but parsing failed');
       return null;
     }
     return handoff;
   }
   ```

2. **Load checkpoint context** via init:
   ```bash
   INIT=$(node /home/feanor/.claude/get-shit-done/bin/gsd-tools.js init execute-phase "${PHASE}" --resume-checkpoint "${checkpointId}" --include state)
   ```

   Parse JSON for: `checkpoint_data` with all resume fields.

3. **Query graph boundary for precise context** (if available):
   ```bash
   # Check if graph query seeds exist in checkpoint
   HAS_SEEDS=$(echo "$INIT" | jq -r '.checkpoint_data.context_for_resume.graph_query_seeds // null')

   if [ "$HAS_SEEDS" != "null" ]; then
     # Query graph for exact files to read
     BOUNDARY=$(node /home/feanor/.claude/get-shit-done/bin/gsd-tools.js graph boundary "${checkpointId}" --raw)
     FILES_TO_READ=$(echo "$BOUNDARY" | jq -r '.files_to_read[]')
     CONTEXT_METHOD=$(echo "$BOUNDARY" | jq -r '.metadata.method')
   else
     # Fallback to files_modified list
     FILES_TO_READ=$(echo "$INIT" | jq -r '.checkpoint_data.files_modified[]')
     CONTEXT_METHOD="basic"
   fi
   ```

4. **Generate continuation prompt**:

   ```markdown
   <continuation_context>
   You are resuming work from a previous gsd-executor that hit token limits.

   **Checkpoint ID:** {checkpointId}
   **Reason:** {reason}

   ### Work Summary
   {workSummary}

   ### Completed Tasks
   {completedTasks table}

   ### Current Task
   {currentTask table}

   ### Pending Tasks
   {pendingTasks list}

   ### Context for Resume
   ```json
   {contextForResume}
   ```

   ### Graph Context Boundary
   **Method:** {CONTEXT_METHOD}
   **Files to read:** {count}

   The following files contain all the context you need to resume work. Read these files first before asking questions:
   {FILES_TO_READ_LIST}

   ### Decisions Made
   {decisionsMade}

   ### Files Modified (previous batch)
   {filesModified}
   </continuation_context>

   <resume_instructions>
   1. **Read the files listed in Graph Context Boundary above** - these contain all the code context you need
   2. Verify commits from completed_tasks exist
   3. Continue from current_task (do not repeat completed work)
   4. Apply same deviation rules (auto-fix bugs, missing critical functionality)
   4. Check token budget before expensive operations
   5. Write next checkpoint when approaching 50% context again
   </resume_instructions>

   <objective>
   Resume executing plan {plan} from task {current_task}. Complete remaining tasks and create SUMMARY.md.
   </objective>

   <execution_context>
   @/home/feanor/.claude/get-shit-done/workflows/execute-plan.md
   @/home/feanor/.claude/get-shit-done/templates/summary.md
   </execution_context>

   <files_to_read>
   - Plan: {phase_dir}/{plan_file}
   - State: .planning/STATE.md
   - Config: .planning/config.json (if exists)
   </files_to_read>

   <success_criteria>
   - [ ] Resume from checkpoint and continue execution
   - [ ] Complete remaining tasks or hit next 50% threshold
   - [ ] If threshold hit, create new checkpoint
   - [ ] If all tasks done, create SUMMARY.md
   </success_criteria>
   ```

4. **Spawn continuation agent**:
   ```
   Task(
     subagent_type="gsd-executor",
     model="{executor_model}",
     prompt=continuation_prompt
   )
   ```

5. **Wait for continuation to complete**:
   - If continuation returns normally → proceed to spot-checks
   - If continuation returns another HANDOFF → increment generation, repeat from step 1
   - Max 5 generations for executor agents

6. **Track handoff generation**: Store `handoff_generation` in orchestrator state. Increment on each continuation. Stop after 5 generations and require user intervention.

**Benefits:**
- Each agent works with fresh 200K context
- No context degradation across long-running plans
- Automatic recovery from token limit exhaustion
- Zero-loss handoffs without user intervention
</step>

<step name="approval_workflow">
**APPROVAL_REQUIRED Flow for Human-in-the-Loop Interactions**

When an agent returns an APPROVAL_REQUIRED signal, the orchestrator handles the approval workflow:

**1. Agent detects need for approval:**

Checkpoint types requiring approval:
- `human-verify`: User needs to verify completed work visually/functionally
- `decision`: User needs to select an implementation option
- `human-action`: User needs to perform a manual action (email link, 2FA code)

**2. Agent calls waitForThreadApproval and returns APPROVAL_REQUIRED:**

```javascript
const { waitForThreadApproval } = require('../lib/thread-manager');
const { generateApprovalSignal } = require('../lib/handoff-signaler');

// When agent hits a checkpoint requiring approval
const approvalData = waitForThreadApproval(cwd, threadId, {
  checkpoint_type: 'human-verify', // or 'decision', 'human-action'
  approval_context: {
    what_built: 'User authentication system',
    how_to_verify: ['Visit /login', 'Enter test credentials', 'Verify token']
  }
});

const signal = generateApprovalSignal({
  approvalId: approvalData.approval_id,
  threadId: threadId,
  checkpointId: approvalData.checkpoint_id,
  approvalType: approvalData.approval_type,
  context: approvalData.context
});

return signal; // Returns ## APPROVAL_REQUIRED markdown
```

**3. Orchestrator detects APPROVAL_REQUIRED signal:**

```javascript
const { parseApprovalSignal } = require('../get-shit-done/lib/handoff-signaler');
const { resumeFromApproval, getPendingApproval } = require('../lib/thread-manager');

function detectApprovalRequired(agentResponse) {
  if (!agentResponse || typeof agentResponse !== 'string') {
    return null;
  }

  if (!agentResponse.includes('## APPROVAL_REQUIRED')) {
    return null;
  }

  const approval = parseApprovalSignal(agentResponse);
  if (!approval) {
    console.error('[orchestrator] APPROVAL_REQUIRED signal detected but parsing failed');
    return null;
  }

  return approval;
}

// After agent task completes
const approval = detectApprovalRequired(agentResponse);
if (approval) {
  // Present approval to user
  presentApprovalForUser(approval);
}
```

**4. Orchestrator presents approval to user:**

```markdown
## Approval Required: human-verify

**Thread:** abc123-def4-5678-90ab-cdef12345678
**Plan:** 05-02

### Context
**What was built:** User authentication system

**How to verify:**
- Visit /login
- Enter test credentials
- Verify token is stored correctly

### Action Required
Verify the completed work and type "approved" or describe any issues found.

**Options:**
- Type "approved" to continue
- Provide feedback for issues
```

**5. User responds:**

- `approved` - Continue to next task
- `option-a`, `option-b`, etc. - For decision checkpoints
- Issue description - Agent should address feedback
- `done` - For human-action checkpoints

**6. Orchestrator processes approval:**

```javascript
// After user provides response
const result = resumeFromApproval(cwd, approval.threadId, approval.approvalId, userResponse);
console.log('Approved at:', result.approved_at);
```

**7. Orchestrator spawns continuation agent:**

```markdown
<objective>
Resume executing plan {plan} from task {task_number}.
User approved previous work with response: "{user_response}".
Continue with remaining tasks.
</objective>

<execution_context>
@/home/feanor/.claude/get-shit-done/workflows/execute-plan.md
@/home/feanor/.claude/get-shit-done/templates/summary.md
</execution_context>

<approval_context>
**Previous Approval:** {approval_type}
**User Response:** {user_response}
**Approved At:** {approved_at}

Resume from task {task_number} and continue execution.
</approval_context>

<files_to_read>
- Plan: {phase_dir}/{plan_file}
- State: .planning/STATE.md
- Config: .planning/config.json
</files_to_read>
```

**8. Continuation agent verifies and continues:**

- Verify previous commits exist
- Check if user response requires fixes
- Continue from current task
- Apply same deviation rules

**Approval State Machine:**

```
[Thread: ACTIVE] -> waitForThreadApproval() -> [Thread: WAITING_APPROVAL]
[Thread: WAITING_APPROVAL] -> resumeFromApproval() -> [Thread: ACTIVE]
```

**CLI Commands for Manual Approval Management:**

```bash
# List pending approvals
node gsd-tools.js approval pending [--thread <thread-id>]

# Get approval details
node gsd-tools.js approval status <approval-id>

# Approve and resume
node gsd-tools.js approval approve <approval-id> --response "approved"

# List approvals with filter
node gsd-tools.js approval list <thread-id> [--status pending|approved|rejected]
```
</step>
