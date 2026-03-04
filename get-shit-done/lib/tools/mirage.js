/**
 * mirage wrapper for GSD agent integration.
 *
 * Provides path analysis and CFG queries.
 * Token savings: 20x vs Read (returns paths, not full CFG)
 *
 * @module get-shit-done/lib/tools/mirage
 */

const { execSync } = require('child_process');

/**
 * Show all execution paths through a function
 *
 * @param {Object} options
 * @param {string} options.db - Path to magellan database
 * @param {string} options.function - Function name to analyze
 * @param {'human'|'json'} [options.output='json'] - Output format
 * @returns {Object|null} Path analysis or null
 *
 * @example
 * const paths = mirage.paths({
 *   db: '.codemcp/codegraph.db',
 *   function: 'authenticateUser'
 * });
 */
function paths(options) {
  const { db, function: funcName, output = 'json' } = options;

  if (!db || !funcName) {
    throw new Error('mirage.paths: db and function are required');
  }

  const args = [
    '--db', db,
    'paths',
    '--function', funcName,
    '--output', output
  ];

  try {
    const result = execSync(`mirage ${args.join(' ')}`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe']
    });

    if (output === 'json') {
      const parsed = JSON.parse(result);
      return parsed.data || null;
    }

    return result;
  } catch (error) {
    throw new Error(`mirage.paths failed: ${error.message}`);
  }
}

/**
 * Show control-flow graph for a function
 *
 * @param {Object} options
 * @param {string} options.db - Path to magellan database
 * @param {string} options.function - Function name
 * @param {'human'|'json'} [options.output='json'] - Output format
 * @returns {Object|null} CFG or null
 */
function cfg(options) {
  const { db, function: funcName, output = 'json' } = options;

  if (!db || !funcName) {
    throw new Error('mirage.cfg: db and function are required');
  }

  const args = [
    '--db', db,
    'cfg',
    '--function', funcName,
    '--output', output
  ];

  try {
    const result = execSync(`mirage ${args.join(' ')}`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe']
    });

    if (output === 'json') {
      const parsed = JSON.parse(result);
      return parsed.data || null;
    }

    return result;
  } catch (error) {
    throw new Error(`mirage.cfg failed: ${error.message}`);
  }
}

/**
 * Find unreachable code in functions
 *
 * @param {Object} options
 * @param {string} options.db - Path to magellan database
 * @param {'human'|'json'} [options.output='json'] - Output format
 * @returns {Object|null} Unreachable code report or null
 */
function unreachable(options) {
  const { db, output = 'json' } = options;

  if (!db) {
    throw new Error('mirage.unreachable: db is required');
  }

  const args = ['--db', db, 'unreachable', '--output', output];

  try {
    const result = execSync(`mirage ${args.join(' ')}`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe']
    });

    if (output === 'json') {
      const parsed = JSON.parse(result);
      return parsed.data || null;
    }

    return result;
  } catch (error) {
    throw new Error(`mirage.unreachable failed: ${error.message}`);
  }
}

/**
 * Show impact analysis (blast zone) for a function
 *
 * @param {Object} options
 * @param {string} options.db - Path to magellan database
 * @param {string} options.function - Function name
 * @returns {Object|null} Blast zone analysis or null
 */
function blastZone(options) {
  const { db, function: funcName } = options;

  if (!db || !funcName) {
    throw new Error('mirage.blastZone: db and function are required');
  }

  const args = [
    '--db', db,
    'blast-zone',
    '--function', funcName,
    '--output', 'json'
  ];

  try {
    const result = execSync(`mirage ${args.join(' ')}`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe']
    });

    const parsed = JSON.parse(result);
    return parsed.data || null;
  } catch (error) {
    throw new Error(`mirage.blastZone failed: ${error.message}`);
  }
}

/**
 * Get mirage database status
 *
 * @param {string} db - Path to magellan database
 * @returns {Object|null} Status or null
 */
function status(db) {
  if (!db) {
    throw new Error('mirage.status: db is required');
  }

  try {
    const result = execSync(`mirage --db ${db} status --output json`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe']
    });

    const parsed = JSON.parse(result);
    return parsed;
  } catch (error) {
    throw new Error(`mirage.status failed: ${error.message}`);
  }
}

module.exports = {
  paths,
  cfg,
  unreachable,
  blastZone,
  status
};
