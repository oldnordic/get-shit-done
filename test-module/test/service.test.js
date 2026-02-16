/**
 * Service Layer Tests
 *
 * Comprehensive tests for the Service module
 */

const { Service, createService } = require('../service');
const { ValidationError, NotFoundError, DatabaseError } = require('../errors');
const logger = require('../logger');

// Mock repository
class MockRepository {
  constructor() {
    this.entities = new Map();
    this.shouldFail = false;
    this.errorType = null;
  }

  _generateId() {
    return `test-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  create(data) {
    if (this.shouldFail) throw new Error('Database connection failed');
    const id = data.id || this._generateId();
    const entity = { ...data, id, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    this.entities.set(id, entity);
    return entity;
  }

  findById(id) {
    if (this.shouldFail) throw new Error('Database connection failed');
    return this.entities.get(id) || null;
  }

  findByEmail(email) {
    if (this.shouldFail) throw new Error('Database connection failed');
    for (const entity of this.entities.values()) {
      if (entity.email === email) return entity;
    }
    return null;
  }

  update(id, data) {
    if (this.shouldFail) throw new Error('Database connection failed');
    const entity = this.entities.get(id);
    if (!entity) return null;
    const updated = { ...entity, ...data, updated_at: new Date().toISOString() };
    this.entities.set(id, updated);
    return updated;
  }

  list(options) {
    if (this.shouldFail) throw new Error('Database connection failed');
    const { offset = 0, limit = 10 } = options;
    const entities = Array.from(this.entities.values()).slice(offset, offset + limit);
    return { entities, total: this.entities.size };
  }

  search(criteria) {
    if (this.shouldFail) throw new Error('Database connection failed');
    const results = [];
    for (const entity of this.entities.values()) {
      let match = true;
      if (criteria.name && !entity.name?.includes(criteria.name)) match = false;
      if (criteria.email && !entity.email?.includes(criteria.email)) match = false;
      if (criteria.status && entity.status !== criteria.status) match = false;
      if (match) results.push(entity);
    }
    return results;
  }

  beginTransaction() {
    if (this.shouldFail) throw new Error('Database connection failed');
    return { id: 'tx-mock' };
  }

  commitTransaction() {
    if (this.shouldFail) throw new Error('Database connection failed');
  }

  rollbackTransaction() {
    if (this.shouldFail) throw new Error('Database connection failed');
  }
}

describe('Service', () => {
  let service;
  let mockRepository;

  beforeEach(() => {
    mockRepository = new MockRepository();
    service = createService(mockRepository);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('Constructor', () => {
    test('should throw error if repository is not provided', () => {
      expect(() => new Service(null)).toThrow('Repository is required');
    });

    test('should create service with validator', () => {
      expect(service.validator).toBeDefined();
      expect(service.validator.required).toBeInstanceOf(Function);
      expect(service.validator.email).toBeInstanceOf(Function);
    });
  });

  describe('create', () => {
    test('should create entity with valid data', async () => {
      const data = {
        name: 'Test Entity',
        email: 'test@example.com'
      };

      const result = await service.create(data);

      expect(result).toHaveProperty('id');
      expect(result.name).toBe('Test Entity');
      expect(result.email).toBe('test@example.com');
      expect(result.status).toBe('active');
    });

    test('should throw ValidationError if name is missing', async () => {
      const data = {
        email: 'test@example.com'
      };

      await expect(service.create(data)).rejects.toThrow(ValidationError);
      await expect(service.create(data)).rejects.toThrow('name is required');
    });

    test('should throw ValidationError if name is too short', async () => {
      const data = {
        name: 'T',
        email: 'test@example.com'
      };

      await expect(service.create(data)).rejects.toThrow(ValidationError);
      await expect(service.create(data)).rejects.toThrow('must be at least 2 characters');
    });

    test('should throw ValidationError if email is invalid', async () => {
      const data = {
        name: 'Test Entity',
        email: 'invalid-email'
      };

      await expect(service.create(data)).rejects.toThrow(ValidationError);
      await expect(service.create(data)).rejects.toThrow('Invalid email format');
    });

    test('should throw ValidationError if email already exists', async () => {
      const data = {
        name: 'Test Entity',
        email: 'test@example.com'
      };

      await service.create(data);

      await expect(service.create(data)).rejects.toThrow(ValidationError);
      await expect(service.create(data)).rejects.toThrow('already exists');
    });

    test('should throw DatabaseError on repository failure', async () => {
      mockRepository.shouldFail = true;

      await expect(service.create({ name: 'Test', email: 'test@test.com' }))
        .rejects.toThrow(DatabaseError);
    });
  });

  describe('read', () => {
    test('should read entity by ID', async () => {
      const created = await service.create({
        name: 'Test Entity',
        email: 'test@example.com'
      });

      const result = await service.read(created.id);

      expect(result).toHaveProperty('id');
      expect(result.name).toBe('Test Entity');
    });

    test('should throw NotFoundError if entity does not exist', async () => {
      await expect(service.read('non-existent-id')).rejects.toThrow(NotFoundError);
    });

    test('should throw ValidationError if ID is missing', async () => {
      await expect(service.read('')).rejects.toThrow(ValidationError);
      await expect(service.read(null)).rejects.toThrow(ValidationError);
    });

    test('should sanitize entity by removing sensitive fields', async () => {
      const entityData = {
        name: 'Test Entity',
        email: 'test@example.com',
        password: 'secret123',
        _internal: 'internal data'
      };

      const created = await service.create(entityData);
      const result = await service.read(created.id);

      expect(result).not.toHaveProperty('password');
      expect(result).not.toHaveProperty('_internal');
    });
  });

  describe('update', () => {
    test('should update entity with valid data', async () => {
      const created = await service.create({
        name: 'Original Name',
        email: 'test@example.com'
      });

      const result = await service.update(created.id, {
        name: 'Updated Name'
      });

      expect(result.name).toBe('Updated Name');
      expect(result.email).toBe('test@example.com');
    });

    test('should throw NotFoundError if entity does not exist', async () => {
      await expect(service.update('non-existent-id', { name: 'New Name' }))
        .rejects.toThrow(NotFoundError);
    });

    test('should throw ValidationError if update data is empty', async () => {
      const created = await service.create({
        name: 'Test Entity',
        email: 'test@example.com'
      });

      await expect(service.update(created.id, {})).rejects.toThrow(ValidationError);
      await expect(service.update(created.id, {})).rejects.toThrow('cannot be empty');
    });

    test('should throw ValidationError if email is invalid', async () => {
      const created = await service.create({
        name: 'Test Entity',
        email: 'test@example.com'
      });

      await expect(service.update(created.id, { email: 'invalid' }))
        .rejects.toThrow(ValidationError);
    });
  });

  describe('delete', () => {
    test('should soft delete entity', async () => {
      const created = await service.create({
        name: 'Test Entity',
        email: 'test@example.com'
      });

      const result = await service.delete(created.id);

      expect(result).toBe(true);

      // Verify entity is marked as deleted
      const entity = mockRepository.findById(created.id);
      expect(entity.status).toBe('deleted');
      expect(entity).toHaveProperty('deleted_at');
    });

    test('should throw NotFoundError if entity does not exist', async () => {
      await expect(service.delete('non-existent-id')).rejects.toThrow(NotFoundError);
    });

    test('should throw ValidationError if ID is missing', async () => {
      await expect(service.delete('')).rejects.toThrow(ValidationError);
    });
  });

  describe('list', () => {
    beforeEach(async () => {
      // Create test entities
      await service.create({ name: 'Entity 1', email: 'e1@example.com' });
      await service.create({ name: 'Entity 2', email: 'e2@example.com' });
      await service.create({ name: 'Entity 3', email: 'e3@example.com' });
      await service.create({ name: 'Entity 4', email: 'e4@example.com' });
      await service.create({ name: 'Entity 5', email: 'e5@example.com' });
    });

    test('should list entities with default pagination', async () => {
      const result = await service.list();

      expect(result.data).toBeInstanceOf(Array);
      expect(result.data.length).toBeLessThanOrEqual(10);
      expect(result.pagination).toHaveProperty('total');
      expect(result.pagination).toHaveProperty('page');
      expect(result.pagination).toHaveProperty('limit');
    });

    test('should respect pagination parameters', async () => {
      const result = await service.list({ page: 1, limit: 2 });

      expect(result.data.length).toBe(2);
      expect(result.pagination.page).toBe(1);
      expect(result.pagination.limit).toBe(2);
    });

    test('should throw ValidationError if page is negative', async () => {
      await expect(service.list({ page: -1 })).rejects.toThrow(ValidationError);
      await expect(service.list({ page: -1 })).rejects.toThrow('must be positive');
    });

    test('should throw ValidationError if limit is out of range', async () => {
      await expect(service.list({ limit: 0 })).rejects.toThrow(ValidationError);
      await expect(service.list({ limit: 101 })).rejects.toThrow(ValidationError);
    });

    test('should return pagination metadata', async () => {
      const result = await service.list({ page: 1, limit: 2 });

      expect(result.pagination).toHaveProperty('totalPages');
      expect(result.pagination).toHaveProperty('hasNext');
      expect(result.pagination).toHaveProperty('hasPrev');
    });
  });

  describe('search', () => {
    beforeEach(async () => {
      await service.create({ name: 'Apple Inc', email: 'apple@example.com' });
      await service.create({ name: 'Banana Corp', email: 'banana@example.com' });
      await service.create({ name: 'Cherry Ltd', email: 'cherry@example.com' });
    });

    test('should search by name', async () => {
      const results = await service.search({ name: 'App' });

      expect(results.length).toBe(1);
      expect(results[0].name).toBe('Apple Inc');
    });

    test('should search by email', async () => {
      const results = await service.search({ email: 'banana' });

      expect(results.length).toBe(1);
      expect(results[0].email).toBe('banana@example.com');
    });

    test('should return empty array if no matches', async () => {
      const results = await service.search({ name: 'NonExistent' });

      expect(results).toEqual([]);
    });
  });

  describe('transactions', () => {
    test('should begin transaction', async () => {
      const tx = await service.beginTransaction();

      expect(tx).toHaveProperty('id');
    });

    test('should commit transaction', async () => {
      const tx = await service.beginTransaction();

      await expect(service.commitTransaction(tx)).resolves.not.toThrow();
    });

    test('should rollback transaction', async () => {
      const tx = await service.beginTransaction();

      await expect(service.rollbackTransaction(tx)).resolves.not.toThrow();
    });
  });

  describe('validation', () => {
    test('should validate with custom schema', () => {
      const schema = {
        username: [
          { type: 'required' },
          { type: 'minLength', value: 3 }
        ]
      };

      expect(() => service.validate({ username: 'ab' }, schema)).toThrow(ValidationError);
      expect(() => service.validate({ username: 'abc' }, schema)).not.toThrow();
    });

    test('should use custom validators', () => {
      const schema = {
        age: [
          {
            type: 'custom',
            validate: (value) => {
              if (value < 18) throw new ValidationError('Must be 18 or older');
            }
          }
        ]
      };

      expect(() => service.validate({ age: 16 }, schema)).toThrow('Must be 18 or older');
      expect(() => service.validate({ age: 20 }, schema)).not.toThrow();
    });
  });

  describe('error handling', () => {
    test('should wrap generic errors in DatabaseError for create', async () => {
      mockRepository.shouldFail = true;

      await expect(service.create({ name: 'Test', email: 'test@test.com' }))
        .rejects.toThrow(DatabaseError);
    });

    test('should preserve ValidationError in create', async () => {
      await expect(service.create({ name: 'T' }))
        .rejects.toThrow(ValidationError);
    });

    test('should preserve NotFoundError in read', async () => {
      await expect(service.read('nonexistent'))
        .rejects.toThrow(NotFoundError);
    });

    test('should wrap generic errors in DatabaseError for update', async () => {
      const created = await service.create({ name: 'Test', email: 'test@test.com' });
      mockRepository.shouldFail = true;

      await expect(service.update(created.id, { name: 'Updated' }))
        .rejects.toThrow(DatabaseError);
    });
  });
});
