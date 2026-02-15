# Codebase Concerns

**Analysis Date:** 2026-02-15

## Overview

This document catalogs technical debt, known issues, and areas requiring attention in the get-shit-done (GSD) project. GSD is a meta-prompting and spec-driven development system for Claude Code, OpenCode, and Gemini CLI.

## Critical Concerns

### Large Single-File Utilities

**Concern:** `get-shit-done/bin/gsd-tools.js` is a 4,600-line monolithic file containing all CLI utilities.

**Files:**
- `get-shit-done/bin/gsd-tools.js` (4,597 lines)

**Impact:**
- Difficult to maintain and navigate
- Single bug can break all utilities
- Token-heavy when referenced by agents
- Hard to test comprehensively

**Fix approach:** Consider modularizing into separate utilities:
- `gsd-tools-state.js` - State operations
- `gsd-tools-phase.js` - Phase operations
- `gsd-tools-verify.js` - Verification suite
- `gsd-tools-git.js` - Git operations

### Complex Installer Script

**Concern:** `bin/install.js` is 1,740 lines handling multi-runtime installation with frontmatter conversion.

**Files:**
- `bin/install.js` (1,739 lines)

**Impact:**
- Difficult to test edge cases
- Runtime-specific logic intertwined
- Error handling complexity

**Fix approach:** Extract runtime-specific handlers into modules, simplify main flow to orchestration.

### Agent Prompt Token Bloat

**Concern:** Several agent files exceed 1,000 lines, contributing to context bloat.

**Files:**
- `agents/gsd-debugger.md` (1,198 lines)
- `agents/gsd-planner.md` (1,157 lines)
- `agents/gsd-codebase-mapper.md` (761 lines)
- `agents/gsd-plan-checker.md` (622 lines)
- `agents/gsd-project-researcher.md` (618 lines)

**Impact:**
- Reduces effective context for actual work
- Slower agent spawning
- Higher API costs

**Fix approach:** Move reference material to external docs loaded via @-references, keep agents focused on process.

## Known Bugs & Workarounds

### Claude Code `classifyHandoffIfNeeded` Bug

**Issue:** Claude Code has a bug causing false agent failures.

**Files affected:** `commands/gsd/execute-phase.md`, `commands/gsd/quick.md`

**Workaround:** Execute-phase and quick workflows spot-check actual output before reporting failure.

**Reference:** CHANGELOG.md v1.17.0

### MCP Tool Access for Subagents

**Issue:** Subagents cannot access MCP tools (Context7, etc.) due to Claude Code bug #13898.

**Files affected:** Multiple agent files, workflow orchestrators

**Workaround:** Implemented workaround in GSD to enable MCP tool access.

**Reference:** CHANGELOG.md v1.9.5

### Context Window Scaling

**Issue:** Context bar was scaling incorrectly - showed 100% at actual 80% limit.

**Files affected:** `hooks/gsd-statusline.js`

**Status:** Fixed in v1.10.0

## Security Considerations

### execSync Usage with User Input

**Concern:** Several places use `execSync` with potentially unsafe string concatenation.

**Files:**
- `get-shit-done/bin/gsd-tools.js` - Git commands with file paths
- `hooks/gsd-check-update.js` - npm command (fixed, uses timeout)

**Risk:** Path injection if file paths contain malicious shell metacharacters.

**Current mitigation:** Some escaping in place (`replace(/[^a-zA-Z0-9._\-/]/g, '')`)

**Recommendations:**
- Audit all execSync calls for proper sanitization
- Consider using `spawn` with array arguments for better safety
- Add security tests for path handling

### API Key Exposure in Codebase Mapping

**Issue:** `/gsd:map-codebase` could accidentally commit API keys.

**Files affected:** `commands/gsd/map-codebase.md`, `agents/gsd-codebase-mapper.md`

**Status:** Fixed in v1.11.2 - added deny rules for sensitive files

**References:** CHANGELOG.md v1.11.2, `SECURITY.md`

### Uninstallation Side Effects

**Concern:** `--uninstall` removes files but must preserve user content.

**Files:** `bin/install.js` (uninstall function)

**Mitigation:** Uninstall only targets GSD-prefixed files, preserves user data.

**Risk:** Regressions could accidentally delete user content.

## Technical Debt

### Orphaned Hook Cleanup

**Issue:** Previous versions left orphaned hooks requiring manual cleanup.

**Files:** `bin/install.js`, `get-shit-done/workflows/diagnose-issues.md`

**Status:** Mostly addressed with automatic cleanup in v1.6.4

**Remaining:** Hardcoded orphan list (`gsd-notify.sh`, `statusline.js`, etc.) - should be versioned.

### Windows Path Handling

**Concern:** Backslash path handling inconsistencies across files.

**Files affected:** Multiple workflow and agent files

**Status:** Partially addressed with normalization in v1.16.0

**Ongoing:** Some paths still use hardcoded forward slashes assuming Unix.

### Double-Path Bug in Researcher

**Issue:** Researcher git add command had duplicate paths.

**Files affected:** `agents/gsd-project-researcher.md`

**Status:** Fixed (see CHANGELOG.md)

### Hardcoded Paths

**Concern:** Several files reference `~/.claude/get-shit-done/` directly instead of using resolved paths.

**Files:**
- `agents/gsd-executor.md` - line 22: `node ~/.claude/get-shit-done/bin/gsd-tools.js`
- Various workflow files

**Impact:** Breaks on non-standard installations or Windows

**Fix approach:** Use `$HOME/.claude/get-shit-done/` or detect via gsd-tools

## Removed Features (Tech Debt References)

### Codebase Intelligence System

**Removed in:** v1.9.2

**What was removed:**
- `/gsd:analyze-codebase` command
- `/gsd:query-intel` command
- SQLite graph database and sql.js dependency (21MB)
- Intel hooks (gsd-intel-*.js)
- Entity file generation

**Reason:** Overengineering concerns

**Files cleaned:**
- `agents/gsd-codebase-mapper.md` - References removed
- Various hook registrations

### ISSUES.md System

**Removed in:** v1.9.0

**Replaced by:** Phase-scoped UAT issues and TODOs

**Impact:** Breaking change for projects using old ISSUES.md format

### `/gsd:whats-new` Command

**Removed in:** v1.9.12

**Replaced by:** `/gsd:update` (shows changelog)

## Performance Concerns

### Token Usage in Workflows

**Issue:** Redundant file reads and context loading increased token usage.

**Status:** Significantly improved through:
- v1.15.0: Optimized workflow context loading (~5K-10K token reduction)
- v1.12.0: Condensed agent prompts (~22K characters removed)
- v1.14.0: Context-optimizing parsing commands

**Ongoing:** Some workflows still embed full file contents instead of paths.

### UAT File Write Performance

**Issue:** UAT file writes were done per-response.

**Status:** Fixed in v1.13.0 - now batched

## Dependency Concerns

### Minimal Dependencies (Positive)

**Current state:**
- Runtime: Node.js >=16.7.0
- Production dependencies: None (zero runtime deps)
- Dev dependencies: esbuild ^0.24.0

**Risk:** Low - excellent supply chain security posture

### esbuild Usage

**File:** `scripts/build-hooks.js`

**Purpose:** Bundling hooks for distribution

**Concern:** esbuild version pinned but infrequently updated

**Recommendation:** Periodic security audits of build dependencies

## Platform Compatibility

### Windows-Specific Issues

**Known issues:**
- SessionStart hook process detachment (fixed in v1.18.0)
- HEREDOC syntax incompatibility (fixed in v1.18.0)
- Console window flash during hooks (fixed in v1.9.7)
- Path separator inconsistencies (partially addressed)

**Files affected:**
- `hooks/gsd-check-update.js`
- `bin/install.js`
- `get-shit-done/bin/gsd-tools.js`

### WSL2/Non-TTY Terminals

**Issue:** Interactive prompts fail in non-TTY environments.

**Status:** Fixed in v1.6.4 - auto-detects and falls back to global install

## Test Coverage Gaps

### Limited Test Infrastructure

**Current state:**
- `get-shit-done/bin/gsd-tools.test.js` (2,033 lines, 22+ tests)
- Tests cover: gsd-tools CLI commands

**Not tested:**
- Installer logic (`bin/install.js`)
- Hook functionality
- Workflow orchestration
- Agent prompt validity
- Frontmatter conversion correctness

**Risk:** Regressions in untested areas

**Priority:** Medium (installer testing would be high value)

## Documentation Debt

### Template Proliferation

**Count:** ~119 markdown files

**Concern:** Keeping templates synchronized is challenging.

**Areas:**
- Multiple summary variants (minimal, standard, complex)
- Reference docs that may duplicate agent instructions
- Codebase templates that may not match all projects

**Status:** Actively maintained (CHANGELOG shows frequent doc updates)

### Outdated References

**Issue:** Some CHANGELOG entries reference removed/broken features.

**Examples:**
- gsd-gemini link (404) - removed in v1.11.2
- Dead gsd-researcher agent references

## Maintainability Concerns

### Thin Orchestrator Pattern

**Description:** Commands delegate to workflows, workflows delegate to agents.

**Benefit:** Reduced command file size by ~75%

**Concern:** Indirection makes debugging harder - error may originate three levels deep.

**Files affected:** All `commands/gsd/*.md`, `get-shit-done/workflows/*.md`, `agents/*.md`

### Configuration Complexity

**File:** `.planning/config.json`

**Settings:**
- model_profile (quality/balanced/budget)
- commit_docs (boolean)
- search_gitignored (boolean)
- branching_strategy (none/phase/milestone)
- Various template paths

**Concern:** Nested configuration with section.field structure can confuse users.

**Example:** `commit_docs` can be at root OR `planning.commit_docs`

### Version Management

**Files:**
- `package.json` (version)
- `get-shit-done/VERSION` (written at install time)
- npm registry (source of truth for updates)

**Concern:** Three sources of truth can diverge.

**Impact:** Update check may give false positives/negatives.

## Scaling Limits

### Project Size

**Current design optimized for:** Solo developers, small-to-medium projects

**Potential bottlenecks:**
- Large ROADMAP.md files (mitigated by milestone archiving)
- Phase renumbering cost (O(n) where n = future phases)
- Context loading for projects with many completed phases

**Mitigation:** Milestone archiving keeps ROADMAP.md constant-size

### Concurrent Debug Sessions

**Feature:** Multiple debug sessions supported via `DEBUG_DIR/`

**Limit:** Not explicitly bounded

**Risk:** Disk usage if sessions accumulate without cleanup

## Areas Needing Refactoring

### Model Profile Resolution

**Files:**
- `get-shit-done/bin/gsd-tools.js` (MODEL_PROFILES constant)
- `commands/gsd/set-profile.md`
- `agents/gsd-codebase-mapper.md` (line 136: budget='haiku' for codebase mapper)

**Concern:** Model profile tables scattered across multiple files.

**Fix approach:** Single source of truth in gsd-tools, referenced elsewhere.

### Frontmatter Conversion Logic

**Files:**
- `bin/install.js` - convertClaudeToOpencodeFrontmatter()
- `bin/install.js` - convertClaudeToGeminiAgent()

**Concern:** Complex regex-based parsing, edge cases likely.

**Recommendation:** Use proper YAML library (currently inline to avoid dependencies).

### Path Constants

**Issue:** Paths like `DEBUG_DIR=.planning/debug` repeated across files.

**Files:**
- `get-shit-done/workflows/diagnose-issues.md`
- `agents/gsd-debugger.md`

**Fix approach:** Centralize path constants in config or gsd-tools.

## Missing Critical Features

### None Critical

The project appears feature-complete for its stated purpose. gaps are typically:
- Niche runtime support (add as requested)
- Edge case handling (add as discovered)

---

*Concerns audit: 2026-02-15*
