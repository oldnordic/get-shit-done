/**
 * Checkpoint Graph Helper Module for GSD Agent Handoff System
 *
 * Provides graph-based context boundary queries using Magellan/llmgrep for precise
 * checkpoint resumption. Instead of storing full graph snapshots, stores
 * "query seeds" that allow agents to reconstruct exact context at resume time.
 *
 * Integration with Magellan/llmgrep (CLI tools):
 * - magellan: Call graph indexing, symbol navigation, reachability queries
 * - llmgrep: Semantic code search with multiple modes
 *
 * Key features:
 * - captureQuerySeeds(): Capture minimal seeds for context reconstruction
 * - queryContextBoundary(): Get exact files to read when resuming
 * - findDependentsOfModified(): Find code that depends on modified files
 * - findReachableFromEntryPoints(): Find code reachable from symbols
 * - detectDrift(): Detect code changes since checkpoint using graph queries
 *
 * @module get-shit-done/lib/checkpoint-graph-helper
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

/**
 * Default configuration for graph integration
 */
const DEFAULT_CONFIG = {
  // Graph database location (relative to project root)
  graphDbPath: '.codemcp/codegraph.db',

  // Backend kind: 'sqlite' | 'native-v3' (for detection/status)
  backendKind: 'native-v3',

  // Depth for reachability queries
  defaultReachabilityDepth: 3,

  // Timeout for graph queries (milliseconds)
  queryTimeout: 30000
};

/**
 * Check if graph tools are available in the project
 *
 * Checks for:
 * 1. Graph database exists
 * 2. magellan CLI is available
 * 3. llmgrep CLI is available
 *
 * @param {string} cwd - Current working directory
 * @param {Object} config - Configuration options
 * @returns {{available: boolean, reason?: string, databaseExists: boolean, magellanAvailable: boolean, llmgrepAvailable: boolean}}
 */
function checkForgeKitAvailability(cwd, config = {}) {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const graphDbPath = path.join(cwd, cfg.graphDbPath);

  const databaseExists = fs.existsSync(graphDbPath);

  let magellanAvailable = false;
  try {
    execSync('magellan --version', { stdio: 'ignore', timeout: 5000 });
    magellanAvailable = true;
  } catch {
    // CLI not available
  }

  let llmgrepAvailable = false;
  try {
    execSync('llmgrep --version', { stdio: 'ignore', timeout: 5000 });
    llmgrepAvailable = true;
  } catch {
    // CLI not available
  }

  // Check if database has indexed content
  let hasIndexedContent = false;
  if (databaseExists && magellanAvailable) {
    try {
      const statusResult = execSync(
        `magellan status --db ${cfg.graphDbPath} --output json`,
        { cwd, encoding: 'utf-8', timeout: 5000 }
      );
      if (statusResult) {
        const data = JSON.parse(statusResult);
        if (data.data && data.data.files > 0) {
          hasIndexedContent = true;
        }
      }
    } catch {
      // Status check failed
    }
  }

  const available = hasIndexedContent;

  let reason;
  if (!available) {
    if (!databaseExists && !magellanAvailable) {
      reason = 'Graph database not found and magellan CLI not available. Run: magellan watch --root ./src --db .codemcp/codegraph.db';
    } else if (!databaseExists) {
      reason = 'Graph database not found. Run: magellan watch --root ./src --db .codemcp/codegraph.db';
    } else if (!magellanAvailable) {
      reason = 'magellan CLI not available. Install: cargo install magellan';
    } else {
      reason = 'Graph database exists but has no indexed files. Run: magellan watch --root ./src --db .codemcp/codegraph.db';
    }
  }

  return { available, reason, databaseExists, magellanAvailable, llmgrepAvailable, hasIndexedContent };
}

/**
 * Capture query seeds from current work for checkpoint storage
 */
async function captureQuerySeeds(cwd, workContext, config = {}) {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const availability = checkForgeKitAvailability(cwd, cfg);

  const seeds = {
    timestamp: new Date().toISOString(),
    files_modified: workContext.files_modified || [],
    entry_points: workContext.entry_points || [],
    phase: workContext.phase || null,
    plan: workContext.plan || null,
    query_depth: cfg.defaultReachabilityDepth,
    graph_available: availability.available
  };

  if (availability.available) {
    try {
      if (availability.databaseExists) {
        const stats = await queryGraphStats(cwd, cfg);
        seeds.graph_stats = stats;
      }

      if (seeds.files_modified.length > 0) {
        seeds.exported_symbols = [];
        for (const filepath of seeds.files_modified) {
          const fullPath = path.join(cwd, filepath);
          if (fs.existsSync(fullPath)) {
            try {
              const symbols = await findExportedSymbols(cwd, filepath, cfg);
              seeds.exported_symbols.push({ file: filepath, symbols });
            } catch (err) {
              seeds.exported_symbols.push({ file: filepath, symbols: [], error: err.message });
            }
          }
        }
      }
    } catch (err) {
      seeds.graph_error = err.message;
    }
  }

  return seeds;
}

/**
 * Query context boundary for checkpoint resumption
 */
async function queryContextBoundary(cwd, seeds, config = {}) {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const boundary = {
    files_to_read: new Set(),
    entry_points: [],
    symbols: [],
    metadata: {
      queried_at: new Date().toISOString(),
      seeds_timestamp: seeds.timestamp || null,
      method: 'none'
    }
  };

  const availability = checkForgeKitAvailability(cwd, cfg);

  if (!availability.available) {
    boundary.metadata.method = 'basic';
    boundary.metadata.warning = availability.reason;
    for (const filepath of seeds.files_modified || []) {
      const fullPath = path.join(cwd, filepath);
      if (fs.existsSync(fullPath)) {
        boundary.files_to_read.add(filepath);
      }
    }
    boundary.files_to_read = Array.from(boundary.files_to_read);
    return boundary;
  }

  try {
    boundary.metadata.method = cfg.backendKind;

    // 1. Add modified files directly
    for (const filepath of seeds.files_modified || []) {
      const fullPath = path.join(cwd, filepath);
      if (fs.existsSync(fullPath)) {
        boundary.files_to_read.add(filepath);
      }
    }

    // 2. Find files that depend on modified files
    if (seeds.files_modified && seeds.files_modified.length > 0) {
      const dependents = await findDependentsOfModified(cwd, seeds.files_modified, cfg);
      for (const dep of dependents) {
        boundary.files_to_read.add(dep);
      }
    }

    // 3. Find code reachable from entry points
    if (seeds.entry_points && seeds.entry_points.length > 0) {
      const reachable = await findReachableFromEntryPoints(cwd, seeds.entry_points, seeds.query_depth || cfg.defaultReachabilityDepth, cfg);
      for (const file of reachable.files) {
        boundary.files_to_read.add(file);
      }
      boundary.entry_points = reachable.symbols;
      boundary.symbols = reachable.all_symbols;
    }

    // 4. If exported symbols were stored, find their usages
    if (seeds.exported_symbols && seeds.exported_symbols.length > 0) {
      for (const exported of seeds.exported_symbols) {
        if (exported.symbols && exported.symbols.length > 0) {
          for (const symbol of exported.symbols) {
            const usages = await findSymbolUsages(cwd, symbol, exported.file, cfg);
            for (const usage of usages) {
              if (usage.file) {
                boundary.files_to_read.add(usage.file);
              }
            }
          }
        }
      }
    }

    boundary.files_to_read = Array.from(boundary.files_to_read);
    boundary.files_to_read.sort();

  } catch (err) {
    boundary.metadata.error = err.message;
    boundary.metadata.method = 'fallback';
    boundary.files_to_read = [];
    for (const filepath of seeds.files_modified || []) {
      const fullPath = path.join(cwd, filepath);
      if (fs.existsSync(fullPath)) {
        boundary.files_to_read.push(filepath);
      }
    }
  }

  return boundary;
}

/**
 * Find files that depend on modified files (incoming references)
 * Uses llmgrep with --mode references
 */
async function findDependentsOfModified(cwd, modifiedFiles, config) {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const dependents = new Set();

  for (const filepath of modifiedFiles) {
    try {
      // Extract base name without extension for search
      const basename = path.basename(filepath, path.extname(filepath));
      
      const result = execSync(
        `llmgrep --db ${cfg.graphDbPath} search --query "${basename}" --mode references --output json`,
        { cwd, encoding: 'utf-8', timeout: cfg.queryTimeout }
      );

      if (result) {
        const data = JSON.parse(result);
        // llmgrep JSON format: { data: { results: [...] }, tool: "llmgrep", ... }
        if (data.data && data.data.results) {
          for (const match of data.data.results) {
            // match has: symbol_id, display_fqn, file_path, span, etc.
            if (match.file_path && match.file_path !== filepath) {
              dependents.add(match.file_path);
            }
          }
        }
      }
    } catch (err) {
      // File might not have any references, or query failed
    }
  }

  return Array.from(dependents);
}

/**
 * Find code reachable from entry points using magellan reachable
 */
async function findReachableFromEntryPoints(cwd, entryPoints, depth, config) {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const files = new Set();
  const symbols = [];
  const allSymbols = [];

  for (const entryPoint of entryPoints) {
    try {
      // First find the symbol to get its ID
      const findResult = execSync(
        `magellan find --db ${cfg.graphDbPath} --name "${entryPoint}" --output json`,
        { cwd, encoding: 'utf-8', timeout: cfg.queryTimeout }
      );

      if (findResult) {
        const found = JSON.parse(findResult);
        // magellan find format: { data: { matches: [...] }, ... }
        // Each match has: { match_id, span: { file_path, ... }, name, kind, symbol_id }
        if (found.data && found.data.matches && found.data.matches.length > 0) {
          const match = found.data.matches[0];
          const symbolId = match.symbol_id;
          const symbolFile = match.span?.file_path || match.file_path;

          symbols.push({ name: entryPoint, id: symbolId, file: symbolFile });
          if (symbolFile) files.add(symbolFile);

          // Now find reachable symbols
          // Note: magellan reachable doesn't have --depth flag, it traverses all
          const reachableResult = execSync(
            `magellan reachable --db ${cfg.graphDbPath} --symbol ${symbolId} --output json`,
            { cwd, encoding: 'utf-8', timeout: cfg.queryTimeout }
          );

          if (reachableResult) {
            const reachable = JSON.parse(reachableResult);
            // Format: { data: { symbols: [...] }, ... }
            // Each symbol: { symbol_id, fqn, file_path, kind }
            if (reachable.data && reachable.data.symbols) {
              for (const sym of reachable.data.symbols) {
                allSymbols.push({
                  name: sym.fqn || sym.name,
                  id: sym.symbol_id,
                  file: sym.file_path
                });
                if (sym.file_path) {
                  files.add(sym.file_path);
                }
              }
            }
          }
        }
      }
    } catch (err) {
      // Entry point might not exist, or query failed
    }
  }

  return {
    files: Array.from(files),
    symbols,
    all_symbols: allSymbols
  };
}

/**
 * Find exported symbols in a file using magellan query
 */
async function findExportedSymbols(cwd, filepath, config) {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const symbols = [];

  try {
    const result = execSync(
      `magellan query --db ${cfg.graphDbPath} --file "${filepath}" --output json`,
      { cwd, encoding: 'utf-8', timeout: cfg.queryTimeout }
    );

    if (result) {
      const data = JSON.parse(result);
      // Format: { data: { symbols: [...] }, ... }
      if (data.data && data.data.symbols) {
        for (const sym of data.data.symbols) {
          // Include public/exported functions, classes, constants
          // Check for common patterns indicating exported symbols
          const isExported = !sym.name.startsWith('_') && 
                           (sym.kind === 'function_item' || 
                            sym.kind === 'struct_item' || 
                            sym.kind === 'enum_item' ||
                            sym.kind === 'const_item' ||
                            sym.kind === 'static_item' ||
                            sym.display_name.includes('::') ||
                            sym.display_name.includes('.'));
          if (isExported) {
            symbols.push(sym.display_name || sym.name);
          }
        }
      }
    }
  } catch (err) {
    // File might not be indexed, or query failed
  }

  return symbols;
}

/**
 * Find usages of a symbol using magellan refs
 */
async function findSymbolUsages(cwd, symbolName, filepath, config) {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const usages = [];

  try {
    // If filepath provided, use it for more precise lookup
    if (filepath) {
      const result = execSync(
        `magellan refs --db ${cfg.graphDbPath} --name "${symbolName}" --path "${filepath}" --direction in --output json`,
        { cwd, encoding: 'utf-8', timeout: cfg.queryTimeout }
      );

      if (result) {
        const data = JSON.parse(result);
        // Format: { data: { refs: [...] }, ... }
        if (data.data && data.data.refs) {
          for (const ref of data.data.refs) {
            usages.push({
              file: ref.file_path,
              line: ref.span ? ref.span.start.line : 0,
              context: ref.display_name
            });
          }
        }
      }
    }
  } catch (err) {
    // Symbol might not have references, or query failed
  }

  return usages;
}

/**
 * Query graph database statistics using magellan status
 */
async function queryGraphStats(cwd, config) {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const stats = {
    files: 0,
    symbols: 0,
    references: 0,
    calls: 0,
    backend: cfg.backendKind
  };

  try {
    const statusResult = execSync(
      `magellan status --db ${cfg.graphDbPath} --output json`,
      { cwd, encoding: 'utf-8', timeout: cfg.queryTimeout }
    );

    if (statusResult) {
      const data = JSON.parse(statusResult);
      // Format: { data: { files, symbols, references, calls, code_chunks }, ... }
      if (data.data) {
        stats.files = data.data.files || 0;
        stats.symbols = data.data.symbols || 0;
        stats.references = data.data.references || 0;
        stats.calls = data.data.calls || 0;
      }
    }
  } catch (err) {
    stats.error = err.message;
  }

  return stats;
}

/**
 * Detect code drift since checkpoint using graph queries
 */
async function detectDrift(cwd, checkpointSeeds, config = {}) {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const result = {
    hasDrift: false,
    changes: [],
    metadata: {
      checked_at: new Date().toISOString(),
      checkpoint_timestamp: checkpointSeeds.timestamp || null
    }
  };

  const availability = checkForgeKitAvailability(cwd, cfg);
  if (!availability.available) {
    result.changes.push('Graph not available - cannot detect drift');
    return result;
  }

  try {
    const currentStats = await queryGraphStats(cwd, cfg);
    result.current_stats = currentStats;

    if (checkpointSeeds.graph_stats) {
      const checkpointStats = checkpointSeeds.graph_stats;

      if (currentStats.files !== checkpointStats.files) {
        result.hasDrift = true;
        result.changes.push(`File count changed: ${checkpointStats.files} → ${currentStats.files}`);
      }

      if (currentStats.symbols !== checkpointStats.symbols) {
        result.hasDrift = true;
        result.changes.push(`Symbol count changed: ${checkpointStats.symbols} → ${currentStats.symbols}`);
      }

      // For references/calls, check if they exist (older checkpoints might not have them)
      if (checkpointStats.references !== undefined && currentStats.references !== checkpointStats.references) {
        result.hasDrift = true;
        result.changes.push(`Reference count changed: ${checkpointStats.references} → ${currentStats.references}`);
      }
    }

    if (checkpointSeeds.exported_symbols) {
      for (const exported of checkpointSeeds.exported_symbols) {
        const fullPath = path.join(cwd, exported.file);

        if (!fs.existsSync(fullPath)) {
          result.hasDrift = true;
          result.changes.push(`File deleted: ${exported.file}`);
          continue;
        }

        const currentExports = await findExportedSymbols(cwd, exported.file, cfg);
        const checkpointExports = exported.symbols || [];

        for (const exp of checkpointExports) {
          if (!currentExports.includes(exp)) {
            result.hasDrift = true;
            result.changes.push(`Symbol removed from ${exported.file}: ${exp}`);
          }
        }

        for (const curr of currentExports) {
          if (!checkpointExports.includes(curr)) {
            result.hasDrift = true;
            result.changes.push(`New symbol in ${exported.file}: ${curr}`);
          }
        }
      }
    }

  } catch (err) {
    result.changes.push(`Drift detection error: ${err.message}`);
  }

  return result;
}

/**
 * Generate context boundary summary for agent handoff
 */
function formatContextBoundarySummary(boundary) {
  const lines = [
    '### Context Boundary',
    `**Method:** ${boundary.metadata.method}`,
    `**Files to read:** ${boundary.files_to_read.length}`,
    ''
  ];

  if (boundary.files_to_read.length > 0) {
    lines.push('#### Files');
    for (const file of boundary.files_to_read.slice(0, 20)) {
      lines.push(`- ${file}`);
    }
    if (boundary.files_to_read.length > 20) {
      lines.push(`- ... and ${boundary.files_to_read.length - 20} more`);
    }
    lines.push('');
  }

  if (boundary.entry_points && boundary.entry_points.length > 0) {
    lines.push('#### Entry Points');
    for (const ep of boundary.entry_points) {
      lines.push(`- ${ep.name} (${ep.file})`);
    }
    lines.push('');
  }

  if (boundary.metadata.warning) {
    lines.push(`**Warning:** ${boundary.metadata.warning}`);
  }

  return lines.join('\n');
}

module.exports = {
  DEFAULT_CONFIG,
  checkForgeKitAvailability,
  captureQuerySeeds,
  queryContextBoundary,
  findDependentsOfModified,
  findReachableFromEntryPoints,
  findExportedSymbols,
  findSymbolUsages,
  queryGraphStats,
  detectDrift,
  formatContextBoundarySummary
};
