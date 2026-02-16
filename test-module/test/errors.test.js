/**
 * Error Classes Tests
 *
 * Comprehensive tests for custom error classes
 */

const {
  AppError,
  ValidationError,
  NotFoundError,
  DatabaseError,
  AuthenticationError,
  AuthorizationError,
  ConflictError,
  RateLimitError
} = require('../errors');

describe('AppError', () => {
  test('should create error with message and default status code', () => {
    const error = new AppError('Something went wrong');

    expect(error.message).toBe('Something went wrong');
    expect(error.statusCode).toBe(500);
    expect(error.name).toBe('AppError');
  });

  test('should create error with custom status code', () => {
    const error = new AppError('Not found', 404);

    expect(error.statusCode).toBe(404);
  });

  test('should have isOperational flag', () => {
    const error = new AppError('Operational error');

    expect(error.isOperational).toBe(true);
  });

  test('should capture stack trace', () => {
    const error = new AppError('Error with stack');

    expect(error.stack).toBeDefined();
    expect(error.stack).toContain('AppError');
  });
});

describe('ValidationError', () => {
  test('should create ValidationError with 400 status', () => {
    const error = new ValidationError('Invalid input');

    expect(error.message).toBe('Invalid input');
    expect(error.statusCode).toBe(400);
    expect(error.name).toBe('ValidationError');
    expect(error instanceof AppError).toBe(true);
  });
});

describe('NotFoundError', () => {
  test('should create NotFoundError with 404 status', () => {
    const error = new NotFoundError('Resource not found');

    expect(error.message).toBe('Resource not found');
    expect(error.statusCode).toBe(404);
    expect(error.name).toBe('NotFoundError');
    expect(error instanceof AppError).toBe(true);
  });
});

describe('DatabaseError', () => {
  test('should create DatabaseError with 500 status', () => {
    const error = new DatabaseError('Database failed');

    expect(error.message).toBe('Database failed');
    expect(error.statusCode).toBe(500);
    expect(error.name).toBe('DatabaseError');
    expect(error instanceof AppError).toBe(true);
  });

  test('should store original error', () => {
    const originalError = new Error('SQLITE_ERROR');
    const error = new DatabaseError('Database failed', originalError);

    expect(error.originalError).toBe(originalError);
  });

  test('should handle null original error', () => {
    const error = new DatabaseError('Database failed', null);

    expect(error.originalError).toBeNull();
  });
});

describe('AuthenticationError', () => {
  test('should create AuthenticationError with 401 status', () => {
    const error = new AuthenticationError('Invalid credentials');

    expect(error.message).toBe('Invalid credentials');
    expect(error.statusCode).toBe(401);
    expect(error.name).toBe('AuthenticationError');
    expect(error instanceof AppError).toBe(true);
  });

  test('should use default message if none provided', () => {
    const error = new AuthenticationError();

    expect(error.message).toBe('Authentication failed');
    expect(error.statusCode).toBe(401);
  });
});

describe('AuthorizationError', () => {
  test('should create AuthorizationError with 403 status', () => {
    const error = new AuthorizationError('Access denied');

    expect(error.message).toBe('Access denied');
    expect(error.statusCode).toBe(403);
    expect(error.name).toBe('AuthorizationError');
    expect(error instanceof AppError).toBe(true);
  });

  test('should use default message if none provided', () => {
    const error = new AuthorizationError();

    expect(error.message).toBe('Insufficient permissions');
  });
});

describe('ConflictError', () => {
  test('should create ConflictError with 409 status', () => {
    const error = new ConflictError('Resource conflict');

    expect(error.message).toBe('Resource conflict');
    expect(error.statusCode).toBe(409);
    expect(error.name).toBe('ConflictError');
    expect(error instanceof AppError).toBe(true);
  });
});

describe('RateLimitError', () => {
  test('should create RateLimitError with 429 status', () => {
    const error = new RateLimitError('Too many requests');

    expect(error.message).toBe('Too many requests');
    expect(error.statusCode).toBe(429);
    expect(error.name).toBe('RateLimitError');
    expect(error instanceof AppError).toBe(true);
  });

  test('should store retryAfter value', () => {
    const error = new RateLimitError('Slow down', 120);

    expect(error.retryAfter).toBe(120);
  });

  test('should use default retryAfter if not specified', () => {
    const error = new RateLimitError();

    expect(error.retryAfter).toBe(60);
    expect(error.message).toBe('Too many requests');
  });
});

describe('Error instanceof checks', () => {
  test('should correctly identify error types', () => {
    const validationError = new ValidationError('Invalid');
    const notFoundError = new NotFoundError('Not found');
    const databaseError = new DatabaseError('DB error');
    const authError = new AuthenticationError('Auth failed');
    const authzError = new AuthorizationError('Not authorized');
    const conflictError = new ConflictError('Conflict');
    const rateLimitError = new RateLimitError('Rate limited');

    expect(validationError instanceof ValidationError).toBe(true);
    expect(notFoundError instanceof NotFoundError).toBe(true);
    expect(databaseError instanceof DatabaseError).toBe(true);
    expect(authError instanceof AuthenticationError).toBe(true);
    expect(authzError instanceof AuthorizationError).toBe(true);
    expect(conflictError instanceof ConflictError).toBe(true);
    expect(rateLimitError instanceof RateLimitError).toBe(true);
  });

  test('should all be instances of AppError', () => {
    const errors = [
      new ValidationError('Invalid'),
      new NotFoundError('Not found'),
      new DatabaseError('DB error'),
      new AuthenticationError('Auth failed'),
      new AuthorizationError('Not authorized'),
      new ConflictError('Conflict'),
      new RateLimitError('Rate limited')
    ];

    errors.forEach(error => {
      expect(error instanceof AppError).toBe(true);
      expect(error instanceof Error).toBe(true);
    });
  });
});

describe('Error serialization', () => {
  test('should serialize to JSON correctly', () => {
    const error = new ValidationError('Invalid input');
    const json = JSON.stringify(error);

    expect(json).toContain('ValidationError');
    expect(json).toContain('Invalid input');
    expect(json).toContain('400');
  });

  test('should preserve custom properties when serialized', () => {
    const original = new Error('Original error');
    const error = new DatabaseError('DB failed', original);
    const json = JSON.parse(JSON.stringify(error));

    // Note: originalError won't serialize well due to circular refs
    // but other properties should
    expect(json.name).toBe('DatabaseError');
    expect(json.message).toBe('DB failed');
    expect(json.statusCode).toBe(500);
  });
});
