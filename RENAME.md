# GSD → Pathfinder Rebrand Guide

## Overview

This document tracks the migration from GSD (Get Shit Done) to **Pathfinder** - a graph-aware agent handoff system.

## Why Pathfinder?

- **Navigation metaphor**: Helps AI agents navigate complex codebases
- **Precision**: Finds precise paths through code, not brute force
- **Graph-first**: Uses code graph for intelligent context assembly

## Files Renamed

| Old Name | New Name |
|----------|----------|
| `agents/gsd-executor-v2.md` | `agents/pathfinder-executor.md` |
| `agents/gsd-executor-v2.test.md` | `agents/pathfinder-executor.test.md` |

## Files To Rename (Manual)

| Old Path | New Path |
|----------|----------|
| `bin/gsd-tools.js` | `bin/pathfinder-tools.js` |
| `get-shit-done/` | `pathfinder/` (main directory) |
| `.claude/get-shit-done/` | `.claude/pathfinder/` (global install) |

## Content Updates Needed

### 1. CLI Tool (`bin/gsd-tools.js` → `bin/pathfinder-tools.js`)

Update help text references:
- `gsd-tools` → `pathfinder-tools`
- `GSD` → `Pathfinder`
- Command examples

### 2. Database & Config Files

| Old | New |
|-----|-----|
| `.planning/agents.db` | `.planfinder/context.db` (optional) |
| `~/.cache/forge/` | Keep as-is (shared with other tools) |

### 3. Agent Specifications

Update all agent specs:
- Tool references: `gsd-tools.js` → `pathfinder-tools.js`
- Documentation references

### 4. Package Files

Update `package.json`:
```json
{
  "name": "pathfinder",
  "description": "Graph-aware agent handoff system",
  "bin": {
    "pathfinder": "./bin/pathfinder-tools.js"
  }
}
```

## Quick Rebrand Checklist

```bash
# 1. Rename main directories
mv get-shit-done pathfinder
mv bin/gsd-tools.js bin/pathfinder-tools.js

# 2. Update all internal references
find . -type f -name "*.js" -o -name "*.md" | xargs sed -i 's/gsd-tools/pathfinder-tools/g'
find . -type f -name "*.js" -o -name "*.md" | xargs sed -i 's/GSD Executor/Pathfinder Executor/g'

# 3. Update package.json
# (Manual - see above)

# 4. Test
node bin/pathfinder-tools.js smart status
```

## API Changes (None)

The JavaScript API remains unchanged:

```javascript
// These stay the same:
const { ForgeService } = require('./lib/forge-service');
const { SmartContextManager } = require('./lib/smart-context');
const { loadCheckpointWithSmartContext } = require('./lib/checkpoint-loader-smart');
```

## CLI Changes

| Old Command | New Command |
|-------------|-------------|
| `gsd-tools smart status` | `pathfinder-tools smart status` |
| `gsd-tools smart find` | `pathfinder-tools smart find` |
| `gsd-tools checkpoint write` | `pathfinder-tools checkpoint write` |

## Testing After Rebrand

```bash
# Run all test suites
node pathfinder/lib/forge-service.test.js
node pathfinder/lib/smart-context.test.js
node pathfinder/lib/checkpoint-loader-smart.test.js

# Test CLI
node pathfinder/bin/pathfinder-tools.js smart status --raw
```

## Documentation Updates

- [ ] README.md - Replace all GSD references
- [ ] CHANGELOG.md - Add rebrand notice
- [ ] Agent specs - Update tool paths
- [ ] USAGE_GUIDE.md - Update command examples

## Fork Notes

Since this is a fork from GSD:
- Original: https://github.com/glittercowboy/get-shit-done
- This fork: Graph-aware evolution with database-backed checkpoints
- Key difference: Uses forge_py (magellan/llmgrep/mirage) instead of file-based context

## Timeline

1. ✅ Core implementation (Patches 1-12)
2. ⏳ Rebrand to Pathfinder (this file)
3. ⏳ Clean up legacy GSD references
4. ⏳ New repository setup
5. ⏳ Documentation refresh

---

**Status**: Core Pathfinder implementation complete. Ready for full rebrand.
