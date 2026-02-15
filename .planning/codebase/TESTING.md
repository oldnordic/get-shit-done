# Testing Patterns

**Analysis Date:** 2026-02-15

## Test Framework

**Runner:**
- Node.js built-in test runner (`node:test`)
- Native to Node.js v16.7.0+
- Config: None required (uses built-in module)

**Assertion Library:**
- `node:assert` (Node.js built-in)
- Used via `require('node:assert')`

**Run Commands:**
```bash
# Run all tests
npm test

# Direct invocation
node --test get-shit-done/bin/gsd-tools.test.js

# From package.json scripts
npm run build:hooks  # Build hooks before running tests
npm test             # Runs the test file
```

**Build before test:**
- `prepublishOnly` script runs `npm run build:hooks`
- Ensures `hooks/dist/` files are available

## Test File Organization

**Location:**
- Tests live alongside source code: `get-shit-done/bin/gsd-tools.test.js`
- Mirror structure of source file

**Naming:**
- Source: `gsd-tools.js` -> Test: `gsd-tools.test.js`
- Pattern: `{basename}.test.js`

**Test structure:**
```
get-shit-done/bin/
├── gsd-tools.js       # Source (~1900 lines)
└── gsd-tools.test.js  # Tests (~2000 lines)
```

## Test Structure

**Suite organization:**
```javascript
const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// Helper function at top
function runGsdTools(args, cwd = process.cwd()) {
  try {
    const result = execSync(`node "${TOOLS_PATH}" ${args}`, {
      cwd,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    return { success: true, output: result.trim() };
  } catch (err) {
    return {
      success: false,
      output: err.stdout?.toString().trim() || '',
      error: err.stderr?.toString().trim() || err.message,
    };
  }
}

// Describe blocks group related tests
describe('command-name', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = createTempProject();
  });

  afterEach(() => {
    cleanup(tmpDir);
  });

  test('specific behavior', () => {
    const result = runGsdTools('command args', tmpDir);
    assert.ok(result.success, `Command failed: ${result.error}`);
    // Assertions...
  });
});
```

**Patterns observed:**
- `beforeEach` creates temp directory structure
- `afterEach` cleans up temp directories
- Helper function wraps CLI execution
- Tests verify both success and failure cases

## Test Isolation

**Temp directory creation:**
```javascript
function createTempProject() {
  const tmpDir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'gsd-test-'));
  fs.mkdirSync(path.join(tmpDir, '.planning', 'phases'), { recursive: true });
  return tmpDir;
}

function cleanup(tmpDir) {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
```

**File setup:**
- Each test creates its own file structure in temp dir
- Uses `path.join(tmpDir, '.planning', ...)` for GSD files
- Cleanup ensures no state between tests

## Assertion Patterns

**Common assertions:**
```javascript
// Success/failure
assert.ok(result.success, `Command failed: ${result.error}`);
assert.ok(!result.success, 'should fail');

// Output content
const output = JSON.parse(result.output);
assert.strictEqual(output.field, expected);

// File existence
assert.ok(fs.existsSync(expectedPath), 'file should exist');
assert.ok(!fs.existsSync(oldPath), 'old file should not exist');

// Array contents
assert.deepStrictEqual(output.array, expected, 'arrays should match');

// String inclusion
assert.ok(output.includes('expected text'), 'should contain text');
```

**JSON parsing:**
```javascript
const output = JSON.parse(result.output);
assert.strictEqual(output.phase, '01');
```

## Test Categories

**Commands tested (from test suite):**

1. **history-digest** - Phase summary aggregation
2. **phases list** - Phase directory enumeration
3. **roadmap get-phase** - ROADMAP.md parsing
4. **phase next-decimal** - Decimal phase calculation
5. **phase-plan-index** - Plan file analysis
6. **state-snapshot** - STATE.md extraction
7. **summary-extract** - SUMMARY.md frontmatter parsing
8. **init commands** - Context initialization with --include flags
9. **roadmap analyze** - Roadmap status checking
10. **phase add** - Phase appending
11. **phase insert** - Decimal phase insertion
12. **phase remove** - Phase deletion with renumbering
13. **phase complete** - Phase marking
14. **milestone complete** - Milestone archiving
15. **validate consistency** - Phase/ROADMAP sync checking
16. **progress** - Progress rendering (json/table/bar)
17. **todo complete** - Todo state transition
18. **scaffold** - Template file generation

## Error Testing

**Failure case patterns:**
```javascript
test('fails for nonexistent todo', () => {
  const result = runGsdTools('todo complete nonexistent.md', tmpDir);
  assert.ok(!result.success, 'should fail');
  assert.ok(result.error.includes('not found'), 'error mentions not found');
});

test('malformed SUMMARY.md skipped gracefully', () => {
  // Create valid and invalid files
  const result = runGsdTools('history-digest', tmpDir);
  assert.ok(result.success, `Command should succeed despite malformed files: ${result.error}`);
  // Verify valid content extracted
});
```

**Patterns:**
- Test both error conditions and graceful degradation
- Verify error messages are informative
- Ensure system continues with partial failures

## Edge Cases Tested

**Numbering and sorting:**
- Decimal phases (01.1, 01.2, 02.1)
- Out-of-order directory creation
- Gaps in phase numbering
- Single-digit vs zero-padded numbers

**File state:**
- Missing files return appropriate errors
- Empty directories handled correctly
- Partial frontmatter (missing optional fields)
- Malformed YAML (broken arrays, unclosed brackets)

**Data formats:**
- Inline arrays vs YAML arrays
- Nested frontmatter fields
- Empty/null values
- Special characters in paths

## Coverage

**Target:** Not explicitly defined

**Coverage areas:**
- CLI command execution (all gsd-tools subcommands)
- File I/O operations
- JSON parsing and validation
- Frontmatter extraction
- File renumbering operations
- Template generation

**View coverage:**
- No coverage reporting tool configured
- Test file is comprehensive for gsd-tools functionality
- ~2000 lines of tests for ~1900 lines of source

## Manual Testing Procedures

**Installation testing:**
```bash
# Test install script
node bin/install.js --help

# Local install for testing
node bin/install.js --claude --local

# Verify commands work
claude  # then run /gsd:help
```

**Update testing:**
```bash
# Test update flow
npx get-shit-done-cc@latest

# Check update notification appears
```

**Cross-platform testing:**
- Code includes Windows path handling (backslash normalization)
- Detached process spawning for Windows hooks
- Tilde expansion for environment variables

## Integration Testing

**End-to-end workflow tested manually:**
1. `/gsd:new-project` - Initialize project
2. `/gsd:plan-phase 1` - Create plans
3. `/gsd:execute-phase 1` - Execute plans
4. `/gsd:verify-work 1` - User acceptance testing
5. `/gsd:complete-milestone` - Archive milestone

**No automated integration tests:**
- Integration testing done through manual CLI usage
- Each command has corresponding workflow that orchestrates subagents

## Quality Assurance

**Multi-runtime support:**
- Installer supports Claude Code, OpenCode, Gemini CLI
- Tests don't cover runtime-specific behavior
- Manual testing required for each runtime

**Verification commands:**
- `verify plan-structure` - Validates PLAN.md format
- `verify phase-completeness` - Checks phase completion
- `verify references` - Validates @ references
- `verify commits` - Checks git commit history
- `verify artifacts` - Verifies files exist
- `verify key-links` - Checks code connections

## Test Data

**Fixture pattern:**
- No separate fixture files
- Test data created inline in each test
- Uses temp directories for isolation
- File content defined as template strings in test code

**Example:**
```javascript
fs.writeFileSync(
  path.join(tmpDir, '.planning', 'ROADMAP.md'),
  `# Roadmap v1.0

### Phase 1: Foundation
**Goal:** Set up infrastructure

### Phase 2: API
**Goal:** Build REST API
`
);
```

## CI/CD

**GitHub Actions:**
- Single workflow: `.github/workflows/auto-label-issues.yml`
- Only labels new issues - no automated testing
- No test execution on PR/merge
- Manual testing required before releases

**Release process:**
- `npm run build:hooks` builds distributable hooks
- `prepublishOnly` ensures build runs before publish
- Manual testing expected before version bump

## Known Testing Gaps

**Not tested:**
- Agent execution (requires Claude Code runtime)
- Workflow orchestration (requires AI agent spawning)
- Hook execution (SessionStart, statusline)
- Runtime-specific behavior (Claude vs OpenCode vs Gemini)
- Update notifications and version checking
- Interactive prompts (require TTY)

**Partially tested:**
- Installer logic (manual testing)
- Uninstall behavior (manual testing)
- Path resolution on different OSes

---

*Testing analysis: 2026-02-15*
