/**
 * Repository Layer Tests
 *
 * Comprehensive tests for the Repository module
 */

const { Repository, createRepository } = require('../repository');
const { DatabaseError } = require('../errors');
const fs = require('fs');
const path = require('path');
const os = require('os');

describe('Repository', () => {
  let repository;
  let dbPath;

  beforeEach(() => {
    // Create temporary database file
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-repo-'));
    dbPath = path.join(tmpDir, 'test.db');
    repository = new Repository({ dbPath });
    repository.initialize();
  });

  afterEach(() => {
    if (repository) {
      repository.close();
    }
    // Clean up temp directory
    if (dbPath && fs.existsSync(dbPath)) {
      const dir = path.dirname(dbPath);
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  describe('Constructor', () => {
    test('should create repository with default options', () => {
      const repo = new Repository();
      expect(repo.dbPath).toBeDefined();
      expect(repo.walMode).toBe(true);
    });

    test('should create repository with custom options', () => {
      const repo = new Repository({
        dbPath: '/custom/path.db',
        walMode: false,
        readonly: true
      });
      expect(repo.dbPath).toBe('/custom/path.db');
      expect(repo.walMode).toBe(false);
      expect(repo.readonly).toBe(true);
    });
  });

  describe('initialize', () => {
    test('should initialize database connection', async () => {
      expect(repository.isInitialized()).toBe(true);
      expect(repository.db).toBeDefined();
    });

    test('should create data directory if not exists', () => {
      const nonexistentDir = path.join(os.tmpdir(), `test-nonexistent-${Date.now()}`);
      const dbFile = path.join(nonexistentDir, 'nested', 'test.db');

      expect(() => {
        const repo = new Repository({ dbPath: dbFile });
        repo.initialize();
        repo.close();
      }).not.toThrow();

      // Cleanup
      fs.rmSync(nonexistentDir, { recursive: true, force: true });
    });

    test('should be idempotent - calling initialize twice should not error', async () => {
      await expect(repository.initialize()).resolves.not.toThrow();
      expect(repository.isInitialized()).toBe(true);
    });
  });

  describe('create', () => {
    test('should create entity with generated ID', () => {
      const data = {
        name: 'Test Entity',
        email: 'test@example.com'
      };

      const result = repository.create(data);

      expect(result).toHaveProperty('id');
      expect(result.name).toBe('Test Entity');
      expect(result.email).toBe('test@example.com');
      expect(result.status).toBe('active');
    });

    test('should create entity with provided ID', () => {
      const data = {
        id: 'custom-id',
        name: 'Test Entity'
      };

      const result = repository.create(data);

      expect(result.id).toBe('custom-id');
    });

    test('should store JSON data as string', () => {
      const data = {
        name: 'Test Entity',
        data: { key1: 'value1', key2: 123 }
      };

      const result = repository.create(data);

      expect(result.data).toEqual({ key1: 'value1', key2: 123 });
    });

    test('should throw DatabaseError for unique constraint violation', () => {
      const data = {
        name: 'Test Entity',
        email: 'unique@example.com'
      };

      repository.create(data);

      expect(() => repository.create(data)).toThrow(DatabaseError);
      expect(() => repository.create(data)).toThrow('already exists');
    });

    test('should throw DatabaseError if not initialized', () => {
      const repo = new Repository();
      expect(() => repo.create({ name: 'Test' })).toThrow(DatabaseError);
      expect(() => repo.create({ name: 'Test' })).toThrow('not initialized');
    });
  });

  describe('findById', () => {
    test('should find entity by ID', () => {
      const created = repository.create({
        name: 'Test Entity',
        email: 'test@example.com'
      });

      const found = repository.findById(created.id);

      expect(found).not.toBeNull();
      expect(found.id).toBe(created.id);
      expect(found.name).toBe('Test Entity');
    });

    test('should return null for non-existent ID', () => {
      const found = repository.findById('non-existent-id');
      expect(found).toBeNull();
    });

    test('should not return soft-deleted entities', () => {
      const created = repository.create({
        name: 'Test Entity',
        email: 'test@example.com'
      });

      repository.delete(created.id);

      const found = repository.findById(created.id);
      expect(found).toBeNull();
    });
  });

  describe('findByEmail', () => {
    test('should find entity by email', () => {
      repository.create({
        name: 'Test Entity',
        email: 'test@example.com'
      });

      const found = repository.findByEmail('test@example.com');

      expect(found).not.toBeNull();
      expect(found.email).toBe('test@example.com');
    });

    test('should return null for non-existent email', () => {
      const found = repository.findByEmail('nonexistent@example.com');
      expect(found).toBeNull();
    });
  });

  describe('update', () => {
    test('should update entity fields', () => {
      const created = repository.create({
        name: 'Original Name',
        email: 'test@example.com'
      });

      const updated = repository.update(created.id, {
        name: 'Updated Name',
        status: 'inactive'
      });

      expect(updated.name).toBe('Updated Name');
      expect(updated.status).toBe('inactive');
      expect(updated.email).toBe('test@example.com'); // Unchanged
    });

    test('should update JSON data', () => {
      const created = repository.create({
        name: 'Test Entity',
        data: { key1: 'value1' }
      });

      const updated = repository.update(created.id, {
        data: { key2: 'value2' }
      });

      expect(updated.data).toEqual({ key2: 'value2' });
    });

    test('should not update id or created_at fields', () => {
      const created = repository.create({
        name: 'Test Entity'
      });

      const updated = repository.update(created.id, {
        id: 'new-id',
        created_at: '2020-01-01T00:00:00.000Z'
      });

      expect(updated.id).toBe(created.id);
      expect(updated.created_at).toBe(created.created_at);
    });

    test('should return entity if no updates specified', () => {
      const created = repository.create({
        name: 'Test Entity'
      });

      const result = repository.update(created.id, {});

      expect(result).toEqual(created);
    });

    test('should throw DatabaseError if entity not found', () => {
      expect(() => repository.update('non-existent-id', { name: 'New' }))
        .toThrow(DatabaseError);
    });
  });

  describe('delete', () => {
    test('should soft delete entity', () => {
      const created = repository.create({
        name: 'Test Entity'
      });

      const result = repository.delete(created.id);

      expect(result).toBe(true);

      // Verify deleted_at is set
      const entity = repository.db.prepare('SELECT * FROM entities WHERE id = ?').get(created.id);
      expect(entity.deleted_at).not.toBeNull();
    });

    test('should return false for non-existent entity', () => {
      const result = repository.delete('non-existent-id');
      expect(result).toBe(false);
    });
  });

  describe('list', () => {
    beforeEach(() => {
      // Create test entities
      for (let i = 1; i <= 15; i++) {
        repository.create({
          name: `Entity ${i}`,
          email: `entity${i}@example.com`,
          status: i % 3 === 0 ? 'inactive' : 'active'
        });
      }
    });

    test('should list entities with default options', () => {
      const result = repository.list();

      expect(result.entities).toBeInstanceOf(Array);
      expect(result.entities.length).toBeLessThanOrEqual(10);
      expect(result.total).toBe(15);
    });

    test('should respect limit parameter', () => {
      const result = repository.list({ limit: 5 });

      expect(result.entities.length).toBe(5);
    });

    test('should respect offset parameter', () => {
      const page1 = repository.list({ limit: 5, offset: 0 });
      const page2 = repository.list({ limit: 5, offset: 5 });

      expect(page1.entities[0].id).not.toBe(page2.entities[0].id);
    });

    test('should filter by status', () => {
      const result = repository.list({ status: 'inactive' });

      expect(result.total).toBe(5); // Every 3rd entity out of 15
      result.entities.forEach(entity => {
        expect(entity.status).toBe('inactive');
      });
    });

    test('should sort by created_at descending by default', () => {
      const result = repository.list({ limit: 15 });

      const dates = result.entities.map(e => e.created_at);
      const sortedDates = [...dates].sort().reverse();
      expect(dates).toEqual(sortedDates);
    });

    test('should sort by name ascending', () => {
      const result = repository.list({ sort: 'name', order: 'asc' });

      const names = result.entities.map(e => e.name);
      const sortedNames = [...names].sort();
      expect(names).toEqual(sortedNames);
    });

    test('should exclude deleted entities', () => {
      const created = repository.create({ name: 'To Delete' });
      repository.delete(created.id);

      const result = repository.list();

      result.entities.forEach(entity => {
        expect(entity.deleted_at).toBeNull();
      });
    });

    test('should sanitize sort field to prevent SQL injection', () => {
      expect(() => repository.list({ sort: "id; DROP TABLE entities; --" }))
        .not.toThrow();
    });
  });

  describe('search', () => {
    beforeEach(() => {
      repository.create({ name: 'Apple Inc', email: 'apple@example.com', status: 'active' });
      repository.create({ name: 'Banana Corp', email: 'banana@example.com', status: 'active' });
      repository.create({ name: 'Cherry Ltd', email: 'cherry@example.com', status: 'inactive' });
      repository.create({ name: 'Apple Pie', email: 'pie@apple.com', status: 'active' });
    });

    test('should search by name partial match', () => {
      const results = repository.search({ name: 'App' });

      expect(results.length).toBe(2);
      results.forEach(r => {
        expect(r.name).toContain('App');
      });
    });

    test('should search by email partial match', () => {
      const results = repository.search({ email: 'apple' });

      expect(results.length).toBe(2);
    });

    test('should filter by status exact match', () => {
      const results = repository.search({ status: 'inactive' });

      expect(results.length).toBe(1);
      expect(results[0].name).toBe('Cherry Ltd');
    });

    test('should combine multiple criteria', () => {
      const results = repository.search({ name: 'Apple', status: 'active' });

      expect(results.length).toBe(2);
    });

    test('should limit results to 100', () => {
      // Create 150 entities
      for (let i = 0; i < 150; i++) {
        repository.create({ name: `Entity ${i}`, email: `e${i}@test.com` });
      }

      const results = repository.search({});

      expect(results.length).toBeLessThanOrEqual(100);
    });
  });

  describe('transactions', () => {
    test('should begin transaction', () => {
      const tx = repository.beginTransaction();

      expect(tx).toHaveProperty('id');
      expect(tx.id).toMatch(/^tx-/);
    });

    test('should commit transaction', () => {
      const tx = repository.beginTransaction();

      repository.create({ name: 'Test Entity' });

      expect(() => repository.commitTransaction(tx)).not.toThrow();
    });

    test('should rollback transaction', () => {
      const tx = repository.beginTransaction();

      expect(() => repository.rollbackTransaction(tx)).not.toThrow();
    });

    test('should track active transactions', () => {
      const tx1 = repository.beginTransaction();
      const tx2 = repository.beginTransaction();

      const stats = repository.getStats();

      expect(stats.transactions).toBe(2);

      repository.commitTransaction(tx1);
      expect(repository.getStats().transactions).toBe(1);

      repository.commitTransaction(tx2);
      expect(repository.getStats().transactions).toBe(0);
    });
  });

  describe('transaction method', () => {
    test('should execute function within transaction and commit on success', async () => {
      const result = await repository.transaction(async (repo) => {
        repo.create({ name: 'Entity 1' });
        repo.create({ name: 'Entity 2' });
        return 'success';
      });

      expect(result).toBe('success');
      expect(repository.getStats().total).toBe(2);
    });

    test('should rollback on error', async () => {
      await repository.transaction(async (repo) => {
        repo.create({ name: 'Entity 1' });
        repo.create({ name: 'Entity 2' });
        throw new Error('Rollback this');
      });

      // Changes should be rolled back
      expect(repository.getStats().total).toBe(0);
    });
  });

  describe('query', () => {
    test('should execute raw SQL query', () => {
      repository.create({ name: 'Test 1' });
      repository.create({ name: 'Test 2' });

      const results = repository.query('SELECT * FROM entities WHERE name LIKE ?', ['Test%']);

      expect(results.length).toBe(2);
    });

    test('should throw DatabaseError on invalid SQL', () => {
      expect(() => repository.query('INVALID SQL'))
        .toThrow(DatabaseError);
    });
  });

  describe('getStats', () => {
    test('should return database statistics', () => {
      repository.create({ name: 'Active 1', status: 'active' });
      repository.create({ name: 'Active 2', status: 'active' });
      repository.create({ name: 'Inactive 1', status: 'inactive' });

      const created = repository.create({ name: 'To Delete' });
      repository.delete(created.id);

      const stats = repository.getStats();

      expect(stats.total).toBe(4);
      expect(stats.active).toBe(2); // Only counts status='active'
      expect(stats.deleted).toBe(1);
      expect(stats.path).toBe(dbPath);
    });
  });

  describe('close', () => {
    test('should close database connection', () => {
      const repo = new Repository({ dbPath });
      repo.initialize();

      expect(repo.isInitialized()).toBe(true);

      repo.close();
      expect(repo.isInitialized()).toBe(false);
    });

    test('should be safe to call multiple times', () => {
      const repo = new Repository({ dbPath });
      repo.initialize();

      expect(() => {
        repo.close();
        repo.close();
      }).not.toThrow();
    });
  });

  describe('_rowToEntity', () => {
    test('should convert database row to entity object', () => {
      const row = {
        id: 'test-id',
        name: 'Test Entity',
        email: 'test@example.com',
        status: 'active',
        data: '{"key":"value"}',
        created_at: '2024-01-01T00:00:00.000Z',
        updated_at: '2024-01-01T00:00:00.000Z',
        deleted_at: null
      };

      const entity = repository._rowToEntity(row);

      expect(entity.id).toBe('test-id');
      expect(entity.data).toEqual({ key: 'value' });
    });

    test('should handle null data field', () => {
      const row = {
        id: 'test-id',
        name: 'Test Entity',
        data: null,
        created_at: '2024-01-01T00:00:00.000Z',
        updated_at: '2024-01-01T00:00:00.000Z'
      };

      const entity = repository._rowToEntity(row);

      expect(entity.data).toBeNull();
    });
  });

  describe('createRepository factory', () => {
    test('should create and initialize repository', () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-factory-'));
      const dbFile = path.join(tmpDir, 'test.db');

      const repo = createRepository({ dbPath: dbFile });

      expect(repo).toBeInstanceOf(Repository);
      expect(repo.isInitialized()).toBe(true);

      repo.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });
  });
});
