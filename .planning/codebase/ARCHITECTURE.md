# Architecture

**Analysis Date:** 2026-02-15

## Pattern Overview

**Overall:** Orchestrator-Agent with Skill-Based Commands

**Key Characteristics:**
- Commands define skills via markdown frontmatter
- Orchestrator workflows coordinate multi-agent operations
- Agents are spawned with specific contexts and models
- State managed through `.planning/` folder with markdown-based persistence
- Wave-based parallel execution for independent plans

## Layers

**Command Layer:**
- Purpose: Define available user operations and their tool permissions
- Location: `commands/gsd/*.md`
- Contains: Command definitions with frontmatter (name, description, argument-hint, allowed-tools, agent assignment)
- Depends on: `get-shit-done/workflows/*.md` for orchestrator instructions
- Used by: Claude Code CLI to register and invoke commands

**Orchestrator Layer:**
- Purpose: Coordinate complex multi-step workflows
- Location: `get-shit-done/workflows/*.md`
- Contains: Workflow definitions (plan-phase, execute-phase, verify-work, etc.)
- Depends on: Agent definitions (`agents/*.md`), templates (`get-shit-done/templates/*.md`)
- Used by: Command invocations via `<execution_context>` references

**Agent Layer:**
- Purpose: Execute specialized tasks with specific behaviors
- Location: `agents/*.md`
- Contains: Agent role definitions, tools, process flows, success criteria
- Depends on: Templates, references (`get-shit-done/references/*.md`)
- Used by: Orchestrators via Task() spawning with specific prompts

**Template Layer:**
- Purpose: Define document structures for state, plans, summaries
- Location: `get-shit-done/templates/*.md`
- Contains: File templates (PROJECT.md, STATE.md, PLAN.md, SUMMARY.md, etc.)
- Depends on: Nothing (pure definitions)
- Used by: Agents for generating consistent output documents

**Tooling Layer:**
- Purpose: Provide utilities for state manipulation, git operations, validation
- Location: `get-shit-done/bin/gsd-tools.js`
- Contains: Node.js CLI with subcommands (init, state, commit, verify, etc.)
- Depends on: Filesystem, git
- Used by: Agents and workflows via bash calls

## Data Flow

**Command Invocation:**

1. User invokes `/gsd:plan-phase 3` via CLI
2. Command definition loads from `commands/gsd/plan-phase.md`
3. Execution context references `get-shit-done/workflows/plan-phase.md`
4. Orchestrator reads STATE.md, validates project state
5. Orchestrator spawns agents (gsd-phase-researcher, gsd-planner, gsd-plan-checker)
6. Each agent reads templates, references, produces outputs
7. Orchestrator aggregates results, presents next steps

**Plan Execution:**

1. User invokes `/gsd:execute-phase 3`
2. Orchestrator discovers plans in `.planning/phases/03-*/`
3. Groups plans by wave number from frontmatter
4. Spawns parallel gsd-executor agents for Wave 1 plans
5. Each executor reads PLAN.md, executes tasks, commits atomically
6. Creates SUMMARY.md with frontmatter metadata
7. Orchestrator verifies completion, proceeds to next wave
8. After all waves, spawns gsd-verifier for goal verification
9. Creates VERIFICATION.md, updates ROADMAP.md

**State Management:**

- STATE.md: Short-term memory (current position, recent decisions, blockers)
- PROJECT.md: Long-term context (requirements, constraints, decisions log)
- ROADMAP.md: Phase definitions and progress tracking
- SUMMARY.md: Per-plan results with dependency graph frontmatter

## Key Abstractions

**Skill-Based Commands:**
- Purpose: User-facing operations mapped to markdown files
- Examples: `commands/gsd/plan-phase.md`, `commands/gsd/execute-phase.md`, `commands/gsd/map-codebase.md`
- Pattern: Frontmatter defines metadata, `<execution_context>` references workflow

**Agent Spawning:**
- Purpose: Delegated execution with fresh context
- Examples: `gsd-planner`, `gsd-executor`, `gsd-verifier`, `gsd-phase-researcher`
- Pattern: `Task(subagent_type="...", model="...", prompt="...")` with structured returns

**Wave-Based Execution:**
- Purpose: Parallel execution of independent plans
- Examples: Wave 1 = independent plans, Wave 2 = depends on Wave 1
- Pattern: `wave: N` in PLAN.md frontmatter pre-computed during planning

**Goal-Backward Verification:**
- Purpose: Verify outcomes, not just task completion
- Examples: `must_haves` in PLAN.md checked by gsd-verifier
- Pattern: truths (observable behaviors) → artifacts (files) → key_links (wiring)

**Frontmatter Metadata:**
- Purpose: Machine-readable document metadata
- Examples: phase, plan, wave, depends_on, files_modified, autonomous
- Pattern: YAML frontmatter enables tooling (gsd-tools.js) to parse and validate

## Entry Points

**Command Registration:**
- Location: `commands/gsd/*.md` (all markdown files)
- Triggers: User types `/gsd:<command-name>` in Claude Code
- Responsibilities: Define command interface, tool permissions, agent assignment

**Main Workflows:**
- Location: `get-shit-done/workflows/plan-phase.md`, `execute-phase.md`, `verify-work.md`
- Triggers: Referenced by command `<execution_context>`
- Responsibilities: Orchestrate multi-agent operations, handle state transitions

**Project Initialization:**
- Location: `commands/gsd/new-project.md` → `get-shit-done/workflows/new-project.md`
- Triggers: `/gsd:new-project` command
- Responsibilities: Create .planning/, generate PROJECT.md, ROADMAP.md, STATE.md

**Binaries:**
- Location: `get-shit-done/bin/gsd-tools.js` (Node.js CLI)
- Triggers: Called by agents/workflows via bash commands
- Responsibilities: State manipulation, git operations, validation, JSON output

## Error Handling

**Strategy:** Multi-level with checkpoint fallback

**Patterns:**
- **Deviation Rules (gsd-executor):** Auto-fix bugs (Rule 1), missing critical (Rule 2), blocking (Rule 3). Ask user for architectural (Rule 4)
- **Authentication Gates:** Dynamic checkpoint:human-action when auth errors encountered
- **Checkpoint Protocol:** Structured return with completed tasks, current task, checkpoint details, awaiting signal
- **Verification Loop:** plan-phase → checker → revision (max 3 iterations)
- **Gap Closure:** verify-work finds gaps → plan-phase --gaps → execute-phase --gaps-only → re-verify

## Cross-Cutting Concerns

**Context Management:**
- STATE.md read first in every workflow (position, decisions, blockers)
- Frontmatter metadata enables automatic context selection (requires/provides/affects)
- History digest enables selective SUMMARY loading (2-4 relevant phases, not all)

**Git Integration:**
- Atomic commits per task (feat/fix/test/refactor naming)
- Orchestrator commits metadata after SUMMARY.md
- gsd-tools.js commit command wraps git with --files flag

**Model Selection:**
- Per-agent models from config.json (planner_model, executor_model, verifier_model, etc.)
- Fresh 200k context per agent (orchestrator stays lean ~10-15%)
- Continuation agents resume from checkpoint (not resume() due to serialization bugs)

**Configuration:**
- `.planning/config.json`: Planning behavior (depth, research_enabled, parallelization, etc.)
- User profiles: Model preferences per workflow type
- Settings command: `/gsd:settings` manages configuration

---

*Architecture analysis: 2026-02-15*
