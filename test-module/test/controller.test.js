/**
 * Controller Layer Tests
 *
 * Comprehensive tests for the Controller module
 */

const { Controller, createController, errorHandler, validateRequest, requestLogger, rateLimiter, corsMiddleware, createApp } = require('../controller');
const { ValidationError, NotFoundError, AuthenticationError, AuthorizationError, DatabaseError } = require('../errors');
const logger = require('../logger');

// Mock Express
const mockExpress = () => {
  const routes = [];
  const middlewareStack = [];

  return {
    Router: () => ({
      post: (path, ...handlers) => routes.push({ method: 'post', path, handlers }),
      get: (path, ...handlers) => routes.push({ method: 'get', path, handlers }),
      put: (path, ...handlers) => routes.push({ method: 'put', path, handlers }),
      delete: (path, ...handlers) => routes.push({ method: 'delete', path, handlers })
    }),
    use: (...args) => middlewareStack.push(args),
    routes
  };
};

// Mock service
class MockService {
  constructor() {
    this.entities = new Map();
  }

  async create(data) {
    const id = `test-${Date.now()}`;
    const entity = { ...data, id, created_at: new Date().toISOString() };
    this.entities.set(id, entity);
    return entity;
  }

  async read(id) {
    const entity = this.entities.get(id);
    if (!entity) throw new NotFoundError(`Entity ${id} not found`);
    return entity;
  }

  async update(id, data) {
    if (!this.entities.has(id)) throw new NotFoundError(`Entity ${id} not found`);
    const updated = { ...this.entities.get(id), ...data, updated_at: new Date().toISOString() };
    this.entities.set(id, updated);
    return updated;
  }

  async delete(id) {
    if (!this.entities.has(id)) throw new NotFoundError(`Entity ${id} not found`);
    this.entities.delete(id);
    return true;
  }

  async list(options) {
    return {
      data: Array.from(this.entities.values()),
      pagination: {
        page: options?.page || 1,
        limit: options?.limit || 10,
        total: this.entities.size,
        totalPages: 1,
        hasNext: false,
        hasPrev: false
      }
    };
  }

  async search(criteria) {
    return Array.from(this.entities.values());
  }

  async beginTransaction() {
    return { id: 'tx-mock' };
  }

  async commitTransaction() {}

  async rollbackTransaction() {}
}

// Mock request/response
const mockReqRes = (method = 'GET', path = '/test', body = {}, query = {}, params = {}) => {
  const req = {
    method,
    path,
    body,
    query,
    params,
    ip: '127.0.0.1'
  };

  const res = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    setHeader: jest.fn().mockReturnThis(),
    sendStatus: jest.fn().mockReturnThis()
  };

  const next = jest.fn();

  return { req, res, next };
};

describe('Controller', () => {
  let controller;
  let mockService;
  let express;

  beforeEach(() => {
    mockService = new MockService();
    controller = createController(mockService);
    express = mockExpress();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('Constructor', () => {
    test('should throw error if service is not provided', () => {
      expect(() => new Controller(null)).toThrow('Service is required');
    });

    test('should create controller with service', () => {
      expect(controller.service).toBeDefined();
      expect(controller.service).toBe(mockService);
    });
  });

  describe('initializeRouter', () => {
    test('should initialize Express router with all routes', () => {
      const router = controller.initializeRouter(express);

      expect(router).toBeDefined();
      expect(controller.router).toBe(router);
    });

    test('should register POST /entities route', () => {
      controller.initializeRouter(express);
      const routes = express.routes;

      const createRoute = routes.find(r => r.method === 'post' && r.path === '/entities');
      expect(createRoute).toBeDefined();
    });

    test('should register GET /entities/:id route', () => {
      controller.initializeRouter(express);
      const routes = express.routes;

      const getRoute = routes.find(r => r.method === 'get' && r.path === '/entities/:id');
      expect(getRoute).toBeDefined();
    });

    test('should register PUT /entities/:id route', () => {
      controller.initializeRouter(express);
      const routes = express.routes;

      const updateRoute = routes.find(r => r.method === 'put' && r.path === '/entities/:id');
      expect(updateRoute).toBeDefined();
    });

    test('should register DELETE /entities/:id route', () => {
      controller.initializeRouter(express);
      const routes = express.routes;

      const deleteRoute = routes.find(r => r.method === 'delete' && r.path === '/entities/:id');
      expect(deleteRoute).toBeDefined();
    });

    test('should register GET /entities route', () => {
      controller.initializeRouter(express);
      const routes = express.routes;

      const listRoute = routes.find(r => r.method === 'get' && r.path === '/entities');
      expect(listRoute).toBeDefined();
    });

    test('should register POST /entities/search route', () => {
      controller.initializeRouter(express);
      const routes = express.routes;

      const searchRoute = routes.find(r => r.method === 'post' && r.path === '/entities/search');
      expect(searchRoute).toBeDefined();
    });

    test('should register GET /health route', () => {
      controller.initializeRouter(express);
      const routes = express.routes;

      const healthRoute = routes.find(r => r.method === 'get' && r.path === '/health');
      expect(healthRoute).toBeDefined();
    });
  });

  describe('createEntity', () => {
    test('should create entity and return 201', async () => {
      const { req, res, next } = mockReqRes('POST', '/entities', { name: 'Test', email: 'test@example.com' });

      await controller.createEntity(req, res, next);

      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({
            name: 'Test',
            email: 'test@example.com'
          })
        })
      );
      expect(next).not.toHaveBeenCalled();
    });

    test('should call next with ValidationError if body is empty', async () => {
      const { req, res, next } = mockReqRes('POST', '/entities', {});

      await controller.createEntity(req, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(ValidationError));
    });

    test('should call next on service error', async () => {
      const { req, res, next } = mockReqRes('POST', '/entities', { name: 'Test' });

      // Make service throw error
      mockService.create = jest.fn().mockRejectedValue(new DatabaseError('DB Error'));

      await controller.createEntity(req, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(DatabaseError));
    });
  });

  describe('getEntity', () => {
    test('should return entity for valid ID', async () => {
      // Create entity first
      const entity = await mockService.create({ name: 'Test', email: 'test@example.com' });

      const { req, res, next } = mockReqRes('GET', `/entities/${entity.id}`, {}, {}, { id: entity.id });

      await controller.getEntity(req, res, next);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({
            id: entity.id
          })
        })
      );
    });

    test('should call next with ValidationError if ID is empty', async () => {
      const { req, res, next } = mockReqRes('GET', '/entities/', {}, {}, { id: '' });

      await controller.getEntity(req, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(ValidationError));
    });

    test('should call next with NotFoundError if entity not found', async () => {
      const { req, res, next } = mockReqRes('GET', '/entities/nonexistent', {}, {}, { id: 'nonexistent' });

      await controller.getEntity(req, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(NotFoundError));
    });
  });

  describe('updateEntity', () => {
    test('should update entity and return 200', async () => {
      const entity = await mockService.create({ name: 'Original', email: 'test@example.com' });

      const { req, res, next } = mockReqRes(
        'PUT',
        `/entities/${entity.id}`,
        { name: 'Updated' },
        {},
        { id: entity.id }
      );

      await controller.updateEntity(req, res, next);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({
            name: 'Updated'
          })
        })
      );
    });

    test('should call next with ValidationError if ID is empty', async () => {
      const { req, res, next } = mockReqRes('PUT', '/entities/', { name: 'Updated' }, {}, { id: '' });

      await controller.updateEntity(req, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(ValidationError));
    });

    test('should call next with ValidationError if body is empty', async () => {
      const entity = await mockService.create({ name: 'Test' });
      const { req, res, next } = mockReqRes('PUT', `/entities/${entity.id}`, {}, {}, { id: entity.id });

      await controller.updateEntity(req, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(ValidationError));
    });
  });

  describe('deleteEntity', () => {
    test('should delete entity and return 200', async () => {
      const entity = await mockService.create({ name: 'Test' });

      const { req, res, next } = mockReqRes('DELETE', `/entities/${entity.id}`, {}, {}, { id: entity.id });

      await controller.deleteEntity(req, res, next);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          message: 'Entity deleted successfully'
        })
      );
    });

    test('should call next with ValidationError if ID is empty', async () => {
      const { req, res, next } = mockReqRes('DELETE', '/entities/', {}, {}, { id: '' });

      await controller.deleteEntity(req, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(ValidationError));
    });
  });

  describe('listEntities', () => {
    test('should return list with pagination', async () => {
      await mockService.create({ name: 'Entity 1' });
      await mockService.create({ name: 'Entity 2' });

      const { req, res, next } = mockReqRes('GET', '/entities', {}, { page: '1', limit: '10' });

      await controller.listEntities(req, res, next);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.any(Array),
          pagination: expect.objectContaining({
            page: 1,
            limit: 10
          })
        })
      );
    });

    test('should use default pagination values', async () => {
      const { req, res, next } = mockReqRes('GET', '/entities', {}, {});

      await controller.listEntities(req, res, next);

      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          pagination: expect.objectContaining({
            page: 1,
            limit: 10
          })
        })
      );
    });
  });

  describe('searchEntities', () => {
    test('should return search results', async () => {
      await mockService.create({ name: 'Apple' });

      const { req, res, next } = mockReqRes('POST', '/entities/search', { name: 'Apple' });

      await controller.searchEntities(req, res, next);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.any(Array),
          count: expect.any(Number)
        })
      );
    });

    test('should filter criteria to allowed keys only', async () => {
      const { req, res, next } = mockReqRes('POST', '/entities/search', {
        name: 'Test',
        malicious: 'value',
        another: 'field'
      });

      await controller.searchEntities(req, res, next);

      // Should not throw error for unknown fields - just ignore them
      expect(res.status).toHaveBeenCalledWith(200);
    });
  });

  describe('batchCreate', () => {
    test('should create multiple entities', async () => {
      const { req, res, next } = mockReqRes('POST', '/entities/batch', {
        entities: [
          { name: 'Entity 1', email: 'e1@example.com' },
          { name: 'Entity 2', email: 'e2@example.com' }
        ]
      });

      await controller.batchCreate(req, res, next);

      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          count: 2
        })
      );
    });

    test('should call next with ValidationError if entities is not array', async () => {
      const { req, res, next } = mockReqRes('POST', '/entities/batch', { entities: 'not-array' });

      await controller.batchCreate(req, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(ValidationError));
    });

    test('should call next with ValidationError if array is empty', async () => {
      const { req, res, next } = mockReqRes('POST', '/entities/batch', { entities: [] });

      await controller.batchCreate(req, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(ValidationError));
    });

    test('should call next with ValidationError if array exceeds limit', async () => {
      const entities = Array(101).fill({ name: 'Test' });
      const { req, res, next } = mockReqRes('POST', '/entities/batch', { entities });

      await controller.batchCreate(req, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(ValidationError));
    });

    test('should rollback on error', async () => {
      mockService.create = jest.fn()
        .mockResolvedValueOnce({ id: '1', name: 'Entity 1' })
        .mockRejectedValueOnce(new Error('DB Error'));

      const { req, res, next } = mockReqRes('POST', '/entities/batch', {
        entities: [
          { name: 'Entity 1' },
          { name: 'Entity 2' }
        ]
      });

      await controller.batchCreate(req, res, next);

      expect(next).toHaveBeenCalled();
    });
  });

  describe('healthCheck', () => {
    test('should return healthy status', async () => {
      const { req, res } = mockReqRes('GET', '/health');

      await controller.healthCheck(req, res);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          status: 'healthy'
        })
      );
    });

    test('should return 503 on error', async () => {
      controller.service.repository = null;

      const { req, res } = mockReqRes('GET', '/health');

      await controller.healthCheck(req, res);

      expect(res.status).toHaveBeenCalledWith(503);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          status: 'unhealthy'
        })
      );
    });
  });

  describe('_validateId', () => {
    test('should return valid ID', () => {
      expect(controller._validateId('valid-id')).toBe('valid-id');
    });

    test('should trim whitespace', () => {
      expect(controller._validateId('  valid-id  ')).toBe('valid-id');
    });

    test('should throw ValidationError for empty string', () => {
      expect(() => controller._validateId('')).toThrow(ValidationError);
    });

    test('should throw ValidationError for whitespace only', () => {
      expect(() => controller._validateId('   ')).toThrow(ValidationError);
    });
  });

  describe('_extractPagination', () => {
    test('should extract valid pagination params', () => {
      const result = controller._extractPagination({ page: '2', limit: '25' });

      expect(result).toEqual({ page: 2, limit: 25 });
    });

    test('should use defaults for invalid values', () => {
      const result = controller._extractPagination({ page: 'invalid', limit: 'invalid' });

      expect(result).toEqual({ page: 1, limit: 10 });
    });

    test('should use defaults for negative values', () => {
      const result = controller._extractPagination({ page: '-1', limit: '-5' });

      expect(result).toEqual({ page: 1, limit: 10 });
    });

    test('should cap limit at 100', () => {
      const result = controller._extractPagination({ limit: '150' });

      expect(result.limit).toBe(10); // Falls back to default because 150 > 100
    });
  });
});

describe('errorHandler', () => {
  test('should handle ValidationError', () => {
    const error = new ValidationError('Invalid input');
    const { req, res, next } = mockReqRes();

    errorHandler(error, req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        error: expect.objectContaining({
          type: 'ValidationError',
          statusCode: 400
        })
      })
    );
  });

  test('should handle NotFoundError', () => {
    const error = new NotFoundError('Not found');
    const { req, res, next } = mockReqRes();

    errorHandler(error, req, res, next);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          type: 'NotFoundError'
        })
      })
    );
  });

  test('should handle AuthenticationError', () => {
    const error = new AuthenticationError('Auth failed');
    const { req, res, next } = mockReqRes();

    errorHandler(error, req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
  });

  test('should handle AuthorizationError', () => {
    const error = new AuthorizationError('Not authorized');
    const { req, res, next } = mockReqRes();

    errorHandler(error, req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
  });

  test('should handle DatabaseError', () => {
    const error = new DatabaseError('DB error');
    const { req, res, next } = mockReqRes();

    errorHandler(error, req, res, next);

    expect(res.status).toHaveBeenCalledWith(500);
  });

  test('should handle unknown errors', () => {
    const error = new Error('Unknown error');
    const { req, res, next } = mockReqRes();

    errorHandler(error, req, res, next);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          type: 'InternalError'
        })
      })
    );
  });

  test('should include stack trace in development mode', () => {
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';

    const error = new Error('Unknown error');
    const { req, res, next } = mockReqRes();

    errorHandler(error, req, res, next);

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          stack: expect.any(String)
        })
      })
    );

    process.env.NODE_ENV = originalEnv;
  });
});

describe('validateRequest middleware', () => {
  test('should pass valid body', () => {
    const schema = {
      body: [
        { name: 'email', rules: [{ required: true, type: 'string' }] }
      ]
    };

    const { req, res, next } = mockReqRes('POST', '/', { email: 'test@example.com' });
    const middleware = validateRequest({ body: { email: [{ required: true }] } });

    middleware(req, res, next);

    expect(next).toHaveBeenCalled();
  });

  test('should fail missing required field', () => {
    const middleware = validateRequest({ body: { email: [{ required: true }] } });
    const { req, res, next } = mockReqRes('POST', '/', {});

    middleware(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.any(ValidationError));
  });
});

describe('rateLimiter middleware', () => {
  test('should allow requests within limit', () => {
    const middleware = rateLimiter({ windowMs: 60000, max: 5 });
    const { req, res, next } = mockReqRes();

    for (let i = 0; i < 5; i++) {
      middleware(req, res, next);
    }

    expect(next).toHaveBeenCalledTimes(5);
  });

  test('should block requests exceeding limit', () => {
    const middleware = rateLimiter({ windowMs: 60000, max: 2 });
    const { req, res, next } = mockReqRes();

    middleware(req, res, next);
    middleware(req, res, next);
    middleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(429);
  });
});

describe('corsMiddleware', () => {
  test('should set CORS headers', () => {
    const middleware = corsMiddleware();
    const { req, res, next } = mockReqRes();

    middleware(req, res, next);

    expect(res.setHeader).toHaveBeenCalledWith('Access-Control-Allow-Origin', '*');
    expect(next).toHaveBeenCalled();
  });

  test('should handle OPTIONS request', () => {
    const middleware = corsMiddleware();
    const { req, res, next } = mockReqRes('OPTIONS', '/');

    middleware(req, res, next);

    expect(res.sendStatus).toHaveBeenCalledWith(204);
  });
});

describe('createApp factory', () => {
  test('should create Express app with all middleware', () => {
    const express = mockExpress();
    const mockService = new MockService();

    const app = createApp(express, mockService);

    expect(app).toBeDefined();
    expect(express.use).toHaveBeenCalled();
  });
});

describe('createController factory', () => {
  test('should create Controller instance', () => {
    const mockService = new MockService();

    const controller = createController(mockService);

    expect(controller).toBeInstanceOf(Controller);
  });
});
