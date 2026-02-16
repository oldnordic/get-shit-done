/**
 * JWT Authentication Middleware
 * Token generation, verification, and session management
 */

const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { queryOne, queryRun, queryAll } = require('../database/connection');

// Token configuration
const ACCESS_TOKEN_EXPIRY = '15m';
const REFRESH_TOKEN_EXPIRY = '7d';
const TOKEN_SECRET = process.env.JWT_SECRET || crypto.randomBytes(64).toString('hex');

/**
 * Custom error classes for authentication
 */
class UnauthorizedError extends Error {
  constructor(message = 'Unauthorized') {
    super(message);
    this.name = 'UnauthorizedError';
    this.statusCode = 401;
  }
}

class ForbiddenError extends Error {
  constructor(message = 'Forbidden') {
    super(message);
    this.name = 'ForbiddenError';
    this.statusCode = 403;
  }
}

class TokenExpiredError extends Error {
  constructor(message = 'Token expired') {
    super(message);
    this.name = 'TokenExpiredError';
    this.statusCode = 401;
  }
}

/**
 * JWT Token Utilities
 */
class TokenUtils {
  /**
   * Generate access token for user
   * @param {Object} user - User object
   * @returns {string} JWT token
   */
  static generateToken(user) {
    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      type: 'access'
    };

    return jwt.sign(payload, TOKEN_SECRET, {
      expiresIn: ACCESS_TOKEN_EXPIRY,
      issuer: 'user-auth-service',
      audience: 'user-auth-api'
    });
  }

  /**
   * Generate refresh token for user
   * @param {Object} user - User object
   * @returns {string} JWT refresh token
   */
  static generateRefreshToken(user) {
    const payload = {
      sub: user.id,
      type: 'refresh',
      token_id: crypto.randomUUID()
    };

    return jwt.sign(payload, TOKEN_SECRET, {
      expiresIn: REFRESH_TOKEN_EXPIRY,
      issuer: 'user-auth-service',
      audience: 'user-auth-api'
    });
  }

  /**
   * Generate both access and refresh tokens
   * @param {Object} user - User object
   * @returns {Object} Access and refresh tokens
   */
  static generateTokenPair(user) {
    return {
      accessToken: this.generateToken(user),
      refreshToken: this.generateRefreshToken(user),
      expiresIn: 900 // 15 minutes in seconds
    };
  }

  /**
   * Verify and decode JWT token
   * @param {string} token - JWT token
   * @returns {Object} Decoded payload
   */
  static verifyToken(token) {
    try {
      const decoded = jwt.verify(token, TOKEN_SECRET, {
        issuer: 'user-auth-service',
        audience: 'user-auth-api'
      });

      // Check token type
      if (!decoded.type) {
        throw new UnauthorizedError('Invalid token format');
      }

      return decoded;
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        throw new TokenExpiredError();
      }
      throw new UnauthorizedError('Invalid token');
    }
  }

  /**
   * Refresh access token using refresh token
   * @param {string} refreshToken - Refresh token
   * @returns {Object} New token pair
   */
  static refreshToken(refreshToken) {
    const decoded = this.verifyToken(refreshToken);

    if (decoded.type !== 'refresh') {
      throw new UnauthorizedError('Invalid token type for refresh');
    }

    // Load user from database
    const user = queryOne(
      'SELECT * FROM users WHERE id = ? AND deleted_at IS NULL',
      [decoded.sub]
    );

    if (!user) {
      throw new UnauthorizedError('User not found');
    }

    return {
      accessToken: this.generateToken(user),
      expiresIn: 900
    };
  }

  /**
   * Extract token from Authorization header
   * @param {string} authHeader - Authorization header value
   * @returns {string|null} Extracted token
   */
  static extractToken(authHeader) {
    if (!authHeader) {
      return null;
    }

    const parts = authHeader.split(' ');
    if (parts.length !== 2 || parts[0] !== 'Bearer') {
      return null;
    }

    return parts[1];
  }
}

/**
 * Session Management
 */
class SessionManager {
  /**
   * Create a new session
   * @param {number} userId - User ID
   * @param {string} accessToken - JWT access token
   * @param {string} refreshToken - JWT refresh token
   * @param {Object} metadata - Session metadata (userAgent, ipAddress)
   * @returns {number} Session ID
   */
  static createSession(userId, accessToken, refreshToken, metadata = {}) {
    const decoded = TokenUtils.verifyToken(accessToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(); // 7 days

    const result = queryRun(
      `INSERT INTO sessions (user_id, token, refresh_token, user_agent, ip_address, expires_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        userId,
        accessToken,
        refreshToken,
        metadata.userAgent || null,
        metadata.ipAddress || null,
        expiresAt
      ]
    );

    return result.lastInsertRowid;
  }

  /**
   * Invalidate a session
   * @param {string} token - Access token
   * @returns {boolean} True if session invalidated
   */
  static invalidateSession(token) {
    const result = queryRun(
      'UPDATE sessions SET is_valid = 0 WHERE token = ?',
      [token]
    );

    return result.changes > 0;
  }

  /**
   * Invalidate all user sessions
   * @param {number} userId - User ID
   * @returns {number} Number of sessions invalidated
   */
  static invalidateAllUserSessions(userId) {
    const result = queryRun(
      'UPDATE sessions SET is_valid = 0 WHERE user_id = ?',
      [userId]
    );

    return result.changes;
  }

  /**
   * Validate session
   * @param {string} token - Access token
   * @returns {Object|null} Session data if valid
   */
  static validateSession(token) {
    const session = queryOne(
      `SELECT s.*, u.email, u.role
       FROM sessions s
       JOIN users u ON s.user_id = u.id
       WHERE s.token = ? AND s.is_valid = 1 AND s.expires_at > datetime("now")
       LIMIT 1`,
      [token]
    );

    return session;
  }

  /**
   * Clean up expired sessions
   * @returns {number} Number of sessions cleaned
   */
  static cleanupExpiredSessions() {
    const result = queryRun(
      'DELETE FROM sessions WHERE expires_at < datetime("now") OR is_valid = 0'
    );

    return result.changes;
  }

  /**
   * Get active sessions for user
   * @param {number} userId - User ID
   * @returns {Array} Active sessions
   */
  static getUserSessions(userId) {
    return queryAll(
      `SELECT id, user_agent, ip_address, created_at, last_used_at, expires_at
       FROM sessions
       WHERE user_id = ? AND is_valid = 1 AND expires_at > datetime("now")
       ORDER BY created_at DESC`,
      [userId]
    );
  }

  /**
   * Update session last used timestamp
   * @param {string} token - Access token
   */
  static updateLastUsed(token) {
    queryRun(
      'UPDATE sessions SET last_used_at = datetime("now") WHERE token = ?',
      [token]
    );
  }
}

/**
 * Authentication Middleware
 */

/**
 * Required authentication middleware
 * Verifies JWT token and attaches user to request
 */
function authenticate(req, res, next) {
  try {
    const token = TokenUtils.extractToken(req.headers.authorization);

    if (!token) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Missing authentication token'
      });
    }

    // Verify token
    const decoded = TokenUtils.verifyToken(token);

    // Verify session is valid
    const session = SessionManager.validateSession(token);
    if (!session) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Invalid or expired session'
      });
    }

    // Update last used timestamp
    SessionManager.updateLastUsed(token);

    // Attach user to request
    req.user = {
      id: decoded.sub,
      email: decoded.email,
      role: decoded.role
    };

    req.session = {
      id: session.id,
      token: token
    };

    next();
  } catch (err) {
    if (err instanceof TokenExpiredError) {
      return res.status(401).json({
        error: 'TokenExpired',
        message: 'Authentication token has expired'
      });
    }

    return res.status(401).json({
      error: 'Unauthorized',
      message: err.message
    });
  }
}

/**
 * Optional authentication middleware
 * Attaches user if token present, doesn't require it
 */
function optionalAuth(req, res, next) {
  try {
    const token = TokenUtils.extractToken(req.headers.authorization);

    if (token) {
      const decoded = TokenUtils.verifyToken(token);
      const session = SessionManager.validateSession(token);

      if (session) {
        req.user = {
          id: decoded.sub,
          email: decoded.email,
          role: decoded.role
        };
        req.session = {
          id: session.id,
          token: token
        };
      }
    }

    next();
  } catch (err) {
    // Continue without auth on error
    next();
  }
}

/**
 * Role-based access control middleware factory
 * @param {string|Array<string>} roles - Required role(s)
 * @returns {Function} Express middleware
 */
function requireRole(roles) {
  const requiredRoles = Array.isArray(roles) ? roles : [roles];

  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Authentication required'
      });
    }

    if (!requiredRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: 'Forbidden',
        message: `Requires one of roles: ${requiredRoles.join(', ')}`
      });
    }

    next();
  };
}

/**
 * Admin-only middleware shortcut
 */
function requireAdmin(req, res, next) {
  return requireRole('admin')(req, res, next);
}

/**
 * Error handler middleware
 */
function authErrorHandler(err, req, res, next) {
  if (err instanceof UnauthorizedError || err instanceof TokenExpiredError) {
    return res.status(err.statusCode).json({
      error: err.name,
      message: err.message
    });
  }

  if (err instanceof ForbiddenError) {
    return res.status(err.statusCode).json({
      error: err.name,
      message: err.message
    });
  }

  next(err);
}

module.exports = {
  TokenUtils,
  SessionManager,
  authenticate,
  optionalAuth,
  requireRole,
  requireAdmin,
  authErrorHandler,
  UnauthorizedError,
  ForbiddenError,
  TokenExpiredError,
  ACCESS_TOKEN_EXPIRY,
  REFRESH_TOKEN_EXPIRY
};
