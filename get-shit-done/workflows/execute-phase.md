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

       <files_to_read>
       - Plan: {phase_dir}/{plan_file}
       - State: .planning/STATE.md
       - Config: .planning/config.json (if exists)
       </files_to_read>

       <resume_instructions>
       1. Load checkpoint data (completed_tasks, current_task, commits)
       2. Skip tasks in completed_tasks list
       3. Start execution from current_task
       4. Track NEW commits separately from checkpoint commits
       5. Apply same context batching rules (~50% threshold)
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

3. **Generate continuation prompt**:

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

   ### Decisions Made
   {decisionsMade}

   ### Files Modified
   {filesModified}
   </continuation_context>

   <resume_instructions>
   1. Verify commits from completed_tasks exist
   2. Continue from current_task (do not repeat completed work)
   3. Apply same deviation rules (auto-fix bugs, missing critical functionality)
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
