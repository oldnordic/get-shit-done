/**
 * llmgrep wrapper for GSD agent integration.
 *
 * Provides semantic code search using magellan code graph.
 * Token savings: 5x vs grep (returns top-k relevant, not all matches)
 *
 * @module get-shit-done/lib/tools/llmgrep
 */

const { execSync } = require('child_process');

/**
 * Search for code semantically
 *
 * @param {Object} options
 * @param {string} options.db - Path to magellan database
 * @param {string} options.query - Search query (semantic, not regex)
 * @param {'human'|'json'|'pretty'} [options.output='json'] - Output format
 * @param {number} [options.limit=50] - Max results to return
 * @returns {Object|null} Search results or null
 *
 * @example
 * const results = llmgrep.search({
 *   db: '.codemcp/codegraph.db',
 *   query: 'JWT token validation',
 *   limit: 10
 * });
 */
function search(options) {
  const { db, query, output = 'json', limit = 50 } = options;

  if (!db) {
    throw new Error('llmgrep.search: db is required');
  }
  if (!query) {
    throw new Error('llmgrep.search: query is required');
  }

  const args = [
    '--db', db,
    'search',
    '--query', `"${query}"`,
    '--output', output
  ];

  try {
    const result = execSync(`llmgrep ${args.join(' ')}`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe']
    });

    if (output === 'json') {
      const parsed = JSON.parse(result);
      return parsed.data || null;
    }

    return result;
  } catch (error) {
    if (error.stderr && error.stderr.includes('no results')) {
      return null;
    }
    throw new Error(`llmgrep.search failed: ${error.message}`);
  }
}

/**
 * Search AST for a file
 *
 * @param {Object} options
 * @param {string} options.db - Path to magellan database
 * @param {string} options.file - File path to analyze
 * @param {number} [options.position] - Byte position for context
 * @returns {Object|null} AST nodes or null
 */
function searchAst(options) {
  const { db, file, position } = options;

  if (!db || !file) {
    throw new Error('llmgrep.searchAst: db and file are required');
  }

  const args = ['--db', db, 'ast', '--file', file, '--output', 'json'];

  if (position !== undefined) {
    args.push('--position', position.toString());
  }

  try {
    const result = execSync(`llmgrep ${args.join(' ')}`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe']
    });

    const parsed = JSON.parse(result);
    return parsed.data || null;
  } catch (error) {
    throw new Error(`llmgrep.searchAst failed: ${error.message}`);
  }
}

/**
 * Get llmgrep database status
 *
 * @param {string} db - Path to magellan database
 * @returns {Object|null} Database stats or null
 */
function status(db) {
  if (!db) {
    throw new Error('llmgrep.status: db is required');
  }

  try {
    const result = execSync(`magellan status --db ${db} --output json`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe']
    });

    const parsed = JSON.parse(result);
    return parsed;
  } catch (error) {
    throw new Error(`llmgrep.status failed: ${error.message}`);
  }
}

module.exports = {
  search,
  searchAst,
  status
};
