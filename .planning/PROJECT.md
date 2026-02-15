# GSD Agent Handoff System

## What This Is

A state persistence and handoff system for GSD agents that enables work to continue across 100k token context limits. When an agent approaches its token limit (~85k tokens), it writes a structured checkpoint to a SQLite database and returns a handoff signal. The orchestrator can then spawn a fresh agent that resumes from the checkpoint, continuing exactly where the previous agent left off.

## Core Value

Agents never lose context or repeat work due to token exhaustion. Long-running operations complete reliably through checkpoint-based handoffs.

## Requirements

### Validated

GSD is a mature CLI tool with established workflows:
- **Commands** - User-facing slash commands defined in markdown frontmatter (`commands/gsd/*.md`)
- **Workflows** - Orchestrator patterns coordinating multi-agent operations (`get-shit-done/workflows/*.md`)
- **Agents** - Specialized subagents for research, planning, execution, verification (`agents/*.md`)
- **Tooling** - `gsd-tools.js` provides state management, git operations, validation
- **Zero runtime deps** - Pure Node.js standard library, excellent supply chain posture

### Active

- [ ] **HANDOFF-01**: Agents write structured checkpoints to `.planning/agents.db` SQLite database
- [ ] **HANDOFF-02**: Checkpoints contain: work_summary, pending_tasks, context_for_next_agent, decisions_made, files_modified
- [ ] **HANDOFF-03**: Agent auto-detects token limit (~85k) and initiates checkpoint
- [ ] **HANDOFF-04**: Agent returns `## HANDOFF` signal with agent_id for orchestrator to spawn continuation
- [ ] **HANDOFF-05**: gsd-tools.js provides `saveCheckpoint()`, `loadCheckpoint()`, `listHandoffs()` functions
- [ ] **HANDOFF-06**: Orchestrator spawns new agent with `resume: agent_id` parameter
- [ ] **HANDOFF-07**: Resuming agent loads checkpoint and continues from exact state
- [ ] **HANDOFF-08**: Handoff system works for all agent types (executor, planner, researcher, verifier, mapper)
- [ ] **HANDOFF-09**: Checkpoint schema supports structured JSON for reliable state transfer
- [ ] **HANDOFF-10**: Database schema: agent_handoffs table, agent_messages table for pub/sub pattern

### Out of Scope

- **Real-time synchronization** - No need for concurrent agents to share state during execution
- **Distributed coordination** - Single-machine orchestrator pattern, no multi-agent coordination
- **Complex serialization** - Keep checkpoint schema simple (JSON), avoid full agent state serialization
- **Alternative backends** - SQLite only, no Redis, PostgreSQL, or other databases

## Context

**Current GSD Architecture:**
- Orchestrator-Agent pattern: Commands delegate to workflows, workflows spawn specialized agents
- Wave-based execution: Independent plans run in parallel via `Task()` tool
- State persistence: `.planning/` folder with STATE.md, PROJECT.md, ROADMAP.md, SUMMARY.md
- Fresh context per agent: Each `Task()` call gets new 200k token context window
- Token exhaustion problem: When agent hits 100k tokens, work is incomplete, next agent starts fresh

**Existing Checkpoint Pattern:**
- `gsd-debugger` uses `.planning/debug/` for checkpoint-based debugging
- Checkpoint format: YAML frontmatter + markdown body
- Resumption: Orchestrator spawns new agent with checkpoint context

**Why SQLite for Handoffs:**
- Structured queries (find checkpoints by agent_id, phase, timestamp)
- Pub/sub pattern for agent communication (optional future use)
- Single source of truth for all agent state
- Better than markdown files for machine-readable state transfer

## Constraints

- **Backward Compatibility**: Existing workflows must continue working without handoff system
- **Zero Runtime Dependencies**: Use Node.js built-in `sqlite` module (Node 22+) or `better-sqlite3` if needed
- **Minimal Token Overhead**: Checkpoint writing/reading must be token-efficient
- **90k Token Waves**: Each wave of work must fit in ~90k tokens to allow handoff overhead
- **Schema Stability**: Checkpoint schema must be stable across GSD versions

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| SQLite database | Structured queries, pub/sub ready, zero runtime deps | — Pending |
| Auto-detect token limit | Agent self-monitors, no orchestrator overhead | — Pending |
| Structured JSON checkpoints | Machine-readable, reliable parsing | — Pending |
| Agent returns HANDOFF signal | Explicit orchestrator communication pattern | — Pending |
| .planning/agents.db location | Keeps state together, git-ignored | — Pending |
| Universal agent support | All agents benefit from handoff capability | — Pending |

---
*Last updated: 2026-02-15 after initialization*
