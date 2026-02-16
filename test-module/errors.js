/**
 * Custom Error Classes for the Application
 *
 * Provides typed error classes for better error handling
 *
 * @module errors
 */

/**
 * Base application error
 * @class
 */
class AppError extends Error {
  /**
   * Create an AppError
   * @param {string} message - Error message
   * @param {number} statusCode - HTTP status code
   */
  constructor(message, statusCode = 500) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Validation error for invalid input
 * @class
 */
class ValidationError extends AppError {
  /**
   * Create a ValidationError
   * @param {string} message - Error message
   */
  constructor(message) {
    super(message, 400);
  }
}

/**
 * Not found error for missing resources
 * @class
 */
class NotFoundError extends AppError {
  /**
   * Create a NotFoundError
   * @param {string} message - Error message
   */
  constructor(message) {
    super(message, 404);
  }
}

/**
 * Database error for data layer issues
 * @class
 */
class DatabaseError extends AppError {
  /**
   * Create a DatabaseError
   * @param {string} message - Error message
   * @param {Error} originalError - Original error from database
   */
  constructor(message, originalError = null) {
    super(message, 500);
    this.originalError = originalError;
  }
}

/**
 * Authentication error for failed authentication
 * @class
 */
class AuthenticationError extends AppError {
  /**
   * Create an AuthenticationError
   * @param {string} message - Error message
   */
  constructor(message = 'Authentication failed') {
    super(message, 401);
  }
}

/**
 * Authorization error for insufficient permissions
 * @class
 */
class AuthorizationError extends AppError {
  /**
   * Create an AuthorizationError
   * @param {string} message - Error message
   */
  constructor(message = 'Insufficient permissions') {
    super(message, 403);
  }
}

/**
 * Conflict error for resource conflicts
 * @class
 */
class ConflictError extends AppError {
  /**
   * Create a ConflictError
   * @param {string} message - Error message
   */
  constructor(message) {
    super(message, 409);
  }
}

/**
 * Rate limit error for too many requests
 * @class
 */
class RateLimitError extends AppError {
  /**
   * Create a RateLimitError
   * @param {string} message - Error message
   * @param {number} retryAfter - Seconds until retry
   */
  constructor(message = 'Too many requests', retryAfter = 60) {
    super(message, 429);
    this.retryAfter = retryAfter;
  }
}

module.exports = {
  AppError,
  ValidationError,
  NotFoundError,
  DatabaseError,
  AuthenticationError,
  AuthorizationError,
  ConflictError,
  RateLimitError
};
