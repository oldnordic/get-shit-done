/**
 * splice wrapper for GSD agent integration.
 *
 * Provides span-safe code refactoring.
 * Token savings: 3x vs Edit (span-safe, no breakage, no retry)
 *
 * @module get-shit-done/lib/tools/splice
 */

const { execSync } = require('child_process');

/**
 * Patch a symbol with new code
 *
 * @param {Object} options
 * @param {string} options.db - Path to magellan database
 * @param {string} options.file - File containing symbol
 * @param {string} options.symbol - Symbol name to patch
 * @param {string} options.with - New code/content
 * @param {boolean} [options.preview=false] - Show preview without applying
 * @returns {Object|null} Patch result or null
 *
 * @example
 * const result = splice.patch({
 *   db: '.codemcp/codegraph.db',
 *   file: 'src/auth.rs',
 *   symbol: 'authenticateUser',
 *   with: newImplementation
 * });
 */
function patch(options) {
  const { db, file, symbol, with: newCode, preview = false } = options;

  if (!db || !file || !symbol || !newCode) {
    throw new Error('splice.patch: db, file, symbol, and with are required');
  }

  // Escape newCode for shell
  const escapedCode = newCode.replace(/'/g, "'\"'\"'");

  const args = [
    'patch',
    '--db', db,
    '--file', file,
    '--symbol', symbol,
    '--with', `'${escapedCode}'`
  ];

  if (preview) {
    args.push('--preview');
  }

  try {
    const result = execSync(`splice ${args.join(' ')}`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe']
    });

    const parsed = JSON.parse(result);
    return parsed;
  } catch (error) {
    throw new Error(`splice.patch failed: ${error.message}`);
  }
}

/**
 * Delete a symbol
 *
 * @param {Object} options
 * @param {string} options.db - Path to magellan database
 * @param {string} options.file - File containing symbol
 * @param {string} options.symbol - Symbol name to delete
 * @returns {Object|null} Delete result or null
 */
function deleteSymbol(options) {
  const { db, file, symbol } = options;

  if (!db || !file || !symbol) {
    throw new Error('splice.delete: db, file, and symbol are required');
  }

  const args = [
    'delete',
    '--db', db,
    '--file', file,
    '--symbol', symbol
  ];

  try {
    const result = execSync(`splice ${args.join(' ')}`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe']
    });

    const parsed = JSON.parse(result);
    return parsed;
  } catch (error) {
    throw new Error(`splice.delete failed: ${error.message}`);
  }
}

/**
 * Get splice status
 *
 * @param {string} db - Path to magellan database
 * @returns {Object|null} Status or null
 */
function status(db) {
  if (!db) {
    throw new Error('splice.status: db is required');
  }

  try {
    const result = execSync(`splice status --db ${db} --output json`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe']
    });

    const parsed = JSON.parse(result);
    return parsed;
  } catch (error) {
    throw new Error(`splice.status failed: ${error.message}`);
  }
}

module.exports = {
  patch,
  delete: deleteSymbol,
  status
};
