<purpose>
Create executable phase prompts (PLAN.md files) for a roadmap phase with integrated research and verification. Default flow: Research (if needed) -> Plan -> Verify -> Done. Orchestrates gsd-phase-researcher, gsd-planner, and gsd-plan-checker agents with a revision loop (max 3 iterations).
</purpose>

<required_reading>
Read all files referenced by the invoking prompt's execution_context before starting.

@/home/feanor/.claude/get-shit-done/references/ui-brand.md
</required_reading>

<process>

## 1. Initialize

Load all context in one call (include file contents to avoid redundant reads):

```bash
INIT=$(node /home/feanor/.claude/get-shit-done/bin/gsd-tools.js init plan-phase "$PHASE" --include state,roadmap,requirements,context,research,verification,uat)
```

Parse JSON for: `researcher_model`, `planner_model`, `checker_model`, `research_enabled`, `plan_checker_enabled`, `commit_docs`, `phase_found`, `phase_dir`, `phase_number`, `phase_name`, `phase_slug`, `padded_phase`, `has_research`, `has_context`, `has_plans`, `plan_count`, `planning_exists`, `roadmap_exists`.

**File contents (from --include):** `state_content`, `roadmap_content`, `requirements_content`, `context_content`, `research_content`, `verification_content`, `uat_content`. These are null if files don't exist.

**If `planning_exists` is false:** Error — run `/gsd:new-project` first.

## 2. Parse and Normalize Arguments

Extract from $ARGUMENTS: phase number (integer or decimal like `2.1`), flags (`--research`, `--skip-research`, `--gaps`, `--skip-verify`).

**If no phase number:** Detect next unplanned phase from roadmap.

**If `phase_found` is false:** Validate phase exists in ROADMAP.md. If valid, create the directory using `phase_slug` and `padded_phase` from init:
```bash
mkdir -p ".planning/phases/${padded_phase}-${phase_slug}"
```

**Existing artifacts from init:** `has_research`, `has_plans`, `plan_count`.

## 3. Validate Phase

```bash
PHASE_INFO=$(node /home/feanor/.claude/get-shit-done/bin/gsd-tools.js roadmap get-phase "${PHASE}")
```

**If `found` is false:** Error with available phases. **If `found` is true:** Extract `phase_number`, `phase_name`, `goal` from JSON.

## 4. Load CONTEXT.md

Use `context_content` from init JSON (already loaded via `--include context`).

**CRITICAL:** Use `context_content` from INIT — pass to researcher, planner, checker, and revision agents.

If `context_content` is not null, display: `Using phase context from: ${PHASE_DIR}/*-CONTEXT.md`

## 5. Handle Research

**Skip if:** `--gaps` flag, `--skip-research` flag, or `research_enabled` is false (from init) without `--research` override.

**If `has_research` is true (from init) AND no `--research` flag:** Use existing, skip to step 6.

**If RESEARCH.md missing OR `--research` flag:**

Display banner:
```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 GSD ► RESEARCHING PHASE {X}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

◆ Spawning researcher...
```

### Spawn gsd-phase-researcher

```bash
PHASE_DESC=$(node /home/feanor/.claude/get-shit-done/bin/gsd-tools.js roadmap get-phase "${PHASE}" | jq -r '.section')
# Use requirements_content from INIT (already loaded via --include requirements)
REQUIREMENTS=$(echo "$INIT" | jq -r '.requirements_content // empty' | grep -A100 "## Requirements" | head -50)
STATE_SNAP=$(node /home/feanor/.claude/get-shit-done/bin/gsd-tools.js state-snapshot)
# Extract decisions from state-snapshot JSON: jq '.decisions[] | "\(.phase): \(.summary) - \(.rationale)"'
```

Research prompt:

```markdown
<objective>
Research how to implement Phase {phase_number}: {phase_name}
Answer: "What do I need to know to PLAN this phase well?"
</objective>

<phase_context>
IMPORTANT: If CONTEXT.md exists below, it contains user decisions from /gsd:discuss-phase.
- **Decisions** = Locked — research THESE deeply, no alternatives
- **Claude's Discretion** = Freedom areas — research options, recommend
- **Deferred Ideas** = Out of scope — ignore

{context_content}
</phase_context>

<additional_context>
**Phase description:** {phase_description}
**Requirements:** {requirements}
**Prior decisions:** {decisions}
</additional_context>

<output>
Write to: {phase_dir}/{phase}-RESEARCH.md
</output>
```

```
Task(
  prompt="First, read /home/feanor/.claude/agents/gsd-phase-researcher.md for your role and instructions.\n\n" + research_prompt,
  subagent_type="general-purpose",
  model="{researcher_model}",
  description="Research Phase {phase}"
)
```

### Detect HANDOFF from Researcher

After the researcher agent completes, check the response for `## HANDOFF` header:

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

**If HANDOFF detected from researcher:**
1. Parse handoff data: agentType, checkpointId, workSummary, pendingTasks, contextForResume
2. Store for continuation spawning
3. Continue to step 6 (check existing plans) — continuation will be spawned after research completes

### Handle Researcher Return

- **`## RESEARCH COMPLETE`:** Display confirmation, continue to step 6
- **`## RESEARCH BLOCKED`:** Display blocker, offer: 1) Provide context, 2) Skip research, 3) Abort

## 6. Check Existing Plans

```bash
ls "${PHASE_DIR}"/*-PLAN.md 2>/dev/null
```

**If exists:** Offer: 1) Add more plans, 2) View existing, 3) Replan from scratch.

## 7. Use Context Files from INIT

All file contents are already loaded via `--include` in step 1 (`@` syntax doesn't work across Task() boundaries):

```bash
# Extract from INIT JSON (no need to re-read files)
STATE_CONTENT=$(echo "$INIT" | jq -r '.state_content // empty')
ROADMAP_CONTENT=$(echo "$INIT" | jq -r '.roadmap_content // empty')
REQUIREMENTS_CONTENT=$(echo "$INIT" | jq -r '.requirements_content // empty')
RESEARCH_CONTENT=$(echo "$INIT" | jq -r '.research_content // empty')
VERIFICATION_CONTENT=$(echo "$INIT" | jq -r '.verification_content // empty')
UAT_CONTENT=$(echo "$INIT" | jq -r '.uat_content // empty')
CONTEXT_CONTENT=$(echo "$INIT" | jq -r '.context_content // empty')
```

## 8. Spawn gsd-planner Agent

Display banner:
```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 GSD ► PLANNING PHASE {X}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

◆ Spawning planner...
```

Planner prompt:

```markdown
<planning_context>
**Phase:** {phase_number}
**Mode:** {standard | gap_closure}

**Project State:** {state_content}
**Roadmap:** {roadmap_content}
**Requirements:** {requirements_content}

**Phase Context:**
IMPORTANT: If context exists below, it contains USER DECISIONS from /gsd:discuss-phase.
- **Decisions** = LOCKED — honor exactly, do not revisit
- **Claude's Discretion** = Freedom — make implementation choices
- **Deferred Ideas** = Out of scope — do NOT include

{context_content}

**Research:** {research_content}
**Gap Closure (if --gaps):** {verification_content} {uat_content}
</planning_context>

<downstream_consumer>
Output consumed by /gsd:execute-phase. Plans need:
- Frontmatter (wave, depends_on, files_modified, autonomous)
- Tasks in XML format
- Verification criteria
- must_haves for goal-backward verification
</downstream_consumer>

<quality_gate>
- [ ] PLAN.md files created in phase directory
- [ ] Each plan has valid frontmatter
- [ ] Tasks are specific and actionable
- [ ] Dependencies correctly identified
- [ ] Waves assigned for parallel execution
- [ ] must_haves derived from phase goal
</quality_gate>
```

```
Task(
  prompt="First, read /home/feanor/.claude/agents/gsd-planner.md for your role and instructions.\n\n" + filled_prompt,
  subagent_type="general-purpose",
  model="{planner_model}",
  description="Plan Phase {phase}"
)
```

### Detect HANDOFF from Planner

After the planner agent completes, check the response for `## HANDOFF` header using the same `detectHandoff()` function as the researcher.

**If HANDOFF detected from planner:**
1. Parse handoff data
2. Store for continuation spawning
3. Continue to step 9 (handle planner return) — continuation will be spawned after planning completes

## 9. Handle Planner Return

- **`## PLANNING COMPLETE`:** Display plan count. If `--skip-verify` or `plan_checker_enabled` is false (from init): skip to step 13. Otherwise: step 10.
- **`## CHECKPOINT REACHED`:** Present to user, get response, spawn continuation (step 12)
- **`## PLANNING INCONCLUSIVE`:** Show attempts, offer: Add context / Retry / Manual

## 10. Spawn gsd-plan-checker Agent

Display banner:
```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 GSD ► VERIFYING PLANS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

◆ Spawning plan checker...
```

```bash
PLANS_CONTENT=$(cat "${PHASE_DIR}"/*-PLAN.md 2>/dev/null)
```

Checker prompt:

```markdown
<verification_context>
**Phase:** {phase_number}
**Phase Goal:** {goal from ROADMAP}

**Plans to verify:** {plans_content}
**Requirements:** {requirements_content}

**Phase Context:**
IMPORTANT: Plans MUST honor user decisions. Flag as issue if plans contradict.
- **Decisions** = LOCKED — plans must implement exactly
- **Claude's Discretion** = Freedom areas — plans can choose approach
- **Deferred Ideas** = Out of scope — plans must NOT include

{context_content}
</verification_context>

<expected_output>
- ## VERIFICATION PASSED — all checks pass
- ## ISSUES FOUND — structured issue list
</expected_output>
```

```
Task(
  prompt=checker_prompt,
  subagent_type="gsd-plan-checker",
  model="{checker_model}",
  description="Verify Phase {phase} plans"
)
```

## 11. Handle Checker Return

- **`## VERIFICATION PASSED`:** Display confirmation, proceed to step 13.
- **`## ISSUES FOUND`:** Display issues, check iteration count, proceed to step 12.

## 12. Revision Loop (Max 3 Iterations)

Track `iteration_count` (starts at 1 after initial plan + check).

**If iteration_count < 3:**

Display: `Sending back to planner for revision... (iteration {N}/3)`

```bash
PLANS_CONTENT=$(cat "${PHASE_DIR}"/*-PLAN.md 2>/dev/null)
```

Revision prompt:

```markdown
<revision_context>
**Phase:** {phase_number}
**Mode:** revision

**Existing plans:** {plans_content}
**Checker issues:** {structured_issues_from_checker}

**Phase Context:**
Revisions MUST still honor user decisions.
{context_content}
</revision_context>

<instructions>
Make targeted updates to address checker issues.
Do NOT replan from scratch unless issues are fundamental.
Return what changed.
</instructions>
```

```
Task(
  prompt="First, read /home/feanor/.claude/agents/gsd-planner.md for your role and instructions.\n\n" + revision_prompt,
  subagent_type="general-purpose",
  model="{planner_model}",
  description="Revise Phase {phase} plans"
)
```

### Detect HANDOFF from Revision Planner

After the revision planner agent completes, check the response for `## HANDOFF` header.

**If HANDOFF detected from revision planner:**
1. Parse handoff data
2. Store for continuation spawning
3. Continue to spawn checker or handle max iterations — continuation will be spawned accordingly

After planner returns -> spawn checker again (step 10), increment iteration_count.

**If iteration_count >= 3:**

Display: `Max iterations reached. {N} issues remain:` + issue list

Offer: 1) Force proceed, 2) Provide guidance and retry, 3) Abandon

## 13. Present Final Status

Route to `<offer_next>`.

</process>

<step name="handoff_loop">
**HANDOFF Loop for Continuation Agents**

When an agent (researcher, planner, revision planner, or checker) returns a HANDOFF signal:

1. **Parse HANDOFF signal** using `detectHandoff()` function:
   - Extract agentType, checkpointId, workSummary, pendingTasks, contextForResume
   - Store for continuation spawning

2. **Spawn continuation agent** of the same type:

   ```bash
   # Load checkpoint context via init
   INIT=$(node /home/feanor/.claude/get-shit-done/bin/gsd-tools.js init plan-phase "${PHASE}" --resume-checkpoint "${checkpointId}" --include state,roadmap,requirements,research,context)
   ```

   Parse JSON for: `checkpoint_data` with all resume fields.

3. **Generate continuation prompt**:

   ```markdown
   <continuation_context>
   You are resuming work from a previous {agentType} that hit token limits.

   **Checkpoint ID:** {checkpointId}
   **Reason:** {reason}

   ### Work Summary
   {workSummary}

   ### Pending Tasks
   {pendingTasks}

   ### Context for Resume
   ```json
   {contextForResume}
   ```

   ### Decisions Made
   {decisionsMade}
   </continuation_context>

   <resume_instructions>
   1. Continue from exact state (no repeats)
   2. Complete pending tasks from checkpoint
   3. Check token budget before expensive operations
   4. Write another checkpoint if approaching limit again
   </resume_instructions>

   <objective>
   Continue the planning work from your checkpoint. Complete the research/planning/checking phase.
   </objective>
   ```

4. **Spawn continuation agent**:

   ```
   Task(
     subagent_type="{same agent type as original}",
     model="{same model from checkpoint or config}",
     prompt=continuation_prompt
   )
   ```

5. **Track generation count**: Max 3 generations for planning agents. If exceeded, stop and require user intervention.

**Agent-specific continuation patterns:**

- **gsd-phase-researcher** → continuation researcher with same research prompt
- **gsd-planner** → continuation planner with planning context
- **gsd-plan-checker** → continuation checker with verification context
- **revision planner** → continuation revision planner with issue context

All continuation agents use the same model profile as the original agent.
</step>

<approval_workflow>
**APPROVAL_REQUIRED Flow for Planning Agents**

When a planning agent (researcher, planner, checker) returns an APPROVAL_REQUIRED signal:

**1. Detect approval signal:**

```javascript
const { parseApprovalSignal } = require('../get-shit-done/lib/handoff-signaler');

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
```

**2. Present approval to user:**

```markdown
## Approval Required: {type}

**Phase:** {phase}
**Thread:** {thread_id}

{context_section}

### Action Required
{action_required_section}
```

**3. Process user response:**

```javascript
const { resumeFromApproval } = require('../lib/thread-manager');
const result = resumeFromApproval(cwd, approval.threadId, approval.approvalId, userResponse);
```

**4. Spawn continuation agent:**

Continuation agent receives approval context and continues from checkpoint.
</approval_workflow>

<checkpoint_verification>

## Checkpoint Verification for Planning Context

When loading planning checkpoints for resumption (e.g., after approval or handoff), verify the checkpoint state to ensure planning decisions and context files are still valid.

### When Planning Agents Use Verification

Planning checkpoints should be verified when:
1. **After approval workflow** - Resume planner with user's decision
2. **After revision handoff** - Continue revision with issue context
3. **When spawning continuation planner** - Ensure planning context is current

### Verification for Planning

Planning checkpoints typically include:
- **Decisions made** - Planning choices that may reference CONTEXT.md decisions
- **Context files** - CONTEXT.md, ROADMAP.md, STATE.md content
- **Partial plans** - PLAN.md files being drafted

State drift in planning context can lead to:
- Plans based on outdated user decisions
- Planning conflicts with current CONTEXT.md
- Lost work if files were modified externally

### Verification Pattern

```javascript
const { loadCheckpoint, CheckpointVerificationError } = require('../get-shit-done/lib/checkpoint-loader');

async function resumePlanningAgent(checkpointId) {
  try {
    // Verify planning checkpoint before resuming
    const checkpoint = await loadCheckpoint(cwd, checkpointId);

    // State verified - safe to resume planner
    return spawnPlannerContinuation(checkpoint);
  } catch (err) {
    if (err.name === 'CheckpointVerificationError') {
      console.error('Planning checkpoint state drift detected:');
      console.error('  Files changed:', err.mismatches.filter(m => m.type === 'file').length);
      console.error('  Git state changed:', err.mismatches.some(m => m.type === 'git'));

      // Planning-specific handling:
      // - If CONTEXT.md changed: Re-run planner from scratch with new context
      // - If partial plan files changed: May need manual merge
      // - If git state drifted: Check for conflicting commits

      throw new Error(`Cannot resume planning: ${err.message}`);
    }
    throw err;
  }
}
```

### Planning-Specific Error Messages

When verification fails during planning:

```javascript
// Example: CONTEXT.md changed since checkpoint
if (mismatch.type === 'file' && mismatch.path.includes('CONTEXT.md')) {
  console.error('CONTEXT.md has changed since planning checkpoint was created.');
  console.error('Planning decisions may be based on outdated user input.');
  console.error('Options:');
  console.error('  1. Re-run /gsd:plan-phase with current CONTEXT.md');
  console.error('  2. Review and merge changes manually');
  console.error('  3. Repair checkpoint if changes are compatible');
}
```

### CLI for Planning Checkpoints

```bash
# Verify planning checkpoint
node /home/feanor/Projects/get-shit-done/bin/gsd-tools.js checkpoint verify <checkpoint-id>

# List planning checkpoints with status
node /home/feanor/Projects/get-shit-done/bin/gsd-tools.js checkpoint list-status --agent-id <planner-agent-id>

# Repair if changes are acceptable
GSD_AUTO_REPAIR=1 node /home/feanor/Projects/get-shit-done/bin/gsd-tools.js checkpoint repair <checkpoint-id>
```

### loadCheckpoint vs loadCheckpointRaw

For planning workflows:
- **loadCheckpoint** (with verification): Use when resuming planner after user action
- **loadCheckpointRaw**: Use when inspecting checkpoint for diagnostic purposes

</checkpoint_verification>

<offer_next>
Output this markdown directly (not as a code block):

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 GSD ► PHASE {X} PLANNED ✓
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

**Phase {X}: {Name}** — {N} plan(s) in {M} wave(s)

| Wave | Plans | What it builds |
|------|-------|----------------|
| 1    | 01, 02 | [objectives] |
| 2    | 03     | [objective]  |

Research: {Completed | Used existing | Skipped}
Verification: {Passed | Passed with override | Skipped}

───────────────────────────────────────────────────────────────

## ▶ Next Up

**Execute Phase {X}** — run all {N} plans

/gsd:execute-phase {X}

<sub>/clear first → fresh context window</sub>

───────────────────────────────────────────────────────────────

**Also available:**
- cat .planning/phases/{phase-dir}/*-PLAN.md — review plans
- /gsd:plan-phase {X} --research — re-research first

───────────────────────────────────────────────────────────────
</offer_next>

<success_criteria>
- [ ] .planning/ directory validated
- [ ] Phase validated against roadmap
- [ ] Phase directory created if needed
- [ ] CONTEXT.md loaded early (step 4) and passed to ALL agents
- [ ] Research completed (unless --skip-research or --gaps or exists)
- [ ] gsd-phase-researcher spawned with CONTEXT.md
- [ ] Existing plans checked
- [ ] gsd-planner spawned with CONTEXT.md + RESEARCH.md
- [ ] Plans created (PLANNING COMPLETE or CHECKPOINT handled)
- [ ] gsd-plan-checker spawned with CONTEXT.md
- [ ] Verification passed OR user override OR max iterations with user decision
- [ ] User sees status between agent spawns
- [ ] User knows next steps
</success_criteria>
