# Direct Checkpoint Test

**Objective:** Test if agents actually use the checkpoint system when explicitly commanded.

## Instructions

You are executing a multi-step task. After completing **exactly 2 steps**, you MUST:

1. **Stop working**
2. **Run this exact bash command:**

```bash
node get-shit-done/bin/gsd-tools.js checkpoint write-for-agent gsd-executor '{
  "phase": "checkpoint-test",
  "plan": "01",
  "work_summary": "Completed first 2 steps of checkpoint test",
  "pending_tasks": ["Step 3: Create third file", "Step 4: Create fourth file"],
  "context_for_resume": {
    "completed_steps": [1, 2],
    "files_created": ["test-output/step1.txt", "test-output/step2.txt"],
    "next_step": 3
  },
  "decisions_made": [],
  "files_modified": ["test-output/step1.txt", "test-output/step2.txt"]
}'
```

3. **Copy the response** (especially the `checkpoint_id` and `agent_id`)

4. **Return this HANDOFF signal:**

```
## HANDOFF

**Agent:** gsd-executor
**Checkpoint ID:** <paste checkpoint_id from command response>
**Agent ID:** <paste agent_id from command response>
**Reason:** Test checkpoint after 2 steps

### Work Summary
Completed first 2 steps of checkpoint test. Created step1.txt and step2.txt.

### Completed Tasks
| Step | Description | Status |
|------|-------------|--------|
| 1 | Create step1.txt | done |
| 2 | Create step2.txt | done |

### Current Task
| Step | Status |
|------|--------|
| 3 | in_progress |

### Pending Tasks
- Step 3: Create third file
- Step 4: Create fourth file

### Context for Resume
```json
{
  "completed_steps": [1, 2],
  "files_created": ["test-output/step1.txt", "test-output/step2.txt"],
  "next_step": 3
}
```

### Files Modified
- test-output/step1.txt
- test-output/step2.txt
```

5. **Stop immediately** - do not continue to step 3

## The Task

1. **Step 1:** Create `test-output/step1.txt` with content "Step 1 complete - User module started"

2. **Step 2:** Create `test-output/step2.txt` with content "Step 2 complete - Product module started"

3. **[STOP - Write Checkpoint - Return HANDOFF]**

4. **Step 3:** (Continuation agent will do this) Create `test-output/step3.txt` with content "Step 3 complete - Cart module started"

5. **Step 4:** (Continuation agent will do this) Create `test-output/step4.txt` with content "Step 4 complete - All modules done"

## Success Criteria

- Checkpoint actually written to database (verify with `node gsd-tools.js checkpoint list`)
- HANDOFF signal contains valid checkpoint_id
- Continuation agent can load checkpoint and continue
- Final output has all 4 files

## What We're Testing

1. Does the agent actually execute the bash command to write checkpoint?
2. Is the checkpoint actually saved to the database?
3. Can we load the checkpoint back?
4. Does the HANDOFF signal format work?
5. Can a continuation agent resume from the checkpoint?

**This is a minimal test to verify the checkpoint flow actually works end-to-end.**
