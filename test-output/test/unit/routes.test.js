/**
 * API Routes Unit Tests
 * Tests for Express API routes
 */

const request = require('supertest');
const express = require('express');
const router = require('../../api/routes');

// Mock the dependencies
jest.mock('../../user-service');
jest.mock('../../middleware/auth');

const { UserService: UserServiceClass } = require('../../user-service');
const { TokenUtils, SessionManager, authenticate, requireAdmin } = require('../../middleware/auth');

// Create Express app
const app = express();
app.use(express.json());
app.use(router);

describe('POST /users/register', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should register new user successfully', async () => {
    const mockUser = {
      id: 1,
      email: 'test@example.com',
      first_name: 'Test',
      last_name: 'User',
      role: 'user'
    };

    const mockTokens = {
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      expiresIn: 900
    };

    UserServiceClass.prototype.create = jest.fn().mockResolvedValue(mockUser);
    TokenUtils.generateTokenPair = jest.fn().mockReturnValue(mockTokens);
    SessionManager.createSession = jest.fn();

    const response = await request(app)
      .post('/users/register')
      .send({
        email: 'test@example.com',
        password: 'SecurePass123',
        first_name: 'Test',
        last_name: 'User'
      });

    expect(response.status).toBe(201);
    expect(response.body.user).toBeDefined();
    expect(response.body.tokens).toBeDefined();
    expect(UserServiceClass.prototype.create).toHaveBeenCalled();
  });

  it('should reject invalid email', async () => {
    const response = await request(app)
      .post('/users/register')
      .send({
        email: 'invalid-email',
        password: 'SecurePass123'
      });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('ValidationError');
  });

  it('should reject weak password', async () => {
    const response = await request(app)
      .post('/users/register')
      .send({
        email: 'test@example.com',
        password: 'weak'
      });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('ValidationError');
  });
});

describe('POST /users/login', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should login with correct credentials', async () => {
    const mockUser = {
      id: 1,
      email: 'test@example.com',
      role: 'user'
    };

    const mockTokens = {
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      expiresIn: 900
    };

    const UserServiceMock = require('../../user-service');
    UserServiceMock.UserService.prototype.verifyPassword = jest.fn().mockResolvedValue(mockUser);
    TokenUtils.generateTokenPair = jest.fn().mockReturnValue(mockTokens);
    SessionManager.createSession = jest.fn();

    const response = await request(app)
      .post('/users/login')
      .send({
        email: 'test@example.com',
        password: 'CorrectPass123'
      });

    expect(response.status).toBe(200);
    expect(response.body.user).toBeDefined();
    expect(response.body.tokens).toBeDefined();
  });

  it('should fail with wrong password', async () => {
    const UserServiceMock = require('../../user-service');
    UserServiceMock.UserService.prototype.verifyPassword = jest.fn().mockRejectedValue(
      new Error('Invalid credentials')
    );

    const response = await request(app)
      .post('/users/login')
      .send({
        email: 'test@example.com',
        password: 'WrongPass'
      });

    expect(response.status).toBe(401);
    expect(response.body.error).toBe('InvalidCredentials');
  });

  it('should reject missing email', async () => {
    const response = await request(app)
      .post('/users/login')
      .send({
        password: 'SecurePass123'
      });

    expect(response.status).toBe(400);
  });
});

describe('GET /users/me', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should return current user profile', async () => {
    const mockUser = {
      id: 1,
      email: 'test@example.com',
      role: 'user'
    };

    // Mock authenticate middleware
    authenticate.mockImplementation((req, res, next) => {
      req.user = { id: 1, email: 'test@example.com', role: 'user' };
      req.session = { id: 1, token: 'test-token' };
      next();
    });

    const UserServiceMock = require('../../user-service');
    UserServiceMock.UserService.prototype.findById = jest.fn().mockResolvedValue(mockUser);
    SessionManager.getUserSessions = jest.fn().mockReturnValue([]);

    const response = await request(app)
      .get('/users/me');

    expect(response.status).toBe(200);
    expect(response.body.user).toBeDefined();
  });

  it('should require authentication', async () => {
    authenticate.mockImplementation((req, res, next) => {
      res.status(401).json({ error: 'Unauthorized' });
    });

    const response = await request(app)
      .get('/users/me');

    expect(response.status).toBe(401);
  });
});

describe('PUT /users/me', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should update user profile', async () => {
    authenticate.mockImplementation((req, res, next) => {
      req.user = { id: 1, email: 'test@example.com', role: 'user' };
      req.session = { id: 1, token: 'test-token' };
      next();
    });

    const updatedUser = {
      id: 1,
      email: 'test@example.com',
      first_name: 'Updated',
      role: 'user'
    };

    const UserServiceMock = require('../../user-service');
    UserServiceMock.UserService.prototype.update = jest.fn().mockResolvedValue(updatedUser);

    const response = await request(app)
      .put('/users/me')
      .send({
        first_name: 'Updated'
      });

    expect(response.status).toBe(200);
    expect(response.body.user.first_name).toBe('Updated');
  });
});

describe('POST /users/logout', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should logout user', async () => {
    authenticate.mockImplementation((req, res, next) => {
      req.user = { id: 1, email: 'test@example.com', role: 'user' };
      req.session = { id: 1, token: 'test-token' };
      next();
    });

    SessionManager.invalidateSession = jest.fn();

    const response = await request(app)
      .post('/users/logout');

    expect(response.status).toBe(200);
    expect(SessionManager.invalidateSession).toHaveBeenCalledWith('test-token');
  });
});

describe('POST /users/password/change', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should change password', async () => {
    authenticate.mockImplementation((req, res, next) => {
      req.user = { id: 1, email: 'test@example.com', role: 'user' };
      next();
    });

    const UserServiceMock = require('../../user-service');
    UserServiceMock.UserService.prototype.changePassword = jest.fn().mockResolvedValue(true);
    SessionManager.invalidateAllUserSessions = jest.fn();

    const response = await request(app)
      .post('/users/password/change')
      .send({
        oldPassword: 'OldPass123',
        newPassword: 'NewPass456'
      });

    expect(response.status).toBe(200);
  });

  it('should reject weak new password', async () => {
    authenticate.mockImplementation((req, res, next) => {
      req.user = { id: 1, email: 'test@example.com', role: 'user' };
      next();
    });

    const response = await request(app)
      .post('/users/password/change')
      .send({
        oldPassword: 'OldPass123',
        newPassword: 'weak'
      });

    expect(response.status).toBe(400);
  });
});

describe('POST /users/password/reset', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should request password reset', async () => {
    const UserServiceMock = require('../../user-service');
    UserServiceMock.UserService.prototype.createPasswordReset = jest.fn().mockResolvedValue({
      token: 'reset-token',
      user: { id: 1, email: 'test@example.com' }
    });

    const response = await request(app)
      .post('/users/password/reset')
      .send({
        email: 'test@example.com'
      });

    expect(response.status).toBe(200);
    // Don't reveal if email exists
    expect(response.body.message).toContain('sent');
  });
});

describe('POST /users/refresh', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should refresh access token', async () => {
    const newTokens = {
      accessToken: 'new-access-token',
      expiresIn: 900
    };

    TokenUtils.refreshToken = jest.fn().mockReturnValue(newTokens);

    const response = await request(app)
      .post('/users/refresh')
      .send({
        refreshToken: 'valid-refresh-token'
      });

    expect(response.status).toBe(200);
    expect(response.body.tokens.accessToken).toBe('new-access-token');
  });

  it('should reject invalid refresh token', async () => {
    TokenUtils.refreshToken = jest.fn().mockImplementation(() => {
      throw new Error('Invalid token');
    });

    const response = await request(app)
      .post('/users/refresh')
      .send({
        refreshToken: 'invalid-token'
      });

    expect(response.status).toBe(401);
  });
});

describe('Admin routes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /admin/users', () => {
    it('should list all users for admin', async () => {
      authenticate.mockImplementation((req, res, next) => {
        req.user = { id: 1, email: 'admin@example.com', role: 'admin' };
        next();
      });

      requireAdmin.mockImplementation((req, res, next) => next());

      const UserServiceMock = require('../../user-service');
      UserServiceMock.UserService.prototype.list = jest.fn().mockResolvedValue({
        users: [
          { id: 1, email: 'user1@example.com' },
          { id: 2, email: 'user2@example.com' }
        ],
        pagination: { total: 2, page: 1, pages: 1 }
      });

      const response = await request(app)
        .get('/admin/users');

      expect(response.status).toBe(200);
      expect(response.body.users).toHaveLength(2);
    });

    it('should require admin role', async () => {
      authenticate.mockImplementation((req, res, next) => {
        req.user = { id: 1, email: 'user@example.com', role: 'user' };
        next();
      });

      requireAdmin.mockImplementation((req, res, next) => {
        res.status(403).json({ error: 'Forbidden' });
      });

      const response = await request(app)
        .get('/admin/users');

      expect(response.status).toBe(403);
    });
  });

  describe('DELETE /admin/users/:id', () => {
    it('should delete user for admin', async () => {
      authenticate.mockImplementation((req, res, next) => {
        req.user = { id: 1, email: 'admin@example.com', role: 'admin' };
        next();
      });

      requireAdmin.mockImplementation((req, res, next) => next());

      const UserServiceMock = require('../../user-service');
      UserServiceMock.UserService.prototype.delete = jest.fn().mockResolvedValue(true);
      SessionManager.invalidateAllUserSessions = jest.fn();

      const response = await request(app)
        .delete('/admin/users/2');

      expect(response.status).toBe(200);
    });

    it('should prevent deleting yourself', async () => {
      authenticate.mockImplementation((req, res, next) => {
        req.user = { id: 1, email: 'admin@example.com', role: 'admin' };
        next();
      });

      requireAdmin.mockImplementation((req, res, next) => next());

      const response = await request(app)
        .delete('/admin/users/1');

      expect(response.status).toBe(400);
      expect(response.body.message).toContain('Cannot delete your own');
    });
  });

  describe('PUT /admin/users/:id/role', () => {
    it('should change user role for admin', async () => {
      authenticate.mockImplementation((req, res, next) => {
        req.user = { id: 1, email: 'admin@example.com', role: 'admin' };
        next();
      });

      requireAdmin.mockImplementation((req, res, next) => next());

      const updatedUser = { id: 2, email: 'user@example.com', role: 'admin' };

      const UserServiceMock = require('../../user-service');
      UserServiceMock.UserService.prototype.update = jest.fn().mockResolvedValue(updatedUser);

      const response = await request(app)
        .put('/admin/users/2/role')
        .send({ role: 'admin' });

      expect(response.status).toBe(200);
      expect(response.body.user.role).toBe('admin');
    });
  });
});

describe('GET /health', () => {
  it('should return health status', async () => {
    const response = await request(app)
      .get('/health');

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('healthy');
    expect(response.body.version).toBeDefined();
  });
});

describe('404 handler', () => {
  it('should return 404 for unknown routes', async () => {
    const response = await request(app)
      .get('/unknown-route');

    expect(response.status).toBe(404);
    expect(response.body.error).toBe('NotFound');
  });
});
