# ForgeKit Integration for GSD Checkpoint System

**Date:** 2026-02-16
**Status:** ✅ Implemented

## Overview

The checkpoint system now integrates with ForgeKit for graph-based context boundary detection. This allows agents to resume work more efficiently by querying the code graph to find exactly which files need to be read, rather than storing full snapshots or relying on heuristics.

## What is ForgeKit?

ForgeKit is a unified Rust SDK for code intelligence, created by the GSD project author. It provides:

- **Magellan**: Call graph indexing, symbol navigation
- **llmgrep**: Semantic code search
- **Mirage**: CFG analysis, path enumeration (Rust)
- **Splice**: Precision code editing

**Crates:**
- `forgekit-core` - Core API
- `forgekit-agent` - Agent integration
- `forgekit-runtime` - CLI runtime

**Backend:** SQLiteGraph with dual backend support:
- SQLite backend (stable, compatible)
- Native V3 backend (10-20x faster)

## Architecture

### Query Seeds Instead of Snapshots

Instead of storing full graph snapshots in checkpoints, we store **query seeds** - minimal information needed to reconstruct the context boundary at resume time:

```json
{
  "timestamp": "2026-02-16T15:00:00Z",
  "files_modified": ["src/service/UserService.ts"],
  "entry_points": ["main", "app.initialize"],
  "phase": "03",
  "plan": "01",
  "query_depth": 3,
  "graph_available": true,
  "graph_stats": {
    "files": 142,
    "symbols": 2840,
    "edges": 5600,
    "backend": "native-v3"
  },
  "exported_symbols": [
    {
      "file": "src/service/UserService.ts",
      "symbols": ["UserService", "createUser", "findUser"]
    }
  ]
}
```

### Context Boundary Reconstruction

When resuming from a checkpoint, the agent:

1. Loads the checkpoint with `graph_query_seeds`
2. Calls `queryContextBoundary()` which:
   - Adds modified files directly
   - Queries `refs_in` to find dependents (what calls modified code)
   - Queries `reachable` from entry points
   - Queries `usages` for each exported symbol
3. Returns precise list of files to read

## Files Created/Modified

### Created

- `get-shit-done/lib/checkpoint-graph-helper.js` - Graph helper module
  - `checkForgeKitAvailability()` - Check if graph tools available
  - `captureQuerySeeds()` - Capture seeds for checkpoint storage
  - `queryContextBoundary()` - Reconstruct context boundary
  - `findDependentsOfModified()` - Find files that depend on modified code
  - `findReachableFromEntryPoints()` - Find reachable code
  - `findExportedSymbols()` - List exported symbols in file
  - `findSymbolUsages()` - Find where symbols are used
  - `queryGraphStats()` - Get database statistics
  - `detectDrift()` - Detect code changes since checkpoint
  - `formatContextBoundarySummary()` - Format for HANDOFF signal

### Modified

- `get-shit-done/lib/checkpoint-writer.js` - Auto-captures graph seeds
- `get-shit-done/bin/gsd-tools.js` - Added `graph` command group

## CLI Commands

### Graph Operations

```bash
# Check ForgeKit availability
node gsd-tools.js graph status

# Capture query seeds manually
node gsd-tools.js graph seeds --files "src/service.ts,src/auth.ts" \
  --entry-points "main,app.initialize" --phase "03" --plan "01"

# Query context boundary from checkpoint
node gsd-tools.js graph boundary <checkpoint-id>

# Detect code drift since checkpoint
node gsd-tools.js graph drift <checkpoint-id>

# Find files that depend on modified files
node gsd-tools.js graph find-dependents "src/service.ts,src/auth.ts"

# Find code reachable from symbol
node gsd-tools.js graph reachable "main" --depth 3

# List exported symbols in file
node gsd-tools.js graph symbols "src/service/UserService.ts"

# Find usages of a symbol
node gsd-tools.js graph usages "createUser" --file "src/service/UserService.ts"
```

## Usage in Agent Workflows

### Writing Checkpoints (Automatic)

The `checkpoint-writer.js` now automatically captures graph seeds when `files_modified` is provided:

```javascript
const result = await writeCheckpoint(process.cwd(), {
  agent_id: currentAgentId,
  agent_type: 'gsd-executor',
  phase: '03',
  plan: '01',
  work_summary: 'Completed user service',
  pending_tasks: ['Add auth middleware'],
  files_modified: [
    'src/service/UserService.ts',
    'src/auth/JwtService.ts'
  ],
  entry_points: ['main', 'app.initialize'],  // Optional
  decisions_made: ['Use JWT for auth'],
  context_for_resume: {
    current_task: 4,
    next_file: 'src/auth/middleware.ts'
  }
});
```

Graph seeds are automatically merged into `context_for_resume.graph_query_seeds`.

### Resuming from Checkpoint

```javascript
const checkpoint = await loadCheckpoint(process.cwd(), checkpointId);
const seeds = checkpoint.context_for_resume?.graph_query_seeds;

if (seeds && seeds.graph_available) {
  const boundary = await queryContextBoundary(process.cwd(), seeds);

  console.log('Read these files:', boundary.files_to_read);
  console.log('Entry points:', boundary.entry_points);

  // Agent now reads exactly these files for context
  for (const file of boundary.files_to_read) {
    const content = await readFile(path.join(cwd, file));
    // Use for context...
  }
}
```

## Integration Points

### For Agent Authors

1. **When writing checkpoints:**
   - Always provide `files_modified` array
   - Optionally provide `entry_points` for better reachability
   - Graph seeds are captured automatically

2. **When resuming from checkpoint:**
   - Check for `context_for_resume.graph_query_seeds`
   - Call `queryContextBoundary()` if seeds exist
   - Read returned `files_to_read` for context
   - Fall back to reading all files in repo if no seeds

### For Orchestrators

Include graph boundary in HANDOFF signals:

```javascript
const boundary = await queryContextBoundary(cwd, seeds);
const summary = graphHelper.formatContextBoundarySummary(boundary);

// Include in HANDOFF signal
const handoff = generateHandoffSignal(checkpointId, agentType, {
  context_boundary: boundary,
  context_summary: summary
});
```

## Benefits

1. **Minimal storage:** Query seeds are tiny (~1KB) vs snapshots (~100KB+)
2. **Up-to-date:** Queries always return current graph state
3. **Precise:** Exact context boundary, no guesswork
4. **Fast:** Native V3 backend is 10-20x faster than SQLite
5. **Flexible:** Works even if graph changes between checkpoint and resume

## Setup

### For Projects Using GSD

1. **Install Magellan** (if not already installed):
   ```bash
   cargo install magellan
   ```

2. **Start the watcher**:
   ```bash
   cd /path/to/project
   magellan watch --root ./src --db .codemcp/codegraph.db --debounce-ms 500 &
   ```

3. **Verify it works**:
   ```bash
   node gsd-tools.js graph status
   ```

### For GSD Agents

No setup needed! The checkpoint system automatically:
- Detects if graph is available
- Captures seeds when possible
- Falls back gracefully if unavailable

## Future Enhancements

1. **Drift detection alerts**: Notify if graph changed significantly
2. **Incremental updates**: Update seeds without full recapture
3. **Multi-project graphs**: Support monorepo graphs
4. **Pub/Sub integration**: Real-time graph change notifications
5. **Splice integration**: Direct code editing via graph

## References

- ForgeKit: https://crates.io/crates/forgekit-core
- CLAUDE.md: `/home/feanor/Projects/CLAUDE.md` (Magellan/llmgrep usage)
- Checkpoint Integration: `CHECKPOINT-INTEGRATION-SUMMARY.md`
