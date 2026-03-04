# Graph Database Setup for GSD

## Requirements

- **magellan 2.4.5+** with SQLite backend
- **llmgrep 3.0.8+**

Install latest versions:
```bash
cargo install magellan --force
cargo install llmgrep --force
```

## Quick Start

```bash
# Run the setup script
bash setup-graph-db.sh
```

This will index:
- `get-shit-done/lib/` - Main source code
- `get-shit-done/test/` - Test files
- `get-shit-done/bin/` - CLI tools

## Current Status

After setup, you should see:
- **~24 files** indexed
- **~329 symbols**  
- **~1100+ references**
- **~900 calls**

## Using with GSD Agents

The graph integration is automatic. When agents write checkpoints:

```javascript
// Graph seeds are auto-captured
const result = await writeCheckpoint(cwd, {
  files_modified: ['get-shit-done/lib/checkpoint-writer.js'],
  // ...
});
```

When resuming from a checkpoint:

```bash
# Query exact files to read
node gsd-tools.js graph boundary <checkpoint-id>

# Returns files like:
# - get-shit-done/lib/checkpoint-writer.js
# - get-shit-done/lib/checkpoint-loader.js
# (plus any dependents)
```

## CLI Commands

```bash
# Check if graph is available
node gsd-tools.js graph status

# Get context boundary for checkpoint resumption
node gsd-tools.js graph boundary <checkpoint-id>

# Detect code changes since checkpoint
node gsd-tools.js graph drift <checkpoint-id>

# Manual seed capture
node gsd-tools.js graph seeds --files "lib/x.js,lib/y.js"

# Find dependents of modified files
node gsd-tools.js graph find-dependents "lib/checkpoint-writer.js"

# List exported symbols in file
node gsd-tools.js graph symbols "lib/checkpoint-writer.js"
```

## Stopping the Watcher

```bash
pkill -f 'magellan watch'
```

## Verification

```bash
# Check database status
magellan status --db .codemcp/codegraph.db

# List all indexed files
magellan files --db .codemcp/codegraph.db

# Search for symbols
llmgrep --db .codemcp/codegraph.db search --query "writeCheckpoint"
```
