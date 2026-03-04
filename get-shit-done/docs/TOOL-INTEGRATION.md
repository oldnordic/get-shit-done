# Tool Integration: magellan, llmgrep, splice, mirage

**Purpose:** Save 10-40x tokens by querying code graph instead of reading full files.

---

## When to Use Each Tool

| Task | Traditional | Your Tools | Token Savings |
|------|-------------|------------|---------------|
| Find symbol | Read file (5,000 tokens) | `magellan.find` (50 tokens) | **100x** |
| Search code | grep + Read (3,000 tokens) | `llmgrep.search` (100 tokens) | **30x** |
| Edit code | Edit + retry (2,000 tokens) | `splice.patch` (200 tokens) | **10x** |
| Understand flow | Read multiple files (10,000 tokens) | `mirage.paths` (500 tokens) | **20x** |

---

## magellan (Code Graph Queries)

### Use when:
- You need to find a symbol by name
- You need to see what calls a function
- You need to see what a function calls

### DON'T use Read for this!

```javascript
// WRONG: Reads entire file (~5,000 tokens)
const { Read } = require('@anthropic-ai/transform');
await Read({ file: 'src/auth.ts' });

// RIGHT: Query symbol only (~50 tokens)
const magellan = require('./lib/tools/magellan');
const result = magellan.find({
  db: '.codemcp/codegraph.db',
  name: 'authenticateUser'
});
// Returns: { name, kind, file_path, line, symbol_id }
```

### Commands:

**Find symbol:**
```bash
magellan find --db .codemcp/codegraph.db --name authenticateUser --output json
```

**Show references:**
```bash
magellan refs --db .codemcp/codegraph.db --name authenticateUser --path src/auth.rs --direction in
```

---

## llmgrep (Semantic Search)

### Use when:
- You need to search for code by meaning (not exact string)
- You need to find all usages of a pattern
- You need to search across multiple files

### DON'T use grep for this!

```javascript
// WRONG: Returns all matches, many irrelevant
const { Bash } = require('@anthropic-ai/transform');
await Bash({ command: 'grep -r "token" src/' });

// RIGHT: Returns top-k relevant results
const llmgrep = require('./lib/tools/llmgrep');
const results = llmgrep.search({
  db: '.codemcp/codegraph.db',
  query: 'JWT token validation',
  limit: 10
});
```

### Commands:

**Semantic search:**
```bash
llmgrep --db .codemcp/codegraph.db search --query "JWT token validation" --output json
```

---

## splice (Safe Refactoring)

### Use when:
- You need to rename a symbol
- You need to delete a function
- You need to patch code

### DON'T use Edit for this!

```javascript
// WRONG: String replacement, breaks often
const { Edit } = require('@anthropic-ai/transform');
await Edit({ file: 'src/auth.ts', old_string: '...', new_string: '...' });

// RIGHT: Span-safe, no breakage
const splice = require('./lib/tools/splice');
await splice.patch({
  db: '.codemcp/codegraph.db',
  file: 'src/auth.ts',
  symbol: 'authenticateUser',
  with: newImplementation
});
```

### Commands:

**Patch symbol:**
```bash
splice patch --db .codemcp/codegraph.db --file src/auth.ts --symbol authenticateUser --with 'new code'
```

**Delete symbol:**
```bash
splice delete --db .codemcp/codegraph.db --file src/auth.ts --symbol authenticateUser
```

---

## mirage (Path Analysis)

### Use when:
- You need to see execution paths through a function
- You need to find unreachable code
- You need to analyze control flow

### DON'T read full CFG!

```javascript
// WRONG: Read entire file to understand flow
const { Read } = require('@anthropic-ai/transform');
await Read({ file: 'src/auth.ts' });

// RIGHT: Get paths directly
const mirage = require('./lib/tools/mirage');
const paths = mirage.paths({
  db: '.codemcp/codegraph.db',
  function: 'authenticateUser'
});
```

### Commands:

**Show paths:**
```bash
mirage --db .codemcp/codegraph.db paths --function authenticateUser --output json
```

---

## Token Savings Summary

| Operation | Without Tools | With Tools | Savings |
|-----------|--------------|------------|---------|
| Find symbol | 5,000 | 50 | **100x** |
| Search code | 3,000 | 100 | **30x** |
| Edit code | 2,000 | 200 | **10x** |
| Understand flow | 10,000 | 500 | **20x** |

**Per agent: ~20,000 → ~850 tokens = 23x savings**

**For 100 agents: 2M → 85K tokens = 96% cost reduction**

---

## Example Workflow

```javascript
const magellan = require('./lib/tools/magellan');
const llmgrep = require('./lib/tools/llmgrep');
const splice = require('./lib/tools/splice');
const mirage = require('./lib/tools/mirage');
const { ToolStats } = require('./lib/tools');

const stats = new ToolStats();
const db = '.codemcp/codegraph.db';

// 1. Find symbol (50 tokens vs 5,000)
const symbol = magellan.find({ db, name: 'authenticateUser' });
stats.record('magellan', 50);

// 2. Search related code (100 tokens vs 3,000)
const related = llmgrep.search({ db, query: 'JWT validation', limit: 5 });
stats.record('llmgrep', 100);

// 3. Understand flow (500 tokens vs 10,000)
const paths = mirage.paths({ db, function: 'authenticateUser' });
stats.record('mirage', 500);

// 4. Patch code (200 tokens vs 2,000)
await splice.patch({ db, file: symbol.file_path, symbol: symbol.name, with: newCode });
stats.record('splice', 200);

// Report savings
console.log(`Total: ${stats.getTotalTokens()} tokens`);
console.log(`Estimated savings: ${stats.getEstimatedSavings()} tokens`);
```
