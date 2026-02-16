/**
 * User Service Unit Tests
 * Comprehensive tests for user service functionality
 */

const { UserService, UserNotFoundError, DuplicateUserError, InvalidPasswordError, ValidationError, PasswordUtils, validateEmail, sanitizeUser } = require('../../user-service');

// Mock database connection
const mockDb = {
  prepare: jest.fn(() => mockStatement),
  pragma: jest.fn(),
  transaction: jest.fn((fn) => fn()),
  close: jest.fn()
};

const mockStatement = {
  get: jest.fn(),
  all: jest.fn(),
  run: jest.fn()
};

// Helper to create mock user
const createMockUser = (overrides = {}) => ({
  id: 1,
  email: 'test@example.com',
  password_hash: '$2b$12$hash',
  first_name: 'Test',
  last_name: 'User',
  role: 'user',
  is_active: 1,
  email_verified: 0,
  created_at: '2024-01-01T00:00:00.000Z',
  updated_at: '2024-01-01T00:00:00.000Z',
  deleted_at: null,
  ...overrides
});

describe('UserService', () => {
  let userService;

  beforeEach(() => {
    jest.clearAllMocks();
    userService = new UserService(mockDb);
  });

  describe('create()', () => {
    it('should create a new user with valid data', async () => {
      const mockUser = createMockUser();
      mockStatement.get.mockReturnValueOnce(null); // No existing user
      mockStatement.run.mockReturnValueOnce({ lastInsertRowid: 1 });
      mockStatement.get.mockReturnValueOnce(mockUser);

      const result = await userService.create('test@example.com', 'SecurePass123', {
        first_name: 'Test',
        last_name: 'User'
      });

      expect(result).toHaveProperty('id', 1);
      expect(result).toHaveProperty('email', 'test@example.com');
      expect(result).not.toHaveProperty('password_hash');
    });

    it('should throw DuplicateUserError for existing email', async () => {
      mockStatement.get.mockReturnValueOnce({ id: 1 }); // Existing user

      await expect(
        userService.create('test@example.com', 'SecurePass123')
      ).rejects.toThrow(DuplicateUserError);
    });

    it('should throw ValidationError for invalid email', async () => {
      await expect(
        userService.create('invalid-email', 'SecurePass123')
      ).rejects.toThrow(ValidationError);
    });

    it('should throw ValidationError for weak password', async () => {
      mockStatement.get.mockReturnValueOnce(null);

      await expect(
        userService.create('test@example.com', 'weak')
      ).rejects.toThrow(ValidationError);
    });

    it('should hash password correctly', async () => {
      const bcrypt = require('bcrypt');
      jest.spyOn(bcrypt, 'hash').mockResolvedValueOnce('$2b$12$hashedpassword');

      mockStatement.get.mockReturnValueOnce(null);
      mockStatement.run.mockReturnValueOnce({ lastInsertRowid: 1 });
      mockStatement.get.mockReturnValueOnce(createMockUser());

      await userService.create('test@example.com', 'SecurePass123');

      expect(bcrypt.hash).toHaveBeenCalledWith('SecurePass123', 12);
    });
  });

  describe('findById()', () => {
    it('should return user by ID', async () => {
      const mockUser = createMockUser();
      mockStatement.get.mockReturnValueOnce(mockUser);

      const result = await userService.findById(1);

      expect(result).toHaveProperty('id', 1);
      expect(result).not.toHaveProperty('password_hash');
    });

    it('should return null for non-existent user', async () => {
      mockStatement.get.mockReturnValueOnce(null);

      const result = await userService.findById(999);

      expect(result).toBeNull();
    });

    it('should throw ValidationError for invalid ID', async () => {
      await expect(userService.findById('invalid')).rejects.toThrow(ValidationError);
    });
  });

  describe('findByEmail()', () => {
    it('should return user by email', async () => {
      const mockUser = createMockUser();
      mockStatement.get.mockReturnValueOnce(mockUser);

      const result = await userService.findByEmail('test@example.com');

      expect(result).toHaveProperty('email', 'test@example.com');
      expect(result).not.toHaveProperty('password_hash');
    });

    it('should return null for non-existent email', async () => {
      mockStatement.get.mockReturnValueOnce(null);

      const result = await userService.findByEmail('nonexistent@example.com');

      expect(result).toBeNull();
    });
  });

  describe('update()', () => {
    it('should update user fields', async () => {
      const mockUser = createMockUser();
      mockStatement.get.mockReturnValueOnce(mockUser);
      mockStatement.get.mockReturnValueOnce({ ...mockUser, first_name: 'Updated' });

      const result = await userService.update(1, { first_name: 'Updated' });

      expect(result.first_name).toBe('Updated');
    });

    it('should throw UserNotFoundError for non-existent user', async () => {
      mockStatement.get.mockReturnValueOnce(null);

      await expect(userService.update(999, { first_name: 'Test' }))
        .rejects.toThrow(UserNotFoundError);
    });
  });

  describe('delete()', () => {
    it('should soft delete user', async () => {
      const mockUser = createMockUser();
      mockStatement.get.mockReturnValueOnce(mockUser);
      mockStatement.run.mockReturnValueOnce({ changes: 1 });

      const result = await userService.delete(1);

      expect(result).toBe(true);
    });

    it('should throw UserNotFoundError for non-existent user', async () => {
      mockStatement.get.mockReturnValueOnce(null);

      await expect(userService.delete(999))
        .rejects.toThrow(UserNotFoundError);
    });
  });

  describe('list()', () => {
    it('should return paginated users', async () => {
      const mockUsers = [createMockUser(), createMockUser({ id: 2 })];
      mockStatement.get.mockReturnValueOnce({ total: 2 });
      mockStatement.all.mockReturnValueOnce(mockUsers);

      const result = await userService.list({ page: 1, limit: 20 });

      expect(result.users).toHaveLength(2);
      expect(result.pagination).toHaveProperty('total', 2);
      expect(result.pagination).toHaveProperty('pages', 1);
    });

    it('should filter by role', async () => {
      const mockUsers = [createMockUser({ role: 'admin' })];
      mockStatement.get.mockReturnValueOnce({ total: 1 });
      mockStatement.all.mockReturnValueOnce(mockUsers);

      const result = await userService.list({ role: 'admin' });

      expect(result.users[0].role).toBe('admin');
    });
  });

  describe('changePassword()', () => {
    it('should change password with correct old password', async () => {
      const bcrypt = require('bcrypt');
      jest.spyOn(bcrypt, 'compare').mockResolvedValueOnce(true);
      jest.spyOn(bcrypt, 'hash').mockResolvedValueOnce('$2b$12$newhash');

      const mockUser = createMockUser();
      mockStatement.get.mockReturnValueOnce(mockUser);
      mockStatement.run.mockReturnValueOnce({ changes: 1 });

      const result = await userService.changePassword(1, 'OldPass123', 'NewPass456');

      expect(result).toBe(true);
    });

    it('should throw InvalidPasswordError for wrong old password', async () => {
      const bcrypt = require('bcrypt');
      jest.spyOn(bcrypt, 'compare').mockResolvedValueOnce(false);

      const mockUser = createMockUser();
      mockStatement.get.mockReturnValueOnce(mockUser);

      await expect(
        userService.changePassword(1, 'WrongPass', 'NewPass456')
      ).rejects.toThrow(InvalidPasswordError);
    });
  });

  describe('verifyPassword()', () => {
    it('should verify correct password', async () => {
      const bcrypt = require('bcrypt');
      jest.spyOn(bcrypt, 'compare').mockResolvedValueOnce(true);

      const mockUser = createMockUser();
      mockStatement.get.mockReturnValueOnce(mockUser);

      const result = await userService.verifyPassword('test@example.com', 'CorrectPass123');

      expect(result).toHaveProperty('id', 1);
      expect(result).not.toHaveProperty('password_hash');
    });

    it('should throw InvalidPasswordError for wrong password', async () => {
      const bcrypt = require('bcrypt');
      jest.spyOn(bcrypt, 'compare').mockResolvedValueOnce(false);

      const mockUser = createMockUser();
      mockStatement.get.mockReturnValueOnce(mockUser);

      await expect(
        userService.verifyPassword('test@example.com', 'WrongPass')
      ).rejects.toThrow(InvalidPasswordError);
    });
  });
});

describe('PasswordUtils', () => {
  describe('hashPassword()', () => {
    it('should hash password', async () => {
      const bcrypt = require('bcrypt');
      jest.spyOn(bcrypt, 'hash').mockResolvedValueOnce('$2b$12$hash');

      const result = await PasswordUtils.hashPassword('SecurePass123');

      expect(result).toBe('$2b$12$hash');
    });

    it('should throw ValidationError for short password', async () => {
      await expect(PasswordUtils.hashPassword('short'))
        .rejects.toThrow(ValidationError);
    });
  });

  describe('comparePassword()', () => {
    it('should compare passwords', async () => {
      const bcrypt = require('bcrypt');
      jest.spyOn(bcrypt, 'compare').mockResolvedValueOnce(true);

      const result = await PasswordUtils.comparePassword('password', 'hash');

      expect(result).toBe(true);
    });
  });

  describe('generateResetToken()', () => {
    it('should generate random token', () => {
      const token = PasswordUtils.generateResetToken();

      expect(token).toHaveLength(64); // 32 bytes = 64 hex chars
      expect(/^[a-f0-9]+$/.test(token)).toBe(true);
    });
  });

  describe('validatePasswordStrength()', () => {
    it('should validate strong password', () => {
      const result = PasswordUtils.validatePasswordStrength('SecurePass123');

      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should reject weak password', () => {
      const result = PasswordUtils.validatePasswordStrength('weak');

      expect(result.valid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });
  });
});

describe('validateEmail()', () => {
  it('should validate correct email', () => {
    expect(validateEmail('test@example.com')).toBe(true);
    expect(validateEmail('user+tag@example.co.uk')).toBe(true);
  });

  it('should reject invalid email', () => {
    expect(validateEmail('invalid')).toBe(false);
    expect(validateEmail('@example.com')).toBe(false);
    expect(validateEmail('test@')).toBe(false);
  });
});

describe('sanitizeUser()', () => {
  it('should remove password_hash and deleted_at', () => {
    const user = createMockUser();
    const sanitized = sanitizeUser(user);

    expect(sanitized).not.toHaveProperty('password_hash');
    expect(sanitized).not.toHaveProperty('deleted_at');
    expect(sanitized).toHaveProperty('id');
    expect(sanitized).toHaveProperty('email');
  });
});
