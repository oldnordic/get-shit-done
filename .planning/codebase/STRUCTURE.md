# Codebase Structure

**Analysis Date:** 2026-02-15

## Directory Layout

```
get-shit-done/
├── agents/                 # Agent definitions (spawned by orchestrators)
├── commands/gsd/           # User-facing command definitions
├── get-shit-done/
│   ├── bin/               # gsd-tools.js (state manipulation, validation)
│   ├── references/        # Cross-cutting documentation (checkpoints, TDD, etc.)
│   ├── templates/         # Document templates (PROJECT, STATE, PLAN, SUMMARY)
│   └── workflows/         # Orchestrator workflows (plan-phase, execute-phase)
├── hooks/                 # Build-time hook scripts
├── scripts/               # Build and utility scripts
├── .planning/             # Generated project state (NOT in repo template)
│   ├── codebase/          # Codebase analysis documents
│   ├── phases/            # Phase directories (01-*/, 02-*/, etc.)
│   └── todos/             # Captured ideas and pending items
└── package.json           # npm package definition
```

## Directory Purposes

**agents/:**
- Purpose: Agent role definitions spawned by orchestrators
- Contains: Agent markdown files with frontmatter (name, description, tools, color)
- Key files: `gsd-planner.md`, `gsd-executor.md`, `gsd-verifier.md`, `gsd-phase-researcher.md`, `gsd-codebase-mapper.md`, `gsd-debugger.md`, `gsd-integration-checker.md`, `gsd-plan-checker.md`

**commands/gsd/:**
- Purpose: User-facing skill definitions for Claude Code CLI
- Contains: Command markdown files with frontmatter (name, description, argument-hint, allowed-tools, agent)
- Key files: `plan-phase.md`, `execute-phase.md`, `new-project.md`, `verify-work.md`, `map-codebase.md`, `debug.md`, `quick.md`

**get-shit-done/workflows/:**
- Purpose: Orchestrator instructions referenced by commands
- Contains: Workflow markdown files with step-by-step processes
- Key files: `plan-phase.md`, `execute-phase.md`, `execute-plan.md`, `new-project.md`, `verify-work.md`, `map-codebase.md`

**get-shit-done/templates/:**
- Purpose: Document structure templates for state, plans, summaries
- Contains: Template markdown files with embedded guidance
- Key files: `project.md`, `state.md`, `roadmap.md`, `phase-prompt.md`, `summary.md`, `verification-report.md`

**get-shit-done/references/:**
- Purpose: Cross-cutting documentation referenced by agents
- Contains: Topic-specific guidance (checkpoints, TDD, git integration, etc.)
- Key files: `checkpoints.md`, `tdd.md`, `git-integration.md`, `ui-brand.md`, `verification-patterns.md`

**get-shit-done/bin/:**
- Purpose: CLI tooling for state manipulation and validation
- Contains: `gsd-tools.js` (Node.js executable)
- Key files: `gsd-tools.js` (main CLI), `gsd-tools.test.js` (tests)

**get-shit-done/templates/codebase/:**
- Purpose: Output templates for codebase mapping command
- Contains: ARCHITECTURE.md, STRUCTURE.md, STACK.md, CONVENTIONS.md, TESTING.md, INTEGRATIONS.md, CONCERNS.md templates

**hooks/:**
- Purpose: Build-time scripts (TypeScript → JavaScript)
- Contains: `dist/` directory with compiled hooks
- Generated: Yes (from `hooks/src/` via `npm run build:hooks`)

**.planning/:**
- Purpose: User project state (NOT part of get-shit-done repo itself)
- Contains: `PROJECT.md`, `STATE.md`, `ROADMAP.md`, `phases/`, `codebase/`
- Generated: Yes (created by `/gsd:new-project`)
- Committed: No (user-specific, gitignored by default)

## Key File Locations

**Command Entry Points:**
- `commands/gsd/plan-phase.md` — Phase planning workflow
- `commands/gsd/execute-phase.md` — Phase execution with wave parallelization
- `commands/gsd/new-project.md` — Project initialization
- `commands/gsd/verify-work.md` — User acceptance testing
- `commands/gsd/map-codebase.md` — Codebase analysis
- `commands/gsd/debug.md` — Interactive debugging

**Orchestrator Workflows:**
- `get-shit-done/workflows/plan-phase.md` — Plan phase orchestrator
- `get-shit-done/workflows/execute-phase.md` — Execute phase orchestrator
- `get-shit-done/workflows/execute-plan.md` — Single plan execution (subagent reference)
- `get-shit-done/workflows/verify-work.md` — UAT workflow
- `get-shit-done/workflows/map-codebase.md` — Codebase mapping workflow

**Agent Definitions:**
- `agents/gsd-planner.md` — Creates PLAN.md files
- `agents/gsd-executor.md` — Executes PLAN.md, creates SUMMARY.md
- `agents/gsd-verifier.md` — Goal-backward verification
- `agents/gsd-phase-researcher.md` — Domain research before planning
- `agents/gsd-codebase-mapper.md` — Analyzes and documents codebase
- `agents/gsd-debugger.md` — Interactive debugging
- `agents/gsd-plan-checker.md` — Validates plan quality

**Templates:**
- `get-shit-done/templates/project.md` — PROJECT.md structure
- `get-shit-done/templates/state.md` — STATE.md structure
- `get-shit-done/templates/roadmap.md` — ROADMAP.md structure
- `get-shit-done/templates/phase-prompt.md` — PLAN.md structure
- `get-shit-done/templates/summary.md` — SUMMARY.md structure
- `get-shit-done/templates/verification-report.md` — VERIFICATION.md structure

**Tooling:**
- `get-shit-done/bin/gsd-tools.js` — Main CLI tool
- `get-shit-done/bin/gsd-tools.test.js` — Node.js test suite

**Configuration:**
- `package.json` — npm package definition, dependencies, scripts
- `.planning/config.json` — User project configuration (created at init)

## Naming Conventions

**Files:**
- Commands: `{action}-{object}.md` (e.g., `plan-phase.md`, `execute-phase.md`, `new-project.md`)
- Agents: `gsd-{role}.md` (e.g., `gsd-planner.md`, `gsd-executor.md`)
- Workflows: `{action}-{object}.md` (matches commands 1:1)
- Templates: `{document-type}.md` (e.g., `project.md`, `state.md`, `roadmap.md`)
- References: `{topic}.md` (e.g., `checkpoints.md`, `tdd.md`)

**Directories:**
- User project phases: `{padded-number}-{slug}/` (e.g., `01-foundation/`, `02-features/`)
- Decimal phases: `{number}.{decimal}-{slug}/` (e.g., `02.1-hotfix/`)

**Phase Artifacts:**
- Plans: `{phase}-{plan:02d}-PLAN.md` (e.g., `01-01-PLAN.md`, `03-02-PLAN.md`)
- Summaries: `{phase}-{plan:02d}-SUMMARY.md`
- Research: `{phase}-RESEARCH.md`
- Context: `{phase}-CONTEXT.md`
- Verification: `{phase}-VERIFICATION.md`
- UAT: `{phase}-UAT.md`

## Where to Add New Code

**New Command:**
- Command definition: `commands/gsd/{command-name}.md`
- Orchestrator workflow: `get-shit-done/workflows/{command-name}.md`

**New Agent:**
- Agent definition: `agents/gsd-{agent-name}.md`
- Reference in command: `agent: gsd-{agent-name}` in command frontmatter

**New Template:**
- Template file: `get-shit-done/templates/{template-name}.md`
- Reference in agent: Use `@~/.claude/get-shit-done/templates/{template-name}.md`

**New Reference Document:**
- Reference file: `get-shit-done/references/{topic}.md`
- Reference in agent: Use `@~/.claude/get-shit-done/references/{topic}.md`

**New Tooling Command:**
- Implementation: `get-shit-done/bin/gsd-tools.js` (add new subcommand handler)
- Tests: `get-shit-done/bin/gsd-tools.test.js`

## Special Directories

**.planning/:**
- Purpose: User project state (created by `/gsd:new-project`)
- Generated: Yes
- Committed: No (gitignored by default in user projects)
- Contains: PROJECT.md, STATE.md, ROADMAP.md, phases/, config.json, codebase/, todos/

**.planning/phases/:**
- Purpose: Phase-specific artifacts (PLAN, SUMMARY, RESEARCH, CONTEXT, VERIFICATION, UAT)
- Generated: Yes (created during project lifecycle)
- Naming: `{padded-number}-{slug}/` (e.g., `01-foundation/`, `02-features/`, `02.1-hotfix/`)

**.planning/codebase/:**
- Purpose: Codebase analysis documents (created by `/gsd:map-codebase`)
- Generated: Yes
- Contains: STACK.md, INTEGRATIONS.md, ARCHITECTURE.md, STRUCTURE.md, CONVENTIONS.md, TESTING.md, CONCERNS.md

**.planning/todos/:**
- Purpose: Captured ideas and pending items
- Generated: Yes
- Contains: `pending/` (unprioritized), `organized/` (categorized)

**hooks/dist/:**
- Purpose: Compiled JavaScript for Claude Code integration
- Generated: Yes (from `hooks/src/` via `npm run build:hooks`)
- Committed: Yes

---

*Structure analysis: 2026-02-15*
