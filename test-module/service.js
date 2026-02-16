/**
 * Service Layer Module
 *
 * Provides business logic and CRUD operations for the application.
 * Handles validation, error handling, and logging.
 *
 * @module service
 */

const { ValidationError, NotFoundError, DatabaseError } = require('./errors');
const logger = require('./logger');

/**
 * Service class for managing business entities
 * @class
 */
class Service {
  /**
   * Create a new Service instance
   * @param {Object} repository - The repository instance for data access
   * @throws {Error} If repository is not provided or invalid
   */
  constructor(repository) {
    if (!repository) {
      throw new Error('Repository is required for Service initialization');
    }
    this.repository = repository;
    this.validator = this._createValidator();
  }

  /**
   * Create a validator instance with common validation rules
   * @private
   * @returns {Object} Validator configuration
   */
  _createValidator() {
    return {
      required: (value, fieldName) => {
        if (value === undefined || value === null || value === '') {
          throw new ValidationError(`${fieldName} is required`);
        }
        return true;
      },
      email: (value) => {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(value)) {
          throw new ValidationError('Invalid email format');
        }
        return true;
      },
      minLength: (value, min, fieldName) => {
        if (typeof value === 'string' && value.length < min) {
          throw new ValidationError(`${fieldName} must be at least ${min} characters`);
        }
        return true;
      },
      maxLength: (value, max, fieldName) => {
        if (typeof value === 'string' && value.length > max) {
          throw new ValidationError(`${fieldName} must not exceed ${max} characters`);
        }
        return true;
      }
    };
  }

  /**
   * Validate input data against schema rules
   * @param {Object} data - Data to validate
   * @param {Object} schema - Validation schema
   * @throws {ValidationError} If validation fails
   */
  validate(data, schema) {
    const errors = [];

    for (const [field, rules] of Object.entries(schema)) {
      const value = data[field];

      for (const rule of rules) {
        try {
          if (rule.type === 'required') {
            this.validator.required(value, field);
          } else if (rule.type === 'email') {
            if (value) this.validator.email(value);
          } else if (rule.type === 'minLength') {
            if (value) this.validator.minLength(value, rule.value, field);
          } else if (rule.type === 'maxLength') {
            if (value) this.validator.maxLength(value, rule.value, field);
          } else if (rule.type === 'custom') {
            rule.validate(value, data);
          }
        } catch (error) {
          errors.push(error.message);
        }
      }
    }

    if (errors.length > 0) {
      throw new ValidationError(`Validation failed: ${errors.join(', ')}`);
    }
  }

  /**
   * Create a new entity
   * @param {Object} data - Entity data to create
   * @returns {Promise<Object>} Created entity
   * @throws {ValidationError} If data is invalid
   * @throws {DatabaseError} If database operation fails
   */
  async create(data) {
    try {
      logger.info('Service: Creating new entity', { data });

      // Validate input
      this.validate(data, this._getCreateSchema());

      // Check for duplicates if unique constraint exists
      if (data.email) {
        const existing = await this.repository.findByEmail(data.email);
        if (existing) {
          throw new ValidationError('Entity with this email already exists');
        }
      }

      // Prepare entity data
      const entityData = {
        ...data,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        status: 'active'
      };

      // Create entity through repository
      const entity = await this.repository.create(entityData);

      logger.info('Service: Entity created successfully', { id: entity.id });
      return this._sanitizeEntity(entity);

    } catch (error) {
      logger.error('Service: Error creating entity', { error: error.message });
      throw error instanceof ValidationError ? error : new DatabaseError('Failed to create entity');
    }
  }

  /**
   * Read an entity by ID
   * @param {string} id - Entity ID
   * @returns {Promise<Object>} Entity data
   * @throws {ValidationError} If ID is invalid
   * @throws {NotFoundError} If entity not found
   */
  async read(id) {
    try {
      this.validator.required(id, 'ID');

      logger.info('Service: Reading entity', { id });

      const entity = await this.repository.findById(id);

      if (!entity) {
        throw new NotFoundError(`Entity with ID ${id} not found`);
      }

      logger.info('Service: Entity read successfully', { id });
      return this._sanitizeEntity(entity);

    } catch (error) {
      logger.error('Service: Error reading entity', { id, error: error.message });
      throw error instanceof NotFoundError || error instanceof ValidationError
        ? error
        : new DatabaseError('Failed to read entity');
    }
  }

  /**
   * Update an existing entity
   * @param {string} id - Entity ID
   * @param {Object} data - Updated data
   * @returns {Promise<Object>} Updated entity
   * @throws {ValidationError} If data is invalid
   * @throws {NotFoundError} If entity not found
   */
  async update(id, data) {
    try {
      this.validator.required(id, 'ID');

      if (Object.keys(data).length === 0) {
        throw new ValidationError('Update data cannot be empty');
      }

      logger.info('Service: Updating entity', { id, data });

      // Validate update data
      this.validate(data, this._getUpdateSchema());

      // Check if entity exists
      const existing = await this.repository.findById(id);
      if (!existing) {
        throw new NotFoundError(`Entity with ID ${id} not found`);
      }

      // Prepare update data
      const updateData = {
        ...data,
        updated_at: new Date().toISOString()
      };

      // Update entity through repository
      const updated = await this.repository.update(id, updateData);

      logger.info('Service: Entity updated successfully', { id });
      return this._sanitizeEntity(updated);

    } catch (error) {
      logger.error('Service: Error updating entity', { id, error: error.message });
      throw error instanceof NotFoundError || error instanceof ValidationError
        ? error
        : new DatabaseError('Failed to update entity');
    }
  }

  /**
   * Delete an entity
   * @param {string} id - Entity ID
   * @returns {Promise<boolean>} True if deleted
   * @throws {ValidationError} If ID is invalid
   * @throws {NotFoundError} If entity not found
   */
  async delete(id) {
    try {
      this.validator.required(id, 'ID');

      logger.info('Service: Deleting entity', { id });

      // Check if entity exists
      const existing = await this.repository.findById(id);
      if (!existing) {
        throw new NotFoundError(`Entity with ID ${id} not found`);
      }

      // Perform soft delete
      await this.repository.update(id, {
        status: 'deleted',
        deleted_at: new Date().toISOString()
      });

      logger.info('Service: Entity deleted successfully', { id });
      return true;

    } catch (error) {
      logger.error('Service: Error deleting entity', { id, error: error.message });
      throw error instanceof NotFoundError || error instanceof ValidationError
        ? error
        : new DatabaseError('Failed to delete entity');
    }
  }

  /**
   * List entities with pagination and filtering
   * @param {Object} options - Query options
   * @param {number} options.page - Page number (default: 1)
   * @param {number} options.limit - Items per page (default: 10)
   * @param {string} options.status - Filter by status
   * @param {string} options.sort - Sort field (default: created_at)
   * @param {string} options.order - Sort order (default: desc)
   * @returns {Promise<Object>} Paginated result
   */
  async list(options = {}) {
    try {
      const {
        page = 1,
        limit = 10,
        status,
        sort = 'created_at',
        order = 'desc'
      } = options;

      logger.info('Service: Listing entities', { options });

      // Validate pagination parameters
      if (page < 1) throw new ValidationError('Page must be positive');
      if (limit < 1 || limit > 100) throw new ValidationError('Limit must be between 1 and 100');

      const offset = (page - 1) * limit;

      // Query entities through repository
      const { entities, total } = await this.repository.list({
        offset,
        limit,
        status,
        sort,
        order
      });

      const sanitizedEntities = entities.map(e => this._sanitizeEntity(e));

      return {
        data: sanitizedEntities,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
          hasNext: page < Math.ceil(total / limit),
          hasPrev: page > 1
        }
      };

    } catch (error) {
      logger.error('Service: Error listing entities', { error: error.message });
      throw error instanceof ValidationError
        ? error
        : new DatabaseError('Failed to list entities');
    }
  }

  /**
   * Search entities by criteria
   * @param {Object} criteria - Search criteria
   * @returns {Promise<Array>} Matching entities
   */
  async search(criteria) {
    try {
      logger.info('Service: Searching entities', { criteria });

      const entities = await this.repository.search(criteria);

      return entities.map(e => this._sanitizeEntity(e));

    } catch (error) {
      logger.error('Service: Error searching entities', { error: error.message });
      throw new DatabaseError('Failed to search entities');
    }
  }

  /**
   * Sanitize entity data by removing sensitive fields
   * @private
   * @param {Object} entity - Raw entity data
   * @returns {Object} Sanitized entity
   */
  _sanitizeEntity(entity) {
    const sanitized = { ...entity };
    delete sanitized.password;
    delete sanitized._internal;
    return sanitized;
  }

  /**
   * Get validation schema for create operations
   * @private
   * @returns {Object} Validation schema
   */
  _getCreateSchema() {
    return {
      name: [
        { type: 'required' },
        { type: 'minLength', value: 2 },
        { type: 'maxLength', value: 100 }
      ],
      email: [
        { type: 'email' }
      ]
    };
  }

  /**
   * Get validation schema for update operations
   * @private
   * @returns {Object} Validation schema
   */
  _getUpdateSchema() {
    return {
      name: [
        { type: 'minLength', value: 2 },
        { type: 'maxLength', value: 100 }
      ],
      email: [
        { type: 'email' }
      ]
    };
  }

  /**
   * Begin a transaction for batch operations
   * @returns {Promise<Object>} Transaction handle
   */
  async beginTransaction() {
    return this.repository.beginTransaction();
  }

  /**
   * Commit a transaction
   * @param {Object} transaction - Transaction handle
   * @returns {Promise<void>}
   */
  async commitTransaction(transaction) {
    return this.repository.commitTransaction(transaction);
  }

  /**
   * Rollback a transaction
   * @param {Object} transaction - Transaction handle
   * @returns {Promise<void>}
   */
  async rollbackTransaction(transaction) {
    return this.repository.rollbackTransaction(transaction);
  }
}

/**
 * Factory function to create a Service instance
 * @param {Object} repository - Repository instance
 * @returns {Service} New Service instance
 */
function createService(repository) {
  return new Service(repository);
}

module.exports = {
  Service,
  createService
};
