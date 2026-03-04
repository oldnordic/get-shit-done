/**
 * Checkpoint Loader with Smart Context Integration
 * 
 * Enhances checkpoint loading with graph-driven context assembly.
 * Uses SmartContextManager to build precise resume context.
 * 
 * @module get-shit-done/lib/checkpoint-loader-smart
 */

const { ForgeService } = require('./forge-service');
const { SmartContextManager } = require('./smart-context');

/**
 * Load checkpoint with smart context enhancement
 * 
 * Takes a checkpoint and enriches it with graph-based context:
 * - Finds symbols in modified files
 * - Discovers dependents (what calls modified code)
 * - Finds reachable code from entry points
 * - Returns minimal but sufficient context for resumption
 * 
 * Falls back to files_modified if:
 * - forge_py is not available
 * - Database doesn't exist
 * - Graph queries fail
 * 
 * @param {string} cwd - Current working directory
 * @param {Object} checkpoint - Checkpoint object from database
 * @param {string} dbName - Forge database name
 * @returns {Promise<Object>} Enhanced checkpoint with smart_context
 */
async function loadCheckpointWithSmartContext(cwd, checkpoint, dbName) {
  // Start with original checkpoint
  const enhanced = {
    ...checkpoint,
    smart_context: null,
    context_source: 'fallback'  // Will be updated if smart context works
  };
  
  try {
    // Check if forge_py is available
    const forgeService = new ForgeService();
    const availability = await forgeService.checkAvailability();
    
    if (!availability.forgePyAvailable) {
      console.log('[SmartContext] forge_py not available, using fallback');
      return enhanced;
    }
    
    // Extract seeds from checkpoint
    const seeds = {
      files_modified: checkpoint.files_modified || [],
      entry_points: checkpoint.context_for_resume?.entry_points || [],
      query_depth: checkpoint.context_for_resume?.query_depth || 3
    };
    
    // Skip if no files_modified (nothing to analyze)
    if (seeds.files_modified.length === 0) {
      console.log('[SmartContext] No files_modified, skipping graph analysis');
      return enhanced;
    }
    
    // Create SmartContextManager
    const contextManager = new SmartContextManager(forgeService, cwd, seeds);
    
    // Load smart context
    const smartContext = await contextManager.loadResumeContext(dbName);
    
    // Enhance checkpoint
    enhanced.smart_context = smartContext;
    enhanced.context_source = 'graph_query';
    
    console.log(`[SmartContext] Loaded graph context: ${smartContext.symbols.length} symbols, ${smartContext.files.length} files`);
    
  } catch (err) {
    // Log error but don't fail - fallback to original checkpoint
    console.log(`[SmartContext] Error loading graph context: ${err.message}`);
    console.log('[SmartContext] Falling back to files_modified');
  }
  
  return enhanced;
}

/**
 * Get resume files list (smart or fallback)
 * 
 * Returns the list of files to read when resuming from checkpoint.
 * Uses smart context if available, otherwise falls back to files_modified.
 * 
 * @param {Object} checkpoint - Enhanced checkpoint
 * @returns {Array<string>} Files to read for resume context
 */
function getResumeFiles(checkpoint) {
  // If smart context exists and has files, use it
  if (checkpoint.smart_context?.files?.length > 0) {
    return checkpoint.smart_context.files;
  }
  
  // Fallback to files_modified
  return checkpoint.files_modified || [];
}

/**
 * Get resume symbols list
 * 
 * Returns symbols discovered during smart context analysis.
 * Useful for precise symbol-based navigation on resume.
 * 
 * @param {Object} checkpoint - Enhanced checkpoint
 * @returns {Array<Object>} Symbols from modified files
 */
function getResumeSymbols(checkpoint) {
  return checkpoint.smart_context?.symbols || [];
}

module.exports = {
  loadCheckpointWithSmartContext,
  getResumeFiles,
  getResumeSymbols
};
