/**
 * Forge Service - Node.js wrapper for forge_py
 * 
 * Provides graph-aware code intelligence without manual file reads.
 * Uses forge_py Python bindings via subprocess.
 * 
 * @module get-shit-done/lib/forge-service
 */

const { spawn } = require('child_process');
const path = require('path');

// Python executable with forge_py installed
const FORGE_PYTHON = "/home/feanor/Projects/forge_py/.venv/bin/python";

/**
 * Execute Python code via forge_py
 * @param {string} code - Python code to execute
 * @returns {Promise<Object>} - Parsed JSON result
 */
async function runForgePy(code) {
  return new Promise((resolve, reject) => {
    const python = spawn(FORGE_PYTHON, ['-c', code], {
      stdio: ['pipe', 'pipe', 'pipe']
    });
    
    let stdout = '';
    let stderr = '';
    
    python.stdout.on('data', (data) => {
      stdout += data.toString();
    });
    
    python.stderr.on('data', (data) => {
      stderr += data.toString();
    });
    
    python.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`forge_py failed: ${stderr || stdout}`));
      } else {
        try {
          // Try to parse JSON from last line (in case of print statements)
          const lines = stdout.trim().split('\n');
          const lastLine = lines[lines.length - 1];
          resolve(JSON.parse(lastLine));
        } catch (e) {
          resolve({ raw: stdout.trim() });
        }
      }
    });
    
    python.on('error', (err) => {
      reject(new Error(`Failed to spawn forge_py: ${err.message}`));
    });
    
    python.stdin.end();
  });
}

/**
 * Forge Service class
 * Wraps forge_py magellan, llmgrep, mirage, splice modules
 */
class ForgeService {
  constructor() {
    // Cache for repeated queries
    this._cache = new Map();
  }
  
  /**
   * Check if forge_py is available
   * @returns {Promise<{available: boolean, forgePyAvailable: boolean, error?: string}>}
   */
  async checkAvailability() {
    try {
      const result = await runForgePy(`
import json
try:
    from forge_py import magellan
    print(json.dumps({"forgePyAvailable": True}))
except ImportError as e:
    print(json.dumps({"forgePyAvailable": False, "error": str(e)}))
`);
      return {
        available: result.forgePyAvailable,
        forgePyAvailable: result.forgePyAvailable,
        error: result.error
      };
    } catch (err) {
      return {
        available: false,
        forgePyAvailable: false,
        error: err.message
      };
    }
  }
  
  /**
   * Index a workspace
   * @param {string} workspacePath - Path to workspace root
   * @param {string} dbName - Database name
   * @returns {Promise<{success: boolean, symbolsIndexed: number}>}
   */
  async indexWorkspace(workspacePath, dbName) {
    const result = await runForgePy(`
import json
from forge_py import magellan

result = magellan.index(${JSON.stringify(workspacePath)}, ${JSON.stringify(dbName)})
print(json.dumps({
    "success": result.success,
    "symbolsIndexed": result.symbols_indexed
}))
`);
    return result;
  }
  
  /**
   * Find symbols by name
   * @param {string} query - Symbol name or pattern
   * @param {string} dbName - Database name
   * @param {Object} options - Query options
   * @returns {Promise<Array<{name: string, kind: string, file_path: string, line: number}>>}
   */
  async findSymbols(query, dbName, options = {}) {
    const { kind, file_filter, limit = 50 } = options;
    
    // Build Python kwargs only for defined values
    const pyArgs = [`query=${JSON.stringify(query)}`, `db_name=${JSON.stringify(dbName)}`];
    if (kind !== undefined) pyArgs.push(`kind=${JSON.stringify(kind)}`);
    if (file_filter !== undefined) pyArgs.push(`file_filter=${JSON.stringify(file_filter)}`);
    pyArgs.push(`limit=${limit}`);
    
    const result = await runForgePy(`
import json
from forge_py import magellan

symbols = magellan.find_symbols(${pyArgs.join(', ')})

result = [{
    "name": s.name,
    "kind": s.kind,
    "file_path": s.file_path,
    "line": s.line,
    "fqn": s.fqn
} for s in symbols]

print(json.dumps(result))
`);
    
    return result;
  }
  
  /**
   * Find references to a symbol
   * @param {string} symbolName - Symbol name
   * @param {string} dbName - Database name
   * @param {string} direction - "in" (callers), "out" (callees), "both"
   * @returns {Promise<{callers: Array, callees: Array}>}
   */
  async findReferences(symbolName, dbName, direction = 'both') {
    const result = await runForgePy(`
import json
from forge_py import magellan

refs = magellan.find_references(
    symbol_name=${JSON.stringify(symbolName)},
    db_name=${JSON.stringify(dbName)},
    direction=${JSON.stringify(direction)}
)

callers = [{"name": s.name, "file_path": s.file_path, "line": s.line} for s in refs.callers]
callees = [{"name": s.name, "file_path": s.file_path, "line": s.line} for s in refs.callees]

print(json.dumps({"callers": callers, "callees": callees}))
`);
    
    return result;
  }
  
  /**
   * Analyze impact of changing a symbol
   * @param {string} symbolName - Symbol name
   * @param {string} dbName - Database name
   * @param {number} depth - Analysis depth (1-10)
   * @returns {Promise<{affected_symbols: Array, depth_reached: number, total_count: number}>}
   */
  async impactAnalysis(symbolName, dbName, depth = 2) {
    const result = await runForgePy(`
import json
from forge_py import magellan

impact = magellan.impact_analysis(
    symbol_name=${JSON.stringify(symbolName)},
    db_name=${JSON.stringify(dbName)},
    depth=${depth}
)

affected = [{"name": s.name, "kind": s.kind, "file_path": s.file_path} for s in impact.affected_symbols]

print(json.dumps({
    "affected_symbols": affected,
    "depth_reached": impact.depth_reached,
    "total_count": impact.total_count
}))
`);
    
    return result;
  }
  
  /**
   * Semantic code search using llmgrep
   * @param {string} query - Search query
   * @param {string} dbName - Database name
   * @param {Object} options - Search options
   * @returns {Promise<{results: Array, count: number}>}
   */
  async llmgrepSearch(query, dbName, options = {}) {
    const { limit = 50, mode = 'auto' } = options;
    
    const result = await runForgePy(`
import json
from forge_py import llmgrep

search_result = llmgrep.search(
    query=${JSON.stringify(query)},
    db_name=${JSON.stringify(dbName)},
    limit=${limit}
)

matches = [{
    "name": getattr(m, 'name', ''),
    "kind": getattr(m, 'kind', ''),
    "file_path": getattr(m, 'file_path', ''),
    "line": getattr(m, 'line', 0),
    "score": getattr(m, 'score', 0)
} for m in search_result.matches]

print(json.dumps({
    "results": matches,
    "count": search_result.total_count
}))
`);
    
    return result;
  }
  
  /**
   * Get control flow graph for a function
   * @param {string} functionName - Function name
   * @param {string} dbName - Database name
   * @returns {Promise<{function: string, blocks: Array, edges: Array}|null>}
   */
  async getCFG(functionName, dbName) {
    const result = await runForgePy(`
import json
from forge_py import mirage

cfg = mirage.get_cfg(
    function=${JSON.stringify(functionName)},
    db_name=${JSON.stringify(dbName)}
)

if cfg is None:
    print(json.dumps({"function": null, "blocks": null, "edges": null}))
else:
    blocks = [{
        "id": getattr(b, 'id', 0),
        "start_line": getattr(b, 'start_line', 0),
        "end_line": getattr(b, 'end_line', 0)
    } for b in cfg.blocks] if cfg.blocks else []
    
    edges = [{
        "from": getattr(e, 'from_block', 0),
        "to": getattr(e, 'to_block', 0),
        "type": getattr(e, 'edge_type', '')
    } for e in cfg.edges] if cfg.edges else []
    
    print(json.dumps({
        "function": cfg.function_name,
        "blocks": blocks,
        "edges": edges
    }))
`);
    
    return result;
  }
  
  /**
   * Clear cache
   */
  clearCache() {
    this._cache.clear();
  }
}

module.exports = { ForgeService, runForgePy };
