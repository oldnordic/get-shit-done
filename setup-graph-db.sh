#!/bin/bash
# Setup Magellan graph database for GSD project
# Requires magellan 2.4.5+ with SQLite backend

set -e

PROJECT_ROOT="/home/feanor/Projects/get-shit-done"
cd "$PROJECT_ROOT"

# Kill existing watchers
echo "Stopping any existing magellan watchers..."
pkill -f "magellan watch" 2>/dev/null || true
sleep 2

# Remove old database
echo "Removing old database..."
rm -rf .codemcp
mkdir -p .codemcp

# Start watchers for key directories
echo "Starting magellan watchers for GSD code..."
echo "  Indexing: get-shit-done/lib/"
echo "  Indexing: get-shit-done/test/"
echo "  Indexing: get-shit-done/bin/"

# Start lib/ watcher
magellan watch --root ./get-shit-done/lib --db .codemcp/codegraph.db --debounce-ms 500 >/dev/null 2>&1 &
sleep 6

# Start test/ watcher
magellan watch --root ./get-shit-done/test --db .codemcp/codegraph.db --debounce-ms 500 >/dev/null 2>&1 &
sleep 4

# Start bin/ watcher
magellan watch --root ./get-shit-done/bin --db .codemcp/codegraph.db --debounce-ms 500 >/dev/null 2>&1 &
sleep 4

echo ""
echo "=== Graph Database Status ==="
magellan status --db .codemcp/codegraph.db 2>&1 | grep -E "^(files|symbols|references|calls):" || true

echo ""
echo "=== Indexed Files ==="
magellan files --db .codemcp/codegraph.db --output json 2>/dev/null | \
  jq -r '.data.files[]' | sed 's|.*/get-shit-done/||' | sort

echo ""
echo "Graph database ready at: .codemcp/codegraph.db"
echo "To stop the watcher later, run: pkill -f 'magellan watch'"
