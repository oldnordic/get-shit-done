/**
 * Smart Context Manager
 * 
 * Graph-driven context loading for agent resumption.
 * Uses forge_py to query code graph instead of reading full files.
 * 
 * @module get-shit-done/lib/smart-context
 */

const fs = require('fs');
const path = require('path');

/**
 * Smart Context Manager class
 * 
 * Provides intelligent context assembly using graph queries:
 * - loadResumeContext(): Build context from query seeds
 * - getSymbolContext(): Get detailed info for specific symbol
 * - findRelatedCode(): Discover code related to changes
 */
class SmartContextManager {
  /**
   * Create a SmartContextManager
   * @param {ForgeService} forgeService - ForgeService instance
   * @param {string} workspace - Workspace root path
   * @param {Object} checkpointSeeds - Query seeds from checkpoint
   * @param {Array<string>} checkpointSeeds.files_modified - Modified files
   * @param {Array<string>} checkpointSeeds.entry_points - Entry point symbols
   * @param {number} checkpointSeeds.query_depth - Graph traversal depth
   */
  constructor(forgeService, workspace, checkpointSeeds = {}) {
    this.forgeService = forgeService;
    this.workspace = workspace;
    this.seeds = {
      files_modified: checkpointSeeds.files_modified || [],
      entry_points: checkpointSeeds.entry_points || [],
      query_depth: checkpointSeeds.query_depth || 3
    };
    this._cache = new Map();
  }
  
  /**
   * Load resume context using graph queries
   * 
   * Instead of reading all files_modified, this:
   * 1. Finds symbols in modified files
   * 2. Finds what depends on those symbols (incoming refs)
   * 3. Finds reachable code from entry points
   * 4. Returns minimal but sufficient context
   * 
   * @param {string} dbName - Database name
   * @returns {Promise<{
   *   symbols: Array,
   *   files: Array<string>,
   *   callGraph: Object,
   *   dependents: Array,
   *   metadata: Object
   * }>}
   */
  async loadResumeContext(dbName) {
    const context = {
      symbols: [],
      files: new Set(),
      callGraph: null,
      dependents: [],
      metadata: {
        method: 'graph_query',
        seeds: this.seeds,
        timestamp: new Date().toISOString()
      }
    };
    
    try {
      // 1. Find symbols in modified files
      for (const file of this.seeds.files_modified) {
        // Convert relative path to absolute for file_filter
        const absolutePath = path.isAbsolute(file) 
          ? file 
          : path.join(this.workspace, file);
        
        const symbols = await this.forgeService.findSymbols('', dbName, {
          file_filter: absolutePath,
          limit: 100
        });
        
        context.symbols.push(...symbols);
        
        // Add file to context
        if (fs.existsSync(absolutePath)) {
          context.files.add(file);
        }
      }
      
      // 2. Find what depends on modified symbols
      for (const symbol of context.symbols) {
        try {
          const refs = await this.forgeService.findReferences(
            symbol.name, 
            dbName, 
            'in'  // Only callers (dependents)
          );
          
          for (const caller of refs.callers) {
            context.dependents.push(caller);
            if (caller.file_path) {
              // Convert absolute to relative
              const relativePath = path.relative(this.workspace, caller.file_path);
              context.files.add(relativePath);
            }
          }
        } catch (err) {
          // Symbol might not have references
        }
      }
      
      // 3. Find reachable code from entry points
      if (this.seeds.entry_points.length > 0) {
        for (const entryPoint of this.seeds.entry_points) {
          try {
            // Find the symbol
            const symbols = await this.forgeService.findSymbols(entryPoint, dbName, {
              limit: 5
            });
            
            if (symbols.length > 0) {
              const symbol = symbols[0];
              
              // Get impact analysis (reachable symbols)
              const impact = await this.forgeService.impactAnalysis(
                symbol.name,
                dbName,
                this.seeds.query_depth
              );
              
              for (const affected of impact.affected_symbols || []) {
                if (affected.file_path) {
                  const relativePath = path.relative(this.workspace, affected.file_path);
                  context.files.add(relativePath);
                }
              }
            }
          } catch (err) {
            // Entry point might not exist
          }
        }
      }
      
      // Convert Set to Array and sort
      context.files = Array.from(context.files).sort();
      
    } catch (err) {
      context.metadata.error = err.message;
      context.metadata.method = 'fallback';
      
      // Fallback: just return modified files
      for (const file of this.seeds.files_modified) {
        const fullPath = path.join(this.workspace, file);
        if (fs.existsSync(fullPath)) {
          context.files.add(file);
        }
      }
      context.files = Array.from(context.files);
    }
    
    return context;
  }
  
  /**
   * Get detailed context for a specific symbol
   * 
   * Returns:
   * - Definition location
   * - Callers (who uses this)
   * - Callees (what this calls)
   * - Impact (what would break if changed)
   * 
   * @param {string} symbolName - Symbol name
   * @param {string} dbName - Database name
   * @returns {Promise<{
   *   definition: Object|null,
   *   callers: Array,
   *   callees: Array,
   *   impact: Array
   * }>}
   */
  async getSymbolContext(symbolName, dbName) {
    const result = {
      definition: null,
      callers: [],
      callees: [],
      impact: []
    };
    
    try {
      // Find definition
      const symbols = await this.forgeService.findSymbols(symbolName, dbName, {
        limit: 5
      });
      
      if (symbols.length > 0) {
        result.definition = symbols[0];
      }
      
      // Find references
      const refs = await this.forgeService.findReferences(symbolName, dbName, 'both');
      result.callers = refs.callers || [];
      result.callees = refs.callees || [];
      
      // Get impact
      const impact = await this.forgeService.impactAnalysis(symbolName, dbName, 2);
      result.impact = impact.affected_symbols || [];
      
    } catch (err) {
      // Symbol might not exist
    }
    
    return result;
  }
  
  /**
   * Clear internal cache
   */
  clearCache() {
    this._cache.clear();
  }
}

module.exports = { SmartContextManager };
