/**
 * Controller Layer Module
 *
 * Provides Express route handlers for HTTP request/response handling.
 * Integrates with service layer for business logic and implements
 * error middleware for consistent error responses.
 *
 * @module controller
 */

const { ValidationError, NotFoundError, DatabaseError, AuthenticationError, AuthorizationError } = require('./errors');
const logger = require('./logger');

/**
 * Controller class for handling HTTP requests
 * @class
 */
class Controller {
  /**
   * Create a new Controller instance
   * @param {Object} service - The service instance for business logic
   * @throws {Error} If service is not provided or invalid
   */
  constructor(service) {
    if (!service) {
      throw new Error('Service is required for Controller initialization');
    }
    this.service = service;
    this.router = null;
  }

  /**
   * Initialize Express router with all routes
   * @param {Object} express - Express module
   * @returns {Object} Configured Express router
   */
  initializeRouter(express) {
    const router = express.Router();
    this.router = router;

    // Bind all routes
    router.post('/entities', this.createEntity.bind(this));
    router.get('/entities/:id', this.getEntity.bind(this));
    router.put('/entities/:id', this.updateEntity.bind(this));
    router.delete('/entities/:id', this.deleteEntity.bind(this));
    router.get('/entities', this.listEntities.bind(this));
    router.post('/entities/search', this.searchEntities.bind(this));

    // Health check endpoint
    router.get('/health', this.healthCheck.bind(this));

    // Batch operations
    router.post('/entities/batch', this.batchCreate.bind(this));

    return router;
  }

  /**
   * Create a new entity
   * @route POST /entities
   * @param {Object} req - Express request object
   * @param {Object} res - Express response object
   * @param {Function} next - Express next middleware function
   */
  async createEntity(req, res, next) {
    try {
      logger.info('Controller: Creating entity', { body: req.body });

      // Validate request body exists
      if (!req.body || Object.keys(req.body).length === 0) {
        throw new ValidationError('Request body cannot be empty');
      }

      const entity = await this.service.create(req.body);

      res.status(201).json({
        success: true,
        data: entity,
        message: 'Entity created successfully'
      });

    } catch (error) {
      next(error);
    }
  }

  /**
   * Get an entity by ID
   * @route GET /entities/:id
   * @param {Object} req - Express request object
   * @param {Object} res - Express response object
   * @param {Function} next - Express next middleware function
   */
  async getEntity(req, res, next) {
    try {
      const { id } = req.params;

      logger.info('Controller: Getting entity', { id });

      // Validate ID parameter
      if (!id || id.trim() === '') {
        throw new ValidationError('ID parameter is required');
      }

      const entity = await this.service.read(id);

      res.status(200).json({
        success: true,
        data: entity
      });

    } catch (error) {
      next(error);
    }
  }

  /**
   * Update an existing entity
   * @route PUT /entities/:id
   * @param {Object} req - Express request object
   * @param {Object} res - Express response object
   * @param {Function} next - Express next middleware function
   */
  async updateEntity(req, res, next) {
    try {
      const { id } = req.params;

      logger.info('Controller: Updating entity', { id, body: req.body });

      // Validate ID parameter
      if (!id || id.trim() === '') {
        throw new ValidationError('ID parameter is required');
      }

      // Validate request body exists
      if (!req.body || Object.keys(req.body).length === 0) {
        throw new ValidationError('Request body cannot be empty');
      }

      const entity = await this.service.update(id, req.body);

      res.status(200).json({
        success: true,
        data: entity,
        message: 'Entity updated successfully'
      });

    } catch (error) {
      next(error);
    }
  }

  /**
   * Delete an entity
   * @route DELETE /entities/:id
   * @param {Object} req - Express request object
   * @param {Object} res - Express response object
   * @param {Function} next - Express next middleware function
   */
  async deleteEntity(req, res, next) {
    try {
      const { id } = req.params;

      logger.info('Controller: Deleting entity', { id });

      // Validate ID parameter
      if (!id || id.trim() === '') {
        throw new ValidationError('ID parameter is required');
      }

      await this.service.delete(id);

      res.status(200).json({
        success: true,
        message: 'Entity deleted successfully'
      });

    } catch (error) {
      next(error);
    }
  }

  /**
   * List entities with pagination and filtering
   * @route GET /entities
   * @param {Object} req - Express request object
   * @param {Object} res - Express response object
   * @param {Function} next - Express next middleware function
   */
  async listEntities(req, res, next) {
    try {
      const options = {
        page: parseInt(req.query.page) || 1,
        limit: parseInt(req.query.limit) || 10,
        status: req.query.status,
        sort: req.query.sort || 'created_at',
        order: req.query.order || 'desc'
      };

      logger.info('Controller: Listing entities', { options });

      const result = await this.service.list(options);

      res.status(200).json({
        success: true,
        data: result.data,
        pagination: result.pagination
      });

    } catch (error) {
      next(error);
    }
  }

  /**
   * Search entities by criteria
   * @route POST /entities/search
   * @param {Object} req - Express request object
   * @param {Object} res - Express response object
   * @param {Function} next - Express next middleware function
   */
  async searchEntities(req, res, next) {
    try {
      const criteria = req.body || {};

      logger.info('Controller: Searching entities', { criteria });

      // Limit search criteria to prevent abuse
      const allowedKeys = ['name', 'email', 'status'];
      const filteredCriteria = {};

      for (const key of allowedKeys) {
        if (criteria[key] !== undefined) {
          filteredCriteria[key] = criteria[key];
        }
      }

      const entities = await this.service.search(filteredCriteria);

      res.status(200).json({
        success: true,
        data: entities,
        count: entities.length
      });

    } catch (error) {
      next(error);
    }
  }

  /**
   * Batch create entities
   * @route POST /entities/batch
   * @param {Object} req - Express request object
   * @param {Object} res - Express response object
   * @param {Function} next - Express next middleware function
   */
  async batchCreate(req, res, next) {
    try {
      const { entities } = req.body;

      logger.info('Controller: Batch creating entities', { count: entities?.length });

      // Validate input
      if (!Array.isArray(entities)) {
        throw new ValidationError('entities must be an array');
      }

      if (entities.length === 0) {
        throw new ValidationError('entities array cannot be empty');
      }

      if (entities.length > 100) {
        throw new ValidationError('Cannot create more than 100 entities at once');
      }

      // Begin transaction
      const transaction = await this.service.beginTransaction();

      try {
        const results = [];

        for (const entityData of entities) {
          const entity = await this.service.create(entityData);
          results.push(entity);
        }

        // Commit transaction
        await this.service.commitTransaction(transaction);

        res.status(201).json({
          success: true,
          data: results,
          count: results.length,
          message: `Successfully created ${results.length} entities`
        });

      } catch (error) {
        // Rollback on error
        await this.service.rollbackTransaction(transaction);
        throw error;
      }

    } catch (error) {
      next(error);
    }
  }

  /**
   * Health check endpoint
   * @route GET /health
   * @param {Object} req - Express request object
   * @param {Object} res - Express response object
   */
  async healthCheck(req, res) {
    try {
      // Check database connectivity
      const stats = this.service.repository?.getStats();

      res.status(200).json({
        success: true,
        status: 'healthy',
        timestamp: new Date().toISOString(),
        database: stats ? {
          connected: true,
          total: stats.total,
          active: stats.active
        } : {
          connected: false
        }
      });

    } catch (error) {
      res.status(503).json({
        success: false,
        status: 'unhealthy',
        timestamp: new Date().toISOString(),
        error: error.message
      });
    }
  }

  /**
   * Parse and validate ID from request
   * @param {string} id - ID from request params
   * @returns {string} Validated ID
   * @throws {ValidationError} If ID is invalid
   */
  _validateId(id) {
    if (!id || typeof id !== 'string' || id.trim() === '') {
      throw new ValidationError('Valid ID is required');
    }
    return id.trim();
  }

  /**
   * Extract pagination parameters from request
   * @param {Object} query - Request query object
   * @returns {Object} Pagination options
   */
  _extractPagination(query) {
    const page = parseInt(query.page, 10);
    const limit = parseInt(query.limit, 10);

    return {
      page: (!isNaN(page) && page > 0) ? page : 1,
      limit: (!isNaN(limit) && limit > 0 && limit <= 100) ? limit : 10
    };
  }

  /**
   * Extract filter parameters from request
   * @param {Object} query - Request query object
   * @returns {Object} Filter options
   */
  _extractFilters(query) {
    const filters = {};
    const allowedFilters = ['status', 'sort', 'order'];

    for (const key of allowedFilters) {
      if (query[key] !== undefined) {
        filters[key] = query[key];
      }
    }

    return filters;
  }
}

/**
 * Error handling middleware for Express
 * @param {Error} error - Error object
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @param {Function} next - Express next middleware function
 */
function errorHandler(error, req, res, next) {
  logger.error('Controller: Error caught by middleware', {
    error: error.message,
    stack: error.stack,
    path: req.path,
    method: req.method
  });

  // Handle known application errors
  if (error instanceof ValidationError) {
    return res.status(400).json({
      success: false,
      error: {
        type: 'ValidationError',
        message: error.message,
        statusCode: 400
      }
    });
  }

  if (error instanceof NotFoundError) {
    return res.status(404).json({
      success: false,
      error: {
        type: 'NotFoundError',
        message: error.message,
        statusCode: 404
      }
    });
  }

  if (error instanceof AuthenticationError) {
    return res.status(401).json({
      success: false,
      error: {
        type: 'AuthenticationError',
        message: error.message,
        statusCode: 401
      }
    });
  }

  if (error instanceof AuthorizationError) {
    return res.status(403).json({
      success: false,
      error: {
        type: 'AuthorizationError',
        message: error.message,
        statusCode: 403
      }
    });
  }

  if (error instanceof DatabaseError) {
    return res.status(500).json({
      success: false,
      error: {
        type: 'DatabaseError',
        message: 'A database error occurred',
        statusCode: 500
      }
    });
  }

  // Handle unknown errors
  const isDevelopment = process.env.NODE_ENV === 'development';

  res.status(500).json({
    success: false,
    error: {
      type: 'InternalError',
      message: isDevelopment ? error.message : 'An internal server error occurred',
      statusCode: 500,
      ...(isDevelopment && { stack: error.stack })
    }
  });
}

/**
 * Request validation middleware
 * @param {Object} schema - Validation schema
 * @returns {Function} Express middleware function
 */
function validateRequest(schema) {
  return (req, res, next) => {
    try {
      const { body, query, params } = req;

      if (schema.body) {
        _validateObject(body, schema.body, 'body');
      }

      if (schema.query) {
        _validateObject(query, schema.query, 'query');
      }

      if (schema.params) {
        _validateObject(params, schema.params, 'params');
      }

      next();
    } catch (error) {
      next(new ValidationError(error.message));
    }
  };
}

/**
 * Validate object against schema rules
 * @private
 * @param {Object} obj - Object to validate
 * @param {Object} schema - Validation schema
 * @param {string} location - Location of data (body, query, params)
 */
function _validateObject(obj, schema, location) {
  for (const [field, rules] of Object.entries(schema)) {
    const value = obj[field];

    for (const rule of rules) {
      if (rule.required && (value === undefined || value === null || value === '')) {
        throw new ValidationError(`${location}.${field} is required`);
      }

      if (value !== undefined && value !== null) {
        if (rule.type && typeof value !== rule.type) {
          throw new ValidationError(`${location}.${field} must be ${rule.type}`);
        }

        if (rule.min && value.length < rule.min) {
          throw new ValidationError(`${location}.${field} must be at least ${rule.min} characters`);
        }

        if (rule.max && value.length > rule.max) {
          throw new ValidationError(`${location}.${field} must not exceed ${rule.max} characters`);
        }

        if (rule.pattern && !rule.pattern.test(value)) {
          throw new ValidationError(`${location}.${field} format is invalid`);
        }
      }
    }
  }
}

/**
 * Request logging middleware
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @param {Function} next - Express next middleware function
 */
function requestLogger(req, res, next) {
  const start = Date.now();

  res.on('finish', () => {
    const duration = Date.now() - start;
    logger.info('HTTP Request', {
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      duration: `${duration}ms`,
      ip: req.ip
    });
  });

  next();
}

/**
 * Rate limiting middleware (simple in-memory implementation)
 * @param {Object} options - Rate limit options
 * @param {number} options.windowMs - Time window in milliseconds
 * @param {number} options.max - Max requests per window
 * @returns {Function} Express middleware function
 */
function rateLimiter(options = {}) {
  const { windowMs = 60000, max = 100 } = options;
  const requests = new Map();

  return (req, res, next) => {
    const key = req.ip || 'unknown';
    const now = Date.now();

    // Clean old entries
    const windowStart = now - windowMs;
    for (const [k, data] of requests.entries()) {
      if (data.resetTime < windowStart) {
        requests.delete(k);
      }
    }

    // Get or create entry
    let entry = requests.get(key);
    if (!entry || entry.resetTime < windowStart) {
      entry = { count: 0, resetTime: now + windowMs };
      requests.set(key, entry);
    }

    // Check limit
    if (entry.count >= max) {
      return res.status(429).json({
        success: false,
        error: {
          type: 'RateLimitError',
          message: 'Too many requests',
          retryAfter: Math.ceil((entry.resetTime - now) / 1000)
        }
      });
    }

    entry.count++;
    next();
  };
}

/**
 * CORS middleware
 * @param {Object} options - CORS options
 * @returns {Function} Express middleware function
 */
function corsMiddleware(options = {}) {
  const {
    origin = '*',
    methods = ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders = ['Content-Type', 'Authorization']
  } = options;

  return (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', methods.join(', '));
    res.setHeader('Access-Control-Allow-Headers', allowedHeaders.join(', '));

    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }

    next();
  };
}

/**
 * Create Express app with all middleware and routes
 * @param {Object} express - Express module
 * @param {Object} service - Service instance
 * @returns {Object} Configured Express app
 */
function createApp(express, service) {
  const app = express();

  // Basic middleware
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Custom middleware
  app.use(requestLogger);
  app.use(corsMiddleware());
  app.use(rateLimiter({ windowMs: 60000, max: 100 }));

  // Create and mount controller
  const controller = new Controller(service);
  const router = controller.initializeRouter(express);
  app.use('/api/v1', router);

  // Error handling (must be last)
  app.use(errorHandler);

  // 404 handler
  app.use((req, res) => {
    res.status(404).json({
      success: false,
      error: {
        type: 'NotFoundError',
        message: `Route ${req.method} ${req.path} not found`,
        statusCode: 404
      }
    });
  });

  return app;
}

/**
 * Factory function to create a Controller instance
 * @param {Object} service - Service instance
 * @returns {Controller} New Controller instance
 */
function createController(service) {
  return new Controller(service);
}

module.exports = {
  Controller,
  createController,
  errorHandler,
  validateRequest,
  requestLogger,
  rateLimiter,
  corsMiddleware,
  createApp
};
