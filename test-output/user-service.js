/**
 * User Service
 * Comprehensive user management with CRUD operations and password handling
 */

const bcrypt = require('bcrypt');
const crypto = require('crypto');
const { queryOne, queryAll, queryRun, transaction } = require('./database/connection');

// Salt rounds for bcrypt
const SALT_ROUNDS = 12;

// Token expiry times
const RESET_TOKEN_EXPIRY_HOURS = 24;

/**
 * Custom error classes
 */
class UserNotFoundError extends Error {
  constructor(message = 'User not found') {
    super(message);
    this.name = 'UserNotFoundError';
    this.statusCode = 404;
  }
}

class DuplicateUserError extends Error {
  constructor(message = 'User with this email already exists') {
    super(message);
    this.name = 'DuplicateUserError';
    this.statusCode = 409;
  }
}

class InvalidPasswordError extends Error {
  constructor(message = 'Invalid password') {
    super(message);
    this.name = 'InvalidPasswordError';
    this.statusCode = 401;
  }
}

class ValidationError extends Error {
  constructor(message = 'Validation failed', errors = {}) {
    super(message);
    this.name = 'ValidationError';
    this.statusCode = 400;
    this.errors = errors;
  }
}

/**
 * Password utility functions
 */
class PasswordUtils {
  /**
   * Hash a password using bcrypt
   * @param {string} password - Plain text password
   * @returns {Promise<string>} Hashed password
   */
  static async hashPassword(password) {
    if (!password || password.length < 8) {
      throw new ValidationError('Password must be at least 8 characters');
    }
    return bcrypt.hash(password, SALT_ROUNDS);
  }

  /**
   * Compare password with hash
   * @param {string} password - Plain text password
   * @param {string} hash - Hashed password
   * @returns {Promise<boolean>} True if passwords match
   */
  static async comparePassword(password, hash) {
    return bcrypt.compare(password, hash);
  }

  /**
   * Generate a secure random token
   * @param {number} bytes - Number of bytes (default: 32)
   * @returns {string} Hex-encoded token
   */
  static generateResetToken(bytes = 32) {
    return crypto.randomBytes(bytes).toString('hex');
  }

  /**
   * Validate password strength
   * @param {string} password - Password to validate
   * @returns {Object} Validation result
   */
  static validatePasswordStrength(password) {
    const errors = [];

    if (password.length < 8) {
      errors.push('Password must be at least 8 characters');
    }
    if (password.length > 128) {
      errors.push('Password must be less than 128 characters');
    }
    if (!/[a-z]/.test(password)) {
      errors.push('Password must contain at least one lowercase letter');
    }
    if (!/[A-Z]/.test(password)) {
      errors.push('Password must contain at least one uppercase letter');
    }
    if (!/\d/.test(password)) {
      errors.push('Password must contain at least one number');
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }
}

/**
 * Email validation
 * @param {string} email - Email to validate
 * @returns {boolean} True if valid email format
 */
function validateEmail(email) {
  const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
  return emailRegex.test(email);
}

/**
 * Sanitize user data for output (remove sensitive fields)
 * @param {Object} user - User object from database
 * @returns {Object} Sanitized user object
 */
function sanitizeUser(user) {
  const { password_hash, deleted_at, ...sanitized } = user;
  return sanitized;
}

/**
 * User Service Class
 */
class UserService {
  /**
   * @param {Object} database - Database connection object
   */
  constructor(database) {
    this.db = database;
  }

  /**
   * Create a new user
   * @param {string} email - User email
   * @param {string} password - Plain text password
   * @param {Object} userData - Additional user data
   * @returns {Promise<Object>} Created user
   */
  async create(email, password, userData = {}) {
    // Validate email
    if (!validateEmail(email)) {
      throw new ValidationError('Invalid email format');
    }

    // Validate password
    const passwordCheck = PasswordUtils.validatePasswordStrength(password);
    if (!passwordCheck.valid) {
      throw new ValidationError('Password validation failed', { password: passwordCheck.errors });
    }

    // Check for duplicate email
    const existing = queryOne(
      'SELECT id FROM users WHERE email = ? AND deleted_at IS NULL',
      [email.toLowerCase()]
    );

    if (existing) {
      throw new DuplicateUserError();
    }

    // Hash password
    const passwordHash = await PasswordUtils.hashPassword(password);

    // Insert user
    const result = queryRun(
      `INSERT INTO users (email, password_hash, first_name, last_name, role)
       VALUES (?, ?, ?, ?, ?)`,
      [
        email.toLowerCase(),
        passwordHash,
        userData.first_name || null,
        userData.last_name || null,
        userData.role || 'user'
      ]
    );

    // Return created user
    const user = queryOne('SELECT * FROM users WHERE id = ?', [result.lastInsertRowid]);
    return sanitizeUser(user);
  }

  /**
   * Find user by ID
   * @param {number} id - User ID
   * @returns {Promise<Object|null>} User object or null
   */
  async findById(id) {
    if (!id || typeof id !== 'number') {
      throw new ValidationError('Invalid user ID');
    }

    const user = queryOne(
      'SELECT * FROM users WHERE id = ? AND deleted_at IS NULL',
      [id]
    );

    return user ? sanitizeUser(user) : null;
  }

  /**
   * Find user by email
   * @param {string} email - User email
   * @returns {Promise<Object|null>} User object or null
   */
  async findByEmail(email) {
    if (!email || !validateEmail(email)) {
      throw new ValidationError('Invalid email format');
    }

    const user = queryOne(
      'SELECT * FROM users WHERE email = ? AND deleted_at IS NULL',
      [email.toLowerCase()]
    );

    return user ? sanitizeUser(user) : null;
  }

  /**
   * Find user by email (includes password hash for authentication)
   * @param {string} email - User email
   * @returns {Promise<Object|null>} User object or null
   */
  async findByEmailForAuth(email) {
    if (!email || !validateEmail(email)) {
      throw new ValidationError('Invalid email format');
    }

    const user = queryOne(
      'SELECT * FROM users WHERE email = ? AND deleted_at IS NULL',
      [email.toLowerCase()]
    );

    return user || null;
  }

  /**
   * Update user
   * @param {number} id - User ID
   * @param {Object} updates - Fields to update
   * @returns {Promise<Object>} Updated user
   */
  async update(id, updates = {}) {
    const user = await this.findById(id);
    if (!user) {
      throw new UserNotFoundError();
    }

    const allowedFields = ['first_name', 'last_name', 'role', 'is_active', 'email_verified'];
    const fields = [];
    const values = [];

    for (const [key, value] of Object.entries(updates)) {
      if (!allowedFields.includes(key)) {
        continue;
      }

      if (key === 'email' && value !== user.email) {
        // Email change requires validation
        if (!validateEmail(value)) {
          throw new ValidationError('Invalid email format');
        }
        fields.push('email = ?');
        values.push(value.toLowerCase());
      } else {
        fields.push(`${key} = ?`);
        values.push(value);
      }
    }

    if (fields.length === 0) {
      return user;
    }

    values.push(id);

    queryRun(
      `UPDATE users SET ${fields.join(', ')} WHERE id = ?`,
      values
    );

    const updated = queryOne('SELECT * FROM users WHERE id = ?', [id]);
    return sanitizeUser(updated);
  }

  /**
   * Soft delete user
   * @param {number} id - User ID
   * @returns {Promise<boolean>} True if deleted
   */
  async delete(id) {
    const user = await this.findById(id);
    if (!user) {
      throw new UserNotFoundError();
    }

    queryRun(
      'UPDATE users SET deleted_at = datetime("now") WHERE id = ?',
      [id]
    );

    return true;
  }

  /**
   * List users with pagination and filters
   * @param {Object} filters - Query filters
   * @returns {Promise<Object>} Users list with metadata
   */
  async list(filters = {}) {
    const {
      page = 1,
      limit = 20,
      role,
      is_active,
      search
    } = filters;

    const offset = (page - 1) * limit;
    const conditions = ['deleted_at IS NULL'];
    const params = [];

    if (role) {
      conditions.push('role = ?');
      params.push(role);
    }

    if (is_active !== undefined) {
      conditions.push('is_active = ?');
      params.push(is_active ? 1 : 0);
    }

    if (search) {
      conditions.push('(email LIKE ? OR first_name LIKE ? OR last_name LIKE ?)');
      const searchPattern = `%${search}%`;
      params.push(searchPattern, searchPattern, searchPattern);
    }

    const whereClause = conditions.join(' AND ');

    // Get total count
    const countResult = queryOne(
      `SELECT COUNT(*) as total FROM users WHERE ${whereClause}`,
      params
    );

    // Get paginated results
    const users = queryAll(
      `SELECT * FROM users
       WHERE ${whereClause}
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    return {
      users: users.map(sanitizeUser),
      pagination: {
        page,
        limit,
        total: countResult.total,
        pages: Math.ceil(countResult.total / limit)
      }
    };
  }

  /**
   * Change user password
   * @param {number} id - User ID
   * @param {string} oldPassword - Current password
   * @param {string} newPassword - New password
   * @returns {Promise<boolean>} True if password changed
   */
  async changePassword(id, oldPassword, newPassword) {
    const user = queryOne(
      'SELECT * FROM users WHERE id = ? AND deleted_at IS NULL',
      [id]
    );

    if (!user) {
      throw new UserNotFoundError();
    }

    const isValid = await PasswordUtils.comparePassword(oldPassword, user.password_hash);
    if (!isValid) {
      throw new InvalidPasswordError('Current password is incorrect');
    }

    const passwordCheck = PasswordUtils.validatePasswordStrength(newPassword);
    if (!passwordCheck.valid) {
      throw new ValidationError('Password validation failed', { password: passwordCheck.errors });
    }

    const newPasswordHash = await PasswordUtils.hashPassword(newPassword);

    queryRun(
      'UPDATE users SET password_hash = ?, updated_at = datetime("now") WHERE id = ?',
      [newPasswordHash, id]
    );

    return true;
  }

  /**
   * Verify user credentials
   * @param {string} email - User email
   * @param {string} password - Plain text password
   * @returns {Promise<Object>} User object if credentials valid
   */
  async verifyPassword(email, password) {
    const user = await this.findByEmailForAuth(email);
    if (!user) {
      throw new InvalidPasswordError('Invalid email or password');
    }

    if (!user.is_active) {
      throw new InvalidPasswordError('Account is inactive');
    }

    const isValid = await PasswordUtils.comparePassword(password, user.password_hash);
    if (!isValid) {
      throw new InvalidPasswordError('Invalid email or password');
    }

    return sanitizeUser(user);
  }

  /**
   * Create password reset request
   * @param {string} email - User email
   * @returns {Promise<string>} Reset token
   */
  async createPasswordReset(email) {
    const user = await this.findByEmailForAuth(email);
    if (!user) {
      // Don't reveal if email exists
      return null;
    }

    const token = PasswordUtils.generateResetToken();
    const expiresAt = new Date(Date.now() + RESET_TOKEN_EXPIRY_HOURS * 60 * 60 * 1000).toISOString();

    queryRun(
      `INSERT INTO password_resets (user_id, token, expires_at)
       VALUES (?, ?, ?)`,
      [user.id, token, expiresAt]
    );

    return { token, user: sanitizeUser(user) };
  }

  /**
   * Reset password using token
   * @param {string} token - Reset token
   * @param {string} newPassword - New password
   * @returns {Promise<boolean>} True if password reset
   */
  async resetPassword(token, newPassword) {
    const reset = queryOne(
      `SELECT * FROM password_resets
       WHERE token = ? AND used = 0 AND expires_at > datetime("now")`,
      [token]
    );

    if (!reset) {
      throw new InvalidPasswordError('Invalid or expired reset token');
    }

    const passwordCheck = PasswordUtils.validatePasswordStrength(newPassword);
    if (!passwordCheck.valid) {
      throw new ValidationError('Password validation failed', { password: passwordCheck.errors });
    }

    const newPasswordHash = await PasswordUtils.hashPassword(newPassword);

    return transaction(() => {
      // Update password
      queryRun(
        'UPDATE users SET password_hash = ?, updated_at = datetime("now") WHERE id = ?',
        [newPasswordHash, reset.user_id]
      );

      // Mark reset token as used
      queryRun(
        'UPDATE password_resets SET used = 1, used_at = datetime("now") WHERE id = ?',
        [reset.id]
      );

      return true;
    })();
  }
}

module.exports = {
  UserService,
  UserNotFoundError,
  DuplicateUserError,
  InvalidPasswordError,
  ValidationError,
  PasswordUtils,
  validateEmail,
  sanitizeUser
};
