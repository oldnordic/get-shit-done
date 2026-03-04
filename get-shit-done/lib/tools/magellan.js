/**
 * Magellan wrapper for GSD agent integration.
 *
 * Provides typed wrappers for magellan CLI commands,
 * enabling agents to query code graph instead of reading full files.
 *
 * Token savings: 10x vs Read (returns symbol info, not full file)
 *
 * @module get-shit-done/lib/tools/magellan
 */

const { execSync } = require('child_process');
const path = require('path');

/**
 * Find symbol by name or ID
 *
 * @param {Object} options
 * @param {string} options.db - Path to magellan database
 * @param {string} [options.name] - Symbol name to find
 * @param {string} [options.symbolId] - 16-char symbol ID
 * @param {'human'|'json'|'pretty'} [options.output='json'] - Output format
 * @returns {Object|null} Symbol info or null if not found
 */
function find(options) {
  const { db, name, symbolId, output = 'json' } = options;

  if (!db) {
    throw new Error('magellan.find: db is required');
  }
  if (!name && !symbolId) {
    throw new Error('magellan.find: name or symbolId is required');
  }

  const args = ['find', '--db', db, '--output', output];

  if (name) {
    args.push('--name', name);
  }
  if (symbolId) {
    args.push('--symbol-id', symbolId);
  }

  try {
    const result = execSync(`magellan ${args.join(' ')}`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe']
    });

    if (output === 'json') {
      const parsed = JSON.parse(result);
      if (parsed.status === 'ok' && parsed.data) {
        return parsed.data;
      }
      return null;
    }

    return result;
  } catch (error) {
    if (error.stderr && error.stderr.includes('No matches found')) {
      return null;
    }
    throw new Error(`magellan.find failed: ${error.message}`);
  }
}

/**
 * Show references (callers/callees) for symbol
 *
 * @param {Object} options
 * @param {string} options.db - Path to magellan database
 * @param {string} options.name - Symbol name
 * @param {string} options.path - File path containing symbol
 * @param {'in'|'out'|'both'} [options.direction='in'] - Reference direction
 * @param {'human'|'json'} [options.output='json'] - Output format
 * @returns {Object|null} References or null if not found
 */
function refs(options) {
  const { db, name, path: filePath, direction = 'in', output = 'json' } = options;

  if (!db || !name || !filePath) {
    throw new Error('magellan.refs: db, name, and path are required');
  }

  const args = [
    'refs',
    '--db', db,
    '--name', name,
    '--path', filePath,
    '--direction', direction,
    '--output', output
  ];

  try {
    const result = execSync(`magellan ${args.join(' ')}`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe']
    });

    if (output === 'json') {
      const parsed = JSON.parse(result);
      return parsed.data || null;
    }

    return result;
  } catch (error) {
    if (error.stderr && error.stderr.includes('No matches found')) {
      return null;
    }
    throw new Error(`magellan.refs failed: ${error.message}`);
  }
}

/**
 * Query symbols in a file
 *
 * @param {Object} options
 * @param {string} options.db - Path to magellan database
 * @param {string} options.file - File path to query
 * @param {'human'|'json'} [options.output='json'] - Output format
 * @returns {Array|null} List of symbols in file
 */
function query(options) {
  const { db, file, output = 'json' } = options;

  if (!db || !file) {
    throw new Error('magellan.query: db and file are required');
  }

  const args = ['query', '--db', db, '--file', file, '--output', output];

  try {
    const result = execSync(`magellan ${args.join(' ')}`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe']
    });

    if (output === 'json') {
      const parsed = JSON.parse(result);
      return parsed.data || null;
    }

    return result;
  } catch (error) {
    throw new Error(`magellan.query failed: ${error.message}`);
  }
}

/**
 * Get magellan database status
 *
 * @param {string} db - Path to magellan database
 * @returns {Object|null} Database stats or null
 */
function status(db) {
  if (!db) {
    throw new Error('magellan.status: db is required');
  }

  try {
    const result = execSync(`magellan status --db ${db} --output json`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe']
    });

    const parsed = JSON.parse(result);
    return parsed;
  } catch (error) {
    throw new Error(`magellan.status failed: ${error.message}`);
  }
}

module.exports = {
  find,
  refs,
  query,
  status
};
