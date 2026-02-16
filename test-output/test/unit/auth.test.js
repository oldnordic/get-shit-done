/**
 * Authentication Middleware Unit Tests
 * Tests for JWT token operations and authentication middleware
 */

const jwt = require('jsonwebtoken');
const { TokenUtils, SessionManager, authenticate, optionalAuth, requireRole, requireAdmin, UnauthorizedError, ForbiddenError, TokenExpiredError } = require('../../middleware/auth');

// Mock database
const mockDb = {
  prepare: jest.fn(() => mockStatement)
};

const mockStatement = {
  get: jest.fn(),
  all: jest.fn(),
  run: jest.fn()
};

// Mock user
const mockUser = {
  id: 1,
  email: 'test@example.com',
  role: 'user'
};

const mockAdminUser = {
  id: 2,
  email: 'admin@example.com',
  role: 'admin'
};

describe('TokenUtils', () => {
  describe('generateToken()', () => {
    it('should generate valid JWT access token', () => {
      const token = TokenUtils.generateToken(mockUser);

      expect(token).toBeDefined();
      expect(typeof token).toBe('string');

      const decoded = jwt.decode(token);
      expect(decoded.sub).toBe(1);
      expect(decoded.email).toBe('test@example.com');
      expect(decoded.type).toBe('access');
    });

    it('should include expiration', () => {
      const token = TokenUtils.generateToken(mockUser);
      const decoded = jwt.decode(token);

      expect(decoded.exp).toBeDefined();
      expect(decoded.exp).toBeGreaterThan(Math.floor(Date.now() / 1000));
    });
  });

  describe('generateRefreshToken()', () => {
    it('should generate valid JWT refresh token', () => {
      const token = TokenUtils.generateRefreshToken(mockUser);

      expect(token).toBeDefined();

      const decoded = jwt.decode(token);
      expect(decoded.type).toBe('refresh');
      expect(decoded.token_id).toBeDefined();
    });
  });

  describe('generateTokenPair()', () => {
    it('should generate both access and refresh tokens', () => {
      const tokens = TokenUtils.generateTokenPair(mockUser);

      expect(tokens).toHaveProperty('accessToken');
      expect(tokens).toHaveProperty('refreshToken');
      expect(tokens).toHaveProperty('expiresIn', 900);
    });
  });

  describe('verifyToken()', () => {
    it('should verify valid token', () => {
      const token = TokenUtils.generateToken(mockUser);

      const decoded = TokenUtils.verifyToken(token);

      expect(decoded.sub).toBe(1);
      expect(decoded.email).toBe('test@example.com');
      expect(decoded.type).toBe('access');
    });

    it('should throw UnauthorizedError for invalid token', () => {
      expect(() => TokenUtils.verifyToken('invalid.token.here'))
        .toThrow(UnauthorizedError);
    });

    it('should throw TokenExpiredError for expired token', () => {
      // Create an expired token
      const expiredToken = jwt.sign(
        { sub: 1, type: 'access' },
        process.env.JWT_SECRET || 'test-secret',
        { expiresIn: '0s' }
      );

      // Wait a moment for token to expire
      setTimeout(() => {
        expect(() => TokenUtils.verifyToken(expiredToken))
          .toThrow(TokenExpiredError);
      }, 100);
    });
  });

  describe('refreshToken()', () => {
    it('should generate new access token from refresh token', () => {
      // Mock database query
      mockStatement.get.mockReturnValueOnce(mockUser);

      const refreshToken = TokenUtils.generateRefreshToken(mockUser);
      const tokens = TokenUtils.refreshToken(refreshToken);

      expect(tokens).toHaveProperty('accessToken');
      expect(tokens).toHaveProperty('expiresIn', 900);
    });

    it('should throw error for non-refresh token type', () => {
      const accessToken = TokenUtils.generateToken(mockUser);

      expect(() => TokenUtils.refreshToken(accessToken))
        .toThrow(UnauthorizedError);
    });
  });

  describe('extractToken()', () => {
    it('should extract token from Bearer header', () => {
      const token = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test';
      const header = `Bearer ${token}`;

      const extracted = TokenUtils.extractToken(header);

      expect(extracted).toBe(token);
    });

    it('should return null for missing header', () => {
      expect(TokenUtils.extractToken(null)).toBeNull();
      expect(TokenUtils.extractToken('')).toBeNull();
    });

    it('should return null for invalid format', () => {
      expect(TokenUtils.extractToken('InvalidFormat token')).toBeNull();
    });
  });
});

describe('SessionManager', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createSession()', () => {
    it('should create session in database', () => {
      const accessToken = TokenUtils.generateToken(mockUser);
      const refreshToken = TokenUtils.generateRefreshToken(mockUser);

      mockStatement.run.mockReturnValueOnce({ lastInsertRowid: 123 });

      const sessionId = SessionManager.createSession(
        mockUser.id,
        accessToken,
        refreshToken,
        { userAgent: 'TestAgent', ipAddress: '127.0.0.1' }
      );

      expect(sessionId).toBe(123);
      expect(mockStatement.run).toHaveBeenCalled();
    });
  });

  describe('invalidateSession()', () => {
    it('should invalidate session by token', () => {
      mockStatement.run.mockReturnValueOnce({ changes: 1 });

      const result = SessionManager.invalidateSession('test-token');

      expect(result).toBe(true);
    });

    it('should return false for non-existent session', () => {
      mockStatement.run.mockReturnValueOnce({ changes: 0 });

      const result = SessionManager.invalidateSession('non-existent');

      expect(result).toBe(false);
    });
  });

  describe('invalidateAllUserSessions()', () => {
    it('should invalidate all user sessions', () => {
      mockStatement.run.mockReturnValueOnce({ changes: 5 });

      const count = SessionManager.invalidateAllUserSessions(1);

      expect(count).toBe(5);
    });
  });

  describe('validateSession()', () => {
    it('should return valid session', () => {
      const mockSession = {
        id: 1,
        user_id: 1,
        email: 'test@example.com',
        role: 'user',
        expires_at: '2099-12-31T23:59:59.000Z'
      };

      mockStatement.get.mockReturnValueOnce(mockSession);

      const session = SessionManager.validateSession('valid-token');

      expect(session).toBeDefined();
      expect(session.email).toBe('test@example.com');
    });

    it('should return null for invalid session', () => {
      mockStatement.get.mockReturnValueOnce(null);

      const session = SessionManager.validateSession('invalid-token');

      expect(session).toBeNull();
    });
  });

  describe('getUserSessions()', () => {
    it('should return user sessions', () => {
      const mockSessions = [
        { id: 1, user_agent: 'Chrome', created_at: '2024-01-01' },
        { id: 2, user_agent: 'Firefox', created_at: '2024-01-02' }
      ];

      mockStatement.all.mockReturnValueOnce(mockSessions);

      const sessions = SessionManager.getUserSessions(1);

      expect(sessions).toHaveLength(2);
    });
  });
});

describe('Middleware', () => {
  let mockReq, mockRes, mockNext;

  beforeEach(() => {
    jest.clearAllMocks();
    mockReq = {
      headers: {},
      user: null,
      session: null
    };
    mockRes = {
      status: jest.fn(() => mockRes),
      json: jest.fn()
    };
    mockNext = jest.fn();
  });

  describe('authenticate', () => {
    it('should pass with valid token', () => {
      const token = TokenUtils.generateToken(mockUser);
      mockReq.headers.authorization = `Bearer ${token}`;

      // Mock session validation
      mockStatement.get.mockReturnValueOnce({
        id: 1,
        email: 'test@example.com',
        role: 'user'
      });

      authenticate(mockReq, mockRes, mockNext);

      expect(mockReq.user).toBeDefined();
      expect(mockReq.user.id).toBe(1);
      expect(mockNext).toHaveBeenCalled();
    });

    it('should fail without token', () => {
      authenticate(mockReq, mockRes, mockNext);

      expect(mockRes.status).toHaveBeenCalledWith(401);
      expect(mockNext).not.toHaveBeenCalled();
    });

    it('should fail with invalid token', () => {
      mockReq.headers.authorization = 'Bearer invalid-token';

      authenticate(mockReq, mockRes, mockNext);

      expect(mockRes.status).toHaveBeenCalledWith(401);
      expect(mockNext).not.toHaveBeenCalled();
    });
  });

  describe('optionalAuth', () => {
    it('should attach user with valid token', () => {
      const token = TokenUtils.generateToken(mockUser);
      mockReq.headers.authorization = `Bearer ${token}`;

      mockStatement.get.mockReturnValueOnce({
        id: 1,
        email: 'test@example.com',
        role: 'user'
      });

      optionalAuth(mockReq, mockRes, mockNext);

      expect(mockReq.user).toBeDefined();
      expect(mockNext).toHaveBeenCalled();
    });

    it('should pass without token', () => {
      optionalAuth(mockReq, mockRes, mockNext);

      expect(mockReq.user).toBeNull();
      expect(mockNext).toHaveBeenCalled();
    });
  });

  describe('requireRole', () => {
    const requireUserRole = requireRole('user');

    it('should pass with matching role', () => {
      mockReq.user = mockUser;

      requireUserRole(mockReq, mockRes, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });

    it('should fail with wrong role', () => {
      mockReq.user = { ...mockUser, role: 'user' };

      const requireAdminRole = requireRole('admin');
      requireAdminRole(mockReq, mockRes, mockNext);

      expect(mockRes.status).toHaveBeenCalledWith(403);
      expect(mockNext).not.toHaveBeenCalled();
    });

    it('should fail without user', () => {
      requireUserRole(mockReq, mockRes, mockNext);

      expect(mockRes.status).toHaveBeenCalledWith(401);
      expect(mockNext).not.toHaveBeenCalled();
    });

    it('should pass with any of multiple roles', () => {
      const requireAdminOrModerator = requireRole(['admin', 'moderator']);

      mockReq.user = { ...mockUser, role: 'moderator' };
      requireAdminOrModerator(mockReq, mockRes, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });
  });

  describe('requireAdmin', () => {
    it('should pass with admin role', () => {
      mockReq.user = mockAdminUser;

      requireAdmin(mockReq, mockRes, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });

    it('should fail with non-admin role', () => {
      mockReq.user = mockUser;

      requireAdmin(mockReq, mockRes, mockNext);

      expect(mockRes.status).toHaveBeenCalledWith(403);
      expect(mockNext).not.toHaveBeenCalled();
    });
  });
});
