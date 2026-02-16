/**
 * Repository Layer Module
 *
 * Provides data access layer with database connection handling,
 * query methods, transaction support, and error handling.
 *
 * @module repository
 */

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const { DatabaseError } = require('./errors');

/**
 * Repository class for database operations
 * @class
 */
class Repository {
  /**
   * Create a new Repository instance
   * @param {Object} options - Configuration options
   * @param {string} options.dbPath - Path to SQLite database file
   * @param {boolean} options.walMode - Enable WAL mode (default: true)
   * @param {boolean} options.readonly - Open in readonly mode (default: false)
   * @throws {Error} If database path is invalid
   */
  constructor(options = {}) {
    this.dbPath = options.dbPath || path.join(process.cwd(), 'data', 'app.db');
    this.walMode = options.walMode !== false;
    this.readonly = options.readonly || false;
    this.db = null;
    this.transactions = new Map();
    this._initialized = false;
  }

  /**
   * Initialize database connection
   * @returns {Promise<void>}
   * @throws {DatabaseError} If connection fails
   */
  async initialize() {
    if (this._initialized) {
      return;
    }

    try {
      // Ensure data directory exists
      const dataDir = path.dirname(this.dbPath);
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }

      // Open database connection
      this.db = new Database(this.dbPath, {
        readonly: this.readonly,
        fileMustExist: false,
        timeout: 5000,
        verbose: process.env.SQLITE_VERBOSE ? console.log : null
      });

      // Configure connection
      this.db.pragma('journal_mode = WAL');
      this.db.pragma('foreign_keys = ON');
      this.db.pragma('busy_timeout = 5000');

      // Initialize schema
      this._initializeSchema();

      this._initialized = true;
      console.log(`Repository: Database connected at ${this.dbPath}`);

    } catch (error) {
      throw new DatabaseError(`Failed to initialize database: ${error.message}`, error);
    }
  }

  /**
   * Initialize database schema
   * @private
   */
  _initializeSchema() {
    const schema = `
      CREATE TABLE IF NOT EXISTS entities (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT UNIQUE,
        status TEXT DEFAULT 'active',
        data TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_entities_status ON entities(status);
      CREATE INDEX IF NOT EXISTS idx_entities_email ON entities(email);
      CREATE INDEX IF NOT EXISTS idx_entities_created_at ON entities(created_at);
    `;

    this.db.exec(schema);
  }

  /**
   * Ensure database is initialized
   * @private
   */
  _ensureInitialized() {
    if (!this._initialized) {
      throw new DatabaseError('Repository not initialized. Call initialize() first.');
    }
  }

  /**
   * Generate a unique ID
   * @private
   * @returns {string} Unique ID
   */
  _generateId() {
    return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Create a new entity
   * @param {Object} data - Entity data
   * @returns {Object} Created entity with ID
   * @throws {DatabaseError} If creation fails
   */
  create(data) {
    this._ensureInitialized();

    try {
      const id = data.id || this._generateId();
      const now = new Date().toISOString();

      const stmt = this.db.prepare(`
        INSERT INTO entities (id, name, email, status, data, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);

      const result = stmt.run(
        id,
        data.name || null,
        data.email || null,
        data.status || 'active',
        data.data ? JSON.stringify(data.data) : null,
        data.created_at || now,
        data.updated_at || now
      );

      if (result.changes === 0) {
        throw new DatabaseError('Failed to create entity');
      }

      return this.findById(id);

    } catch (error) {
      if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        throw new DatabaseError('Entity with this email already exists');
      }
      throw new DatabaseError(`Failed to create entity: ${error.message}`, error);
    }
  }

  /**
   * Find entity by ID
   * @param {string} id - Entity ID
   * @returns {Object|null} Entity data or null if not found
   */
  findById(id) {
    this._ensureInitialized();

    try {
      const stmt = this.db.prepare('SELECT * FROM entities WHERE id = ? AND deleted_at IS NULL');
      const row = stmt.get(id);

      if (!row) {
        return null;
      }

      return this._rowToEntity(row);

    } catch (error) {
      throw new DatabaseError(`Failed to find entity: ${error.message}`, error);
    }
  }

  /**
   * Find entity by email
   * @param {string} email - Email address
   * @returns {Object|null} Entity data or null if not found
   */
  findByEmail(email) {
    this._ensureInitialized();

    try {
      const stmt = this.db.prepare('SELECT * FROM entities WHERE email = ? AND deleted_at IS NULL');
      const row = stmt.get(email);

      if (!row) {
        return null;
      }

      return this._rowToEntity(row);

    } catch (error) {
      throw new DatabaseError(`Failed to find entity by email: ${error.message}`, error);
    }
  }

  /**
   * Update an existing entity
   * @param {string} id - Entity ID
   * @param {Object} data - Update data
   * @returns {Object} Updated entity
   * @throws {DatabaseError} If update fails
   */
  update(id, data) {
    this._ensureInitialized();

    try {
      const updates = [];
      const values = [];

      for (const [key, value] of Object.entries(data)) {
        if (key === 'id' || key === 'created_at') continue;

        updates.push(`${key} = ?`);
        values.push(key === 'data' && typeof value === 'object' ? JSON.stringify(value) : value);
      }

      if (updates.length === 0) {
        return this.findById(id);
      }

      values.push(id);

      const stmt = this.db.prepare(`
        UPDATE entities
        SET ${updates.join(', ')}
        WHERE id = ? AND deleted_at IS NULL
      `);

      const result = stmt.run(...values);

      if (result.changes === 0) {
        throw new DatabaseError('Entity not found or no changes made');
      }

      return this.findById(id);

    } catch (error) {
      throw new DatabaseError(`Failed to update entity: ${error.message}`, error);
    }
  }

  /**
   * Delete an entity (soft delete)
   * @param {string} id - Entity ID
   * @returns {boolean} True if deleted
   */
  delete(id) {
    this._ensureInitialized();

    try {
      const stmt = this.db.prepare(`
        UPDATE entities
        SET deleted_at = ?
        WHERE id = ? AND deleted_at IS NULL
      `);

      const result = stmt.run(new Date().toISOString(), id);

      return result.changes > 0;

    } catch (error) {
      throw new DatabaseError(`Failed to delete entity: ${error.message}`, error);
    }
  }

  /**
   * List entities with pagination and filtering
   * @param {Object} options - Query options
   * @returns {Object} Result with entities and total count
   */
  list(options = {}) {
    this._ensureInitialized();

    const {
      offset = 0,
      limit = 10,
      status,
      sort = 'created_at',
      order = 'desc'
    } = options;

    try {
      // Build WHERE clause
      const conditions = ['deleted_at IS NULL'];
      const params = [];

      if (status) {
        conditions.push('status = ?');
        params.push(status);
      }

      const whereClause = conditions.join(' AND ');

      // Validate and sanitize sort/order
      const allowedSorts = ['id', 'name', 'email', 'status', 'created_at', 'updated_at'];
      const safeSort = allowedSorts.includes(sort) ? sort : 'created_at';
      const safeOrder = order.toLowerCase() === 'asc' ? 'ASC' : 'DESC';

      // Count total
      const countStmt = this.db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE ${whereClause}
      `);
      const { count: total } = countStmt.get(...params);

      // Query entities
      const queryStmt = this.db.prepare(`
        SELECT * FROM entities
        WHERE ${whereClause}
        ORDER BY ${safeSort} ${safeOrder}
        LIMIT ? OFFSET ?
      `);

      const rows = queryStmt.all(...params, limit, offset);
      const entities = rows.map(row => this._rowToEntity(row));

      return { entities, total };

    } catch (error) {
      throw new DatabaseError(`Failed to list entities: ${error.message}`, error);
    }
  }

  /**
   * Search entities by criteria
   * @param {Object} criteria - Search criteria
   * @returns {Array} Matching entities
   */
  search(criteria) {
    this._ensureInitialized();

    try {
      const conditions = ['deleted_at IS NULL'];
      const params = [];

      if (criteria.name) {
        conditions.push('name LIKE ?');
        params.push(`%${criteria.name}%`);
      }

      if (criteria.email) {
        conditions.push('email LIKE ?');
        params.push(`%${criteria.email}%`);
      }

      if (criteria.status) {
        conditions.push('status = ?');
        params.push(criteria.status);
      }

      const whereClause = conditions.join(' AND ');

      const stmt = this.db.prepare(`
        SELECT * FROM entities
        WHERE ${whereClause}
        ORDER BY created_at DESC
        LIMIT 100
      `);

      const rows = stmt.all(...params);
      return rows.map(row => this._rowToEntity(row));

    } catch (error) {
      throw new DatabaseError(`Failed to search entities: ${error.message}`, error);
    }
  }

  /**
   * Begin a transaction
   * @returns {Object} Transaction handle
   */
  beginTransaction() {
    this._ensureInitialized();

    const transactionId = `tx-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    try {
      this.db.exec('BEGIN TRANSACTION');
      this.transactions.set(transactionId, {
        id: transactionId,
        startedAt: new Date(),
        active: true
      });

      console.log(`Repository: Transaction ${transactionId} started`);
      return { id: transactionId };

    } catch (error) {
      throw new DatabaseError(`Failed to begin transaction: ${error.message}`, error);
    }
  }

  /**
   * Commit a transaction
   * @param {Object} transaction - Transaction handle
   * @returns {void}
   */
  commitTransaction(transaction) {
    this._ensureInitialized();

    try {
      this.db.exec('COMMIT');
      this.transactions.delete(transaction.id);

      console.log(`Repository: Transaction ${transaction.id} committed`);

    } catch (error) {
      throw new DatabaseError(`Failed to commit transaction: ${error.message}`, error);
    }
  }

  /**
   * Rollback a transaction
   * @param {Object} transaction - Transaction handle
   * @returns {void}
   */
  rollbackTransaction(transaction) {
    this._ensureInitialized();

    try {
      this.db.exec('ROLLBACK');
      this.transactions.delete(transaction.id);

      console.log(`Repository: Transaction ${transaction.id} rolled back`);

    } catch (error) {
      throw new DatabaseError(`Failed to rollback transaction: ${error.message}`, error);
    }
  }

  /**
   * Execute a raw SQL query
   * @param {string} sql - SQL query
   * @param {Array} params - Query parameters
   * @returns {Array} Query results
   */
  query(sql, params = []) {
    this._ensureInitialized();

    try {
      const stmt = this.db.prepare(sql);
      return stmt.all(...params);

    } catch (error) {
      throw new DatabaseError(`Query failed: ${error.message}`, error);
    }
  }

  /**
   * Execute a function within a transaction
   * @param {Function} fn - Function to execute
   * @returns {*} Result of the function
   */
  async transaction(fn) {
    const tx = this.beginTransaction();

    try {
      const result = await fn(this, tx);
      this.commitTransaction(tx);
      return result;

    } catch (error) {
      this.rollbackTransaction(tx);
      throw error;
    }
  }

  /**
   * Get database statistics
   * @returns {Object} Database stats
   */
  getStats() {
    this._ensureInitialized();

    try {
      const totalStmt = this.db.prepare('SELECT COUNT(*) as count FROM entities');
      const activeStmt = this.db.prepare('SELECT COUNT(*) as count FROM entities WHERE status = ?');
      const deletedStmt = this.db.prepare('SELECT COUNT(*) as count FROM entities WHERE deleted_at IS NOT NULL');

      return {
        total: totalStmt.get().count,
        active: activeStmt.get('active').count,
        deleted: deletedStmt.get().count,
        transactions: this.transactions.size,
        path: this.dbPath
      };

    } catch (error) {
      throw new DatabaseError(`Failed to get stats: ${error.message}`, error);
    }
  }

  /**
   * Convert database row to entity object
   * @private
   * @param {Object} row - Database row
   * @returns {Object} Entity object
   */
  _rowToEntity(row) {
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      status: row.status,
      data: row.data ? JSON.parse(row.data) : null,
      created_at: row.created_at,
      updated_at: row.updated_at,
      deleted_at: row.deleted_at
    };
  }

  /**
   * Close database connection
   * @returns {void}
   */
  close() {
    if (this.db) {
      this.db.close();
      this._initialized = false;
      console.log('Repository: Database connection closed');
    }
  }

  /**
   * Check if repository is initialized
   * @returns {boolean} True if initialized
   */
  isInitialized() {
    return this._initialized;
  }
}

/**
 * Factory function to create a Repository instance
 * @param {Object} options - Repository options
 * @returns {Repository} New Repository instance
 */
function createRepository(options) {
  const repo = new Repository(options);
  repo.initialize();
  return repo;
}

module.exports = {
  Repository,
  createRepository
};
