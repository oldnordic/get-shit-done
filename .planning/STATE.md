# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-02-15)

**Core value:** Agents never lose context or repeat work due to token exhaustion
**Current focus:** Phase 7 - Advanced Features (Planning Complete)

## Current Position

Phase: 09-checkpoint-test-explicit (Checkpoint System Validation)
Plan: 1 of 1 (Explicit Checkpoint Test)
Status: Plan 09-01 complete, Checkpoint test with service/repository/controller modules and comprehensive test suite
Last activity: 2026-02-16 — Completed 09-01 (Checkpoint Test - Full Module Implementation)

Progress: [█████████] 100% (23 of 23 plans complete, All phases including checkpoint test complete)

## Performance Metrics

**Velocity:**
- Total plans completed: 23
- Average duration: 4.6 min
- Total execution time: 1.76 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 01-database-foundation | 3 | 3 | 4min |
| 02-token-counting | 2 | 2 | 3min |
| 03-agent-checkpointing | 5 | 5 | 3min |
| 04-orchestrator-handoff | 4 | 4 | 4min |
| 05-multi-agent-coordination | 2 | 2 | 6min |
| 06-state-verification | 3 | 3 | 5min |
| 07-advanced-features | 3 | 3 | 10min |
| 08-real-world-feature | 1 | 1 | 31min |
| 09-checkpoint-test-explicit | 1 | 1 | 45min |

**Recent Trend:**
- Last 5 plans: 5.2min
- Trend: Advanced features in progress (compaction complete)

*Updated after each plan completion*
| Phase 09-checkpoint-test-explicit P01 | 45min | 5 tasks | 11 files |
| Phase 08-real-world-feature P01 | 31min | 5 tasks | 10 files |
| Phase 07-advanced-features P01 | 6min | 3 tasks | 5 files |
| Phase 06-state-verification P03 | 3min | 1 task | 1 file |
| Phase 06-state-verification P02 | 4min | 4 tasks | 4 files |
| Phase 06-state-verification P01 | 8min | 4 tasks | 4 files |
| Phase 05-multi-agent-coordination P02 | 5min | 4 tasks | 7 files |
| Phase 07 P02 | 12min | 3 tasks | 4 files |
| Phase 07 P03 | 12min | 4 tasks | 4 files |

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- **better-sqlite3 chosen over node:sqlite**: Stable synchronous API vs experimental built-in requiring flag
- **WAL mode enabled by default**: Prevents database locking in concurrent agent spawn scenarios
- **Three-table schema design**: agent_handoffs (checkpoints), agent_sessions (lifecycle), agent_messages (future pub/sub)
- **Automatic checkpoint_id generation**: Uses randomUUID() when caller doesn't provide checkpoint_id
- **Transactional checkpoint saves**: Both agent_handoffs and agent_sessions updated atomically
- **Dual-mode token counting**: SDK primary with character estimation fallback for zero-API scenarios
- **Token counting BEFORE save**: Count tokens before database insert to prevent bloated checkpoints
- **85K checkpoint threshold**: 42.5% of 200K context leaves 115K buffer for model response
- **Checkpoint v2 schema**: Extended v1 with error context fields (last_error, failed_step, retry_count)
- **checkpoint-writer.js module**: Agent utilities for checkpoint writes with validation and token counting
- **gsd-tools write-for-agent**: CLI command for orchestrators to write agent checkpoints
- **HANDOFF signal format**: Standardized "## HANDOFF" markdown for orchestrator detection
- **handoff-signaler.js module**: generateHandoffSignal() creates, parseHandoffSignal() extracts handoff data
- **Bold field names**: **Agent:**, **Checkpoint ID:**, etc. for regex-based parsing
- **Table format for structured data**: completed_tasks and current_task use markdown tables
- **JSON block for context**: context_for_resume embedded as ```json code block
- **Agent checkpoint protocol**: All 7 agent types support checkpoint writing with token budget detection
- **Token budget check before expensive ops**: shouldCheckpoint() called before file reads, agent spawns, multiple tool calls
- **Agent-specific context_for_resume**: Each agent type preserves relevant state for continuation (executor: tasks, planner: dependency_graph, researcher: sources, verifier: checks, mapper: structure, debugger: error context)
- **Error checkpoint pattern**: writeErrorCheckpoint() with last_error, failed_step, retry_count for recovery
- **Error context database persistence**: agent_handoffs table includes last_error, failed_step, retry_count columns (schema v2)
- **Schema migration pattern**: ALTER TABLE ADD COLUMN with idempotency check for safe database upgrades
- **Orchestrator HANDOFF detection**: execute-phase.md and plan-phase.md check agent responses for ## HANDOFF header
- **parseHandoffSignal() in orchestrator**: Extracts agentType, checkpointId, workSummary, pendingTasks, contextForResume
- **Detection timing**: HANDOFF parsing happens AFTER agent task completion, not during
- **Error handling for HANDOFF**: Log failures but continue normal completion flow
- **--resume-checkpoint flag**: init execute-phase and init plan-phase support loading checkpoint data from database
- **Checkpoint data in init JSON**: checkpoint_data field contains parsed checkpoint object with all fields
- **Continuation agent spawn pattern**: Fresh agent with continuation_prompt template embedding checkpoint context
- **Fresh agent over resume**: Explicit state via continuation_prompt more reliable than resume parameter
- **HANDOFF loop integration**: detect -> parse -> spawn -> resume flow documented in both orchestrator workflows
- **Generation tracking limits**: Max 5 generations for executor agents, max 3 for planning agents
- **Continuation uses same model**: Continuation agents use same model profile as original agent
- **Orchestrator context efficiency**: Store only checkpoint_id, not full checkpoint data, to prevent orchestrator bloat
- [Phase 04]: Agent HANDOFF return protocol: writeCheckpoint() -> generateHandoffSignal() -> return — Agents need explicit instructions for when and how to return HANDOFF signals
- [Phase 04]: Orchestrator HANDOFF handling: detect -> parse -> spawn -> resume — Orchestrators need complete flow documentation for handoff handling
- [Phase 04]: Generation limits: 5 for executors, 3 for planners — Prevent infinite handoff loops while allowing legitimate multi-generation work
- [Phase 05]: Thread ID nullable in v3 schema — Allows backward compatibility with v2 checkpoints, threads optional for single-agent workflows
- [Phase 05]: Agent sequence as JSON string — SQLite doesn't have native JSON array type, storing as string and parsing on read is simpler than separate junction table
- [Phase 05]: Thread status state machine — Prevents invalid transitions (e.g., complete -> active) via ValidTransitions object
- [Phase 05]: CLI --raw flag for JSON output — Enables programmatic consumption vs human-readable formatted output
- [Phase 05]: Schema v4 thread_approvals table — Approval workflow with foreign keys to checkpoint_threads and agent_handoffs
- [Phase 05]: Approval status enum — pending, approved, rejected for state machine
- [Phase 05]: Approval type enum — human-verify, decision, human-action mapping to checkpoint types
- [Phase 05]: WAITING_APPROVAL from CREATED — Allows first checkpoint to require approval before any work is committed
- [Phase 05]: ## APPROVAL_REQUIRED header — Follows HANDOFF pattern for orchestrator detection
- [Phase 05]: Context formatted by approval type — human-verify shows what_built/how_to_verify, decision shows options, human-action shows instructions
- [Phase 05]: Approval workflow in orchestrators — execute-phase, plan-phase, execute-plan all document approval flow
- [Phase 06]: Verification errors block checkpoint write - ensures only valid state persisted
- [Phase 06]: Large file threshold at 10MB with partial hashing of first/last 1MB
- [Phase 06]: self_check nullable in v4 schema for backward compatibility
- [Phase 06]: Schema v5 self_check column - nullable column for verification data persistence
- [Phase 06]: Checkpoint verification on resume - loadCheckpoint verifies state before return
- [Phase 06]: Auto-repair requires GSD_AUTO_REPAIR - safety flag prevents accidental checkpoint updates
- [Phase 06]: CheckpointVerificationError with mismatches - detailed diagnostic for drift detection
- [Phase 06]: Verification failures block resume - agents cannot continue from invalid state
- [Phase 06]: Schema v5 self_check column - nullable column for verification data persistence
- [Phase 06]: Auto-repair requires GSD_AUTO_REPAIR - safety flag prevents accidental checkpoint updates
- [Phase 06]: CheckpointVerificationError with mismatches - detailed diagnostic for drift detection
- [Phase 06]: Self-check data persistence - JSON.stringify(selfCheckData) || null in checkpoint INSERT statement
- [Phase 06]: Verification workflow complete - compute at write time, re-verify at load time
- [Phase 07]: Schema v6 compaction columns - compacted_from (JSON array), compacted_at (timestamp), is_summary (INTEGER boolean)
- [Phase 07]: Progressive compaction threshold - DEFAULT_COMPACT_THRESHOLD=10 checkpoints, DEFAULT_KEEP_RECENT=3
- [Phase 07]: Rollback branch prefix - 'gsd/rollback/' + checkpointId.slice(0,8) for safe time travel exploration
- [Phase 07]: Time travel git restoration - git reset --hard to checkpoint's commit_hash from self_check.git
- [Phase 07]: Orphan detection pattern - LEFT JOIN to find checkpoints with resumed_at IS NULL older than 24 hours
- [Phase 07]: Auto-compaction trigger - AUTO_COMPACT_THRESHOLD=75000 (75K) or AUTO_COMPACT_PERCENTAGE=0.75 (75%)
- [Phase 07]: Legacy migration batching - default batchSize=10 for safe JSON to database conversion
- [Phase 07]: Compaction archives original checkpoints (status='archived') instead of deleting for recovery capability
- [Phase 07]: DEFAULT_COMPACT_THRESHOLD=10 with DEFAULT_KEEP_RECENT=3 preserves recent context while reducing history
- [Phase 07]: JSON array storage for compacted_from in SQLite (no native JSON array type)
- [Phase ?]: Auto-compaction at 75K tokens (37.5% of 200K context) prevents exhaustion
- [Phase ?]: Orphan age threshold of 24 hours avoids false positives on recent checkpoints
- [Phase ?]: Migration batching at 10 entries balances progress with database safety
- [Phase ?]: Dry-run mode for all destructive operations enables preview
- [Phase 09]: better-sqlite3 for synchronous SQLite operations - Chose stable synchronous API over experimental node:sqlite
- [Phase 09]: Soft delete pattern for data retention - status='deleted' with deleted_at timestamp
- [Phase 09]: Custom error hierarchy with AppError base class - Typed errors for consistent handling
- [Phase 09]: Factory functions for module instantiation - createService(), createRepository(), createController()
- [Phase 09]: Jest test framework with 70% coverage threshold - Realistic target for comprehensive testing

### Pending Todos

None yet.

### Blockers/Concerns

None yet.

## Session Continuity

Last session: 2026-02-16
Stopped at: Completed 09-01 (Checkpoint Test - Full Module Implementation)
Resume file: .planning/phases/09-checkpoint-test-explicit/09-01-SUMMARY.md
