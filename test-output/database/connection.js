/**
 * Database Connection Module
 * Provides SQLite connection with better-sqlite3
 */

const Database = require('better-sqlite3');
const path = require('path');

let db = null;

/**
 * Get or create database connection
 * @param {string} dbPath - Path to database file
 * @returns {Database} SQLite database instance
 */
function getConnection(dbPath = null) {
  if (db) {
    return db;
  }

  const databasePath = dbPath || path.join(__dirname, '..', 'data', 'users.db');
  db = new Database(databasePath, { verbose: null });

  // Enable WAL mode for better concurrency
  db.pragma('journal_mode = WAL');

  // Enable foreign keys
  db.pragma('foreign_keys = ON');

  return db;
}

/**
 * Close database connection
 */
function closeConnection() {
  if (db) {
    db.close();
    db = null;
  }
}

/**
 * Execute a query and return all results
 * @param {string} sql - SQL query
 * @param {Array} params - Query parameters
 * @returns {Array} Query results
 */
function queryAll(sql, params = []) {
  const conn = getConnection();
  const stmt = conn.prepare(sql);
  return stmt.all(...params);
}

/**
 * Execute a query and return first result
 * @param {string} sql - SQL query
 * @param {Array} params - Query parameters
 * @returns {Object|null} First result or null
 */
function queryOne(sql, params = []) {
  const conn = getConnection();
  const stmt = conn.prepare(sql);
  return stmt.get(...params) || null;
}

/**
 * Execute a query and return run result
 * @param {string} sql - SQL query
 * @param {Array} params - Query parameters
 * @returns {Object} Run result with lastInsertRowid, changes
 */
function queryRun(sql, params = []) {
  const conn = getConnection();
  const stmt = conn.prepare(sql);
  return stmt.run(...params);
}

/**
 * Execute multiple queries in a transaction
 * @param {Function} callback - Function containing queries to execute
 * @returns {*} Result of callback
 */
function transaction(callback) {
  const conn = getConnection();
  return conn.transaction(callback)();
}

/**
 * Get schema version
 * @returns {number} Current schema version
 */
function getSchemaVersion() {
  const result = queryOne(
    "SELECT name FROM sqlite_master WHERE type='table' AND name='schema_migrations'"
  );
  if (!result) {
    return 0;
  }
  const version = queryOne("SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1");
  return version ? version.version : 0;
}

/**
 * Set schema version
 * @param {number} version - New schema version
 */
function setSchemaVersion(version) {
  queryRun("INSERT OR REPLACE INTO schema_migrations (version, applied_at) VALUES (?, ?)", [
    version,
    new Date().toISOString()
  ]);
}

module.exports = {
  getConnection,
  closeConnection,
  queryAll,
  queryOne,
  queryRun,
  transaction,
  getSchemaVersion,
  setSchemaVersion
};
