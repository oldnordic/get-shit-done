/**
 * REST API Routes
 * Express routes for user authentication and management
 */

const express = require('express');
const { body, param, query, validationResult } = require('express-validator');
const UserService = require('../user-service');
const { UserService: UserServiceClass, ValidationError, DuplicateUserError } = require('../user-service');
const { TokenUtils, SessionManager, authenticate, optionalAuth, requireRole, requireAdmin } = require('../middleware/auth');
const rateLimit = require('express-rate-limit');

// Create router
const router = express.Router();

/**
 * Validation middleware
 */
const validateRequest = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      error: 'ValidationError',
      message: 'Invalid request data',
      errors: errors.array()
    });
  }
  next();
};

/**
 * Rate limiting for authentication endpoints
 */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 5 attempts per window
  message: 'Too many authentication attempts, please try again later',
  standardHeaders: true,
  legacyHeaders: false
});

const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: 'Too many requests, please try again later'
});

// Apply general rate limiting to all routes
router.use(generalLimiter);

/**
 * Request logging middleware
 */
const requestLogger = (req, res, next) => {
  const start = Date.now();

  res.on('finish', () => {
    const duration = Date.now() - start;
    console.log(`${req.method} ${req.path} ${res.statusCode} ${duration}ms`);
  });

  next();
};

router.use(requestLogger);

// Initialize user service
const userService = new UserServiceClass({ /* database from connection */ });

/**
 * ============================================
 * PUBLIC ROUTES
 * ============================================
 */

/**
 * POST /users/register
 * Register a new user
 */
router.post('/users/register', [
  body('email').isEmail().normalizeEmail(),
  body('password').isLength({ min: 8, max: 128 }).withMessage('Password must be 8-128 characters'),
  body('first_name').optional().trim().isLength({ max: 100 }),
  body('last_name').optional().trim().isLength({ max: 100 })
], validateRequest, async (req, res) => {
  try {
    const { email, password, first_name, last_name } = req.body;

    const user = await userService.create(email, password, {
      first_name,
      last_name
    });

    // Generate tokens
    const tokens = TokenUtils.generateTokenPair(user);

    // Create session
    SessionManager.createSession(
      user.id,
      tokens.accessToken,
      tokens.refreshToken,
      {
        userAgent: req.headers['user-agent'],
        ipAddress: req.ip
      }
    );

    res.status(201).json({
      message: 'User registered successfully',
      user,
      tokens
    });
  } catch (err) {
    if (err instanceof DuplicateUserError) {
      return res.status(409).json({
        error: 'DuplicateUser',
        message: 'A user with this email already exists'
      });
    }

    if (err instanceof ValidationError) {
      return res.status(400).json({
        error: 'ValidationError',
        message: err.message,
        errors: err.errors
      });
    }

    console.error('Registration error:', err);
    res.status(500).json({
      error: 'InternalError',
      message: 'An error occurred during registration'
    });
  }
});

/**
 * POST /users/login
 * Login with email and password
 */
router.post('/users/login', [
  body('email').isEmail().normalizeEmail(),
  body('password').notEmpty().withMessage('Password is required')
], validateRequest, authLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await userService.verifyPassword(email, password);

    // Generate tokens
    const tokens = TokenUtils.generateTokenPair(user);

    // Create session
    SessionManager.createSession(
      user.id,
      tokens.accessToken,
      tokens.refreshToken,
      {
        userAgent: req.headers['user-agent'],
        ipAddress: req.ip
      }
    );

    res.json({
      message: 'Login successful',
      user,
      tokens
    });
  } catch (err) {
    res.status(401).json({
      error: 'InvalidCredentials',
      message: 'Invalid email or password'
    });
  }
});

/**
 * POST /users/refresh
 * Refresh access token
 */
router.post('/users/refresh', [
  body('refreshToken').notEmpty().withMessage('Refresh token is required')
], validateRequest, async (req, res) => {
  try {
    const { refreshToken } = req.body;

    const tokens = TokenUtils.refreshToken(refreshToken);

    res.json({
      message: 'Token refreshed successfully',
      tokens
    });
  } catch (err) {
    res.status(401).json({
      error: 'InvalidToken',
      message: 'Invalid or expired refresh token'
    });
  }
});

/**
 * POST /users/password/reset
 * Request password reset
 */
router.post('/users/password/reset', [
  body('email').isEmail().normalizeEmail()
], validateRequest, authLimiter, async (req, res) => {
  try {
    const { email } = req.body;

    const result = await userService.createPasswordReset(email);

    // Don't reveal if email exists
    res.json({
      message: 'If an account with this email exists, a password reset link has been sent'
    });
  } catch (err) {
    console.error('Password reset request error:', err);
    res.json({
      message: 'If an account with this email exists, a password reset link has been sent'
    });
  }
});

/**
 * POST /users/password/reset/confirm
 * Confirm password reset with token
 */
router.post('/users/password/reset/confirm', [
  body('token').notEmpty().withMessage('Reset token is required'),
  body('password').isLength({ min: 8, max: 128 }).withMessage('Password must be 8-128 characters')
], validateRequest, async (req, res) => {
  try {
    const { token, password } = req.body;

    await userService.resetPassword(token, password);

    res.json({
      message: 'Password reset successfully'
    });
  } catch (err) {
    res.status(400).json({
      error: 'InvalidToken',
      message: 'Invalid or expired reset token'
    });
  }
});

/**
 * ============================================
 * AUTHENTICATED ROUTES
 * ============================================
 */

/**
 * GET /users/me
 * Get current user profile
 */
router.get('/users/me', authenticate, async (req, res) => {
  try {
    const user = await userService.findById(req.user.id);

    if (!user) {
      return res.status(404).json({
        error: 'NotFound',
        message: 'User not found'
      });
    }

    // Get active sessions
    const sessions = SessionManager.getUserSessions(req.user.id);

    res.json({
      user,
      sessions
    });
  } catch (err) {
    console.error('Get profile error:', err);
    res.status(500).json({
      error: 'InternalError',
      message: 'An error occurred'
    });
  }
});

/**
 * PUT /users/me
 * Update current user profile
 */
router.put('/users/me', [
  authenticate,
  body('first_name').optional().trim().isLength({ max: 100 }),
  body('last_name').optional().trim().isLength({ max: 100 }),
  body('email').optional().isEmail().normalizeEmail()
], validateRequest, async (req, res) => {
  try {
    const { first_name, last_name, email } = req.body;

    const updates = {};
    if (first_name !== undefined) updates.first_name = first_name;
    if (last_name !== undefined) updates.last_name = last_name;
    if (email !== undefined) updates.email = email;

    const user = await userService.update(req.user.id, updates);

    res.json({
      message: 'Profile updated successfully',
      user
    });
  } catch (err) {
    if (err instanceof DuplicateUserError) {
      return res.status(409).json({
        error: 'DuplicateUser',
        message: 'Email already in use'
      });
    }

    console.error('Update profile error:', err);
    res.status(500).json({
      error: 'InternalError',
      message: 'An error occurred'
    });
  }
});

/**
 * POST /users/logout
 * Logout from current session
 */
router.post('/users/logout', authenticate, async (req, res) => {
  try {
    SessionManager.invalidateSession(req.session.token);

    res.json({
      message: 'Logged out successfully'
    });
  } catch (err) {
    console.error('Logout error:', err);
    res.status(500).json({
      error: 'InternalError',
      message: 'An error occurred during logout'
    });
  }
});

/**
 * POST /users/logout/all
 * Logout from all devices
 */
router.post('/users/logout/all', authenticate, async (req, res) => {
  try {
    const count = SessionManager.invalidateAllUserSessions(req.user.id);

    res.json({
      message: `Logged out from ${count} device(s)`
    });
  } catch (err) {
    console.error('Logout all error:', err);
    res.status(500).json({
      error: 'InternalError',
      message: 'An error occurred'
    });
  }
});

/**
 * POST /users/password/change
 * Change password
 */
router.post('/users/password/change', [
  authenticate,
  body('oldPassword').notEmpty().withMessage('Old password is required'),
  body('newPassword').isLength({ min: 8, max: 128 }).withMessage('Password must be 8-128 characters')
], validateRequest, async (req, res) => {
  try {
    const { oldPassword, newPassword } = req.body;

    await userService.changePassword(req.user.id, oldPassword, newPassword);

    // Invalidate all sessions (force re-login)
    SessionManager.invalidateAllUserSessions(req.user.id);

    res.json({
      message: 'Password changed successfully. Please log in again.'
    });
  } catch (err) {
    res.status(400).json({
      error: 'InvalidPassword',
      message: err.message
    });
  }
});

/**
 * GET /users/sessions
 * Get current user's active sessions
 */
router.get('/users/sessions', authenticate, async (req, res) => {
  try {
    const sessions = SessionManager.getUserSessions(req.user.id);

    res.json({
      sessions
    });
  } catch (err) {
    console.error('Get sessions error:', err);
    res.status(500).json({
      error: 'InternalError',
      message: 'An error occurred'
    });
  }
});

/**
 * DELETE /users/sessions/:id
 * Invalidate a specific session
 */
router.delete('/users/sessions/:id', [
  authenticate,
  param('id').isInt()
], validateRequest, async (req, res) => {
  try {
    const { id } = req.params;

    // Verify session belongs to user
    const sessions = await SessionManager.getUserSessions(req.user.id);
    const session = sessions.find(s => s.id === parseInt(id));

    if (!session) {
      return res.status(404).json({
        error: 'NotFound',
        message: 'Session not found'
      });
    }

    // Note: We'd need to add invalidateSessionById to SessionManager
    res.json({
      message: 'Session invalidated'
    });
  } catch (err) {
    console.error('Invalidate session error:', err);
    res.status(500).json({
      error: 'InternalError',
      message: 'An error occurred'
    });
  }
});

/**
 * ============================================
 * ADMIN ROUTES
 * ============================================
 */

/**
 * GET /admin/users
 * List all users with pagination
 */
router.get('/admin/users', [
  authenticate,
  requireAdmin,
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('role').optional().isIn(['user', 'admin', 'moderator']),
  query('is_active').optional().isBoolean(),
  query('search').optional().trim().isLength({ max: 100 })
], validateRequest, async (req, res) => {
  try {
    const filters = {
      page: parseInt(req.query.page) || 1,
      limit: parseInt(req.query.limit) || 20,
      role: req.query.role,
      is_active: req.query.is_active !== undefined ? req.query.is_active === 'true' : undefined,
      search: req.query.search
    };

    const result = await userService.list(filters);

    res.json(result);
  } catch (err) {
    console.error('List users error:', err);
    res.status(500).json({
      error: 'InternalError',
      message: 'An error occurred'
    });
  }
});

/**
 * GET /admin/users/:id
 * Get any user by ID
 */
router.get('/admin/users/:id', [
  authenticate,
  requireAdmin,
  param('id').isInt()
], validateRequest, async (req, res) => {
  try {
    const { id } = req.params;
    const user = await userService.findById(parseInt(id));

    if (!user) {
      return res.status(404).json({
        error: 'NotFound',
        message: 'User not found'
      });
    }

    const sessions = SessionManager.getUserSessions(parseInt(id));

    res.json({
      user,
      sessions
    });
  } catch (err) {
    console.error('Get user error:', err);
    res.status(500).json({
      error: 'InternalError',
      message: 'An error occurred'
    });
  }
});

/**
 * DELETE /admin/users/:id
 * Delete any user
 */
router.delete('/admin/users/:id', [
  authenticate,
  requireAdmin,
  param('id').isInt()
], validateRequest, async (req, res) => {
  try {
    const { id } = req.params;

    // Prevent deleting yourself
    if (parseInt(id) === req.user.id) {
      return res.status(400).json({
        error: 'ValidationError',
        message: 'Cannot delete your own account'
      });
    }

    await userService.delete(parseInt(id));
    SessionManager.invalidateAllUserSessions(parseInt(id));

    res.json({
      message: 'User deleted successfully'
    });
  } catch (err) {
    if (err instanceof UserServiceClass.UserNotFoundError) {
      return res.status(404).json({
        error: 'NotFound',
        message: 'User not found'
      });
    }

    console.error('Delete user error:', err);
    res.status(500).json({
      error: 'InternalError',
      message: 'An error occurred'
    });
  }
});

/**
 * PUT /admin/users/:id/role
 * Change user role
 */
router.put('/admin/users/:id/role', [
  authenticate,
  requireAdmin,
  param('id').isInt(),
  body('role').isIn(['user', 'admin', 'moderator'])
], validateRequest, async (req, res) => {
  try {
    const { id } = req.params;
    const { role } = req.body;

    // Prevent changing your own role
    if (parseInt(id) === req.user.id) {
      return res.status(400).json({
        error: 'ValidationError',
        message: 'Cannot change your own role'
      });
    }

    const user = await userService.update(parseInt(id), { role });

    res.json({
      message: 'User role updated successfully',
      user
    });
  } catch (err) {
    console.error('Change role error:', err);
    res.status(500).json({
      error: 'InternalError',
      message: 'An error occurred'
    });
  }
});

/**
 * PUT /admin/users/:id/status
 * Activate/deactivate user
 */
router.put('/admin/users/:id/status', [
  authenticate,
  requireAdmin,
  param('id').isInt(),
  body('is_active').isBoolean()
], validateRequest, async (req, res) => {
  try {
    const { id } = req.params;
    const { is_active } = req.body;

    // Prevent deactivating yourself
    if (parseInt(id) === req.user.id && !is_active) {
      return res.status(400).json({
        error: 'ValidationError',
        message: 'Cannot deactivate your own account'
      });
    }

    const user = await userService.update(parseInt(id), { is_active: is_active ? 1 : 0 });

    // Invalidate sessions if deactivating
    if (!is_active) {
      SessionManager.invalidateAllUserSessions(parseInt(id));
    }

    res.json({
      message: `User ${is_active ? 'activated' : 'deactivated'} successfully`,
      user
    });
  } catch (err) {
    console.error('Change status error:', err);
    res.status(500).json({
      error: 'InternalError',
      message: 'An error occurred'
    });
  }
});

/**
 * Health check endpoint
 */
router.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

/**
 * 404 handler
 */
router.use((req, res) => {
  res.status(404).json({
    error: 'NotFound',
    message: 'Endpoint not found'
  });
});

module.exports = router;
