import { UserService } from '../../src/modules/user/UserService';
import { UserRepository } from '../../src/modules/user/UserRepository';
import { PasswordHasher } from '../../src/utils/PasswordHasher';
import { CreateUserDto } from '../../src/modules/user/User';

describe('UserService', () => {
  let userService: UserService;
  let userRepository: UserRepository;

  beforeEach(() => {
    userService = new UserService();
    userRepository = new UserRepository();
  });

  describe('register', () => {
    it('should register a new user successfully', async () => {
      const dto: CreateUserDto = {
        email: 'test@example.com',
        password: 'Test123!@#',
        name: 'Test User',
      };

      const result = await userService.register(dto);

      expect(result.success).toBe(true);
      expect(result.user).toBeDefined();
      expect(result.user?.email).toBe(dto.email.toLowerCase());
      expect(result.tokens).toBeDefined();
      expect(result.tokens?.accessToken).toBeDefined();
      expect(result.tokens?.refreshToken).toBeDefined();
    });

    it('should reject duplicate email', async () => {
      const dto: CreateUserDto = {
        email: 'test@example.com',
        password: 'Test123!@#',
        name: 'Test User',
      };

      await userService.register(dto);
      const result = await userService.register(dto);

      expect(result.success).toBe(false);
      expect(result.error).toContain('already registered');
    });

    it('should reject weak password', async () => {
      const dto: CreateUserDto = {
        email: 'test@example.com',
        password: 'weak',
        name: 'Test User',
      };

      const result = await userService.register(dto);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should reject invalid email format', async () => {
      const dto: CreateUserDto = {
        email: 'invalid-email',
        password: 'Test123!@#',
        name: 'Test User',
      };

      const result = await userService.register(dto);

      expect(result.success).toBe(false);
      expect(result.error).toContain('email');
    });
  });

  describe('login', () => {
    let testUser: CreateUserDto;

    beforeEach(async () => {
      testUser = {
        email: 'login@example.com',
        password: 'Test123!@#',
        name: 'Login User',
      };
      await userService.register(testUser);
    });

    it('should login with valid credentials', async () => {
      const result = await userService.login({
        email: testUser.email,
        password: testUser.password,
      });

      expect(result.success).toBe(true);
      expect(result.user).toBeDefined();
      expect(result.tokens).toBeDefined();
    });

    it('should reject invalid email', async () => {
      const result = await userService.login({
        email: 'wrong@example.com',
        password: testUser.password,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid');
    });

    it('should reject invalid password', async () => {
      const result = await userService.login({
        email: testUser.email,
        password: 'WrongPassword123!@#',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid');
    });
  });

  describe('getProfile', () => {
    it('should return user profile', async () => {
      const dto: CreateUserDto = {
        email: 'profile@example.com',
        password: 'Test123!@#',
        name: 'Profile User',
      };

      const registerResult = await userService.register(dto);
      const userId = registerResult.user?.id!;

      const profileResult = await userService.getProfile(userId);

      expect(profileResult.success).toBe(true);
      expect(profileResult.data).toBeDefined();
      expect(profileResult.data?.email).toBe(dto.email.toLowerCase());
      expect(profileResult.data).not.toHaveProperty('passwordHash');
    });

    it('should return error for non-existent user', async () => {
      const result = await userService.getProfile('non-existent-id');

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });
  });

  describe('updateProfile', () => {
    it('should update user name', async () => {
      const dto: CreateUserDto = {
        email: 'update@example.com',
        password: 'Test123!@#',
        name: 'Original Name',
      };

      const registerResult = await userService.register(dto);
      const userId = registerResult.user?.id!;

      const updateResult = await userService.updateProfile(userId, {
        name: 'Updated Name',
      });

      expect(updateResult.success).toBe(true);
      expect(updateResult.data?.name).toBe('Updated Name');
    });

    it('should update user avatar', async () => {
      const dto: CreateUserDto = {
        email: 'avatar@example.com',
        password: 'Test123!@#',
        name: 'Avatar User',
      };

      const registerResult = await userService.register(dto);
      const userId = registerResult.user?.id!;

      const avatarUrl = 'https://example.com/avatar.jpg';
      const updateResult = await userService.updateProfile(userId, {
        avatar: avatarUrl,
      });

      expect(updateResult.success).toBe(true);
      expect(updateResult.data?.avatar).toBe(avatarUrl);
    });
  });

  describe('changePassword', () => {
    let userId: string;

    beforeEach(async () => {
      const dto: CreateUserDto = {
        email: 'password@example.com',
        password: 'Test123!@#',
        name: 'Password User',
      };

      const result = await userService.register(dto);
      userId = result.user?.id!;
    });

    it('should change password with correct current password', async () => {
      const result = await userService.changePassword(userId, {
        currentPassword: 'Test123!@#',
        newPassword: 'NewTest456$%^',
      });

      expect(result.success).toBe(true);
    });

    it('should reject incorrect current password', async () => {
      const result = await userService.changePassword(userId, {
        currentPassword: 'WrongPassword',
        newPassword: 'NewTest456$%^',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('incorrect');
    });

    it('should reject weak new password', async () => {
      const result = await userService.changePassword(userId, {
        currentPassword: 'Test123!@#',
        newPassword: 'weak',
      });

      expect(result.success).toBe(false);
    });
  });

  describe('deleteAccount', () => {
    it('should delete account with correct password', async () => {
      const dto: CreateUserDto = {
        email: 'delete@example.com',
        password: 'Test123!@#',
        name: 'Delete User',
      };

      const registerResult = await userService.register(dto);
      const userId = registerResult.user?.id!;

      const result = await userService.deleteAccount(userId, 'Test123!@#');

      expect(result.success).toBe(true);

      const profileResult = await userService.getProfile(userId);
      expect(profileResult.success).toBe(false);
    });

    it('should reject deletion with incorrect password', async () => {
      const dto: CreateUserDto = {
        email: 'nodelete@example.com',
        password: 'Test123!@#',
        name: 'No Delete User',
      };

      const registerResult = await userService.register(dto);
      const userId = registerResult.user?.id!;

      const result = await userService.deleteAccount(userId, 'WrongPassword');

      expect(result.success).toBe(false);
    });
  });

  describe('refreshTokens', () => {
    it('should refresh tokens with valid refresh token', async () => {
      const dto: CreateUserDto = {
        email: 'refresh@example.com',
        password: 'Test123!@#',
        name: 'Refresh User',
      };

      const registerResult = await userService.register(dto);
      const refreshToken = registerResult.tokens?.refreshToken!;

      const result = await userService.refreshTokens(refreshToken);

      expect(result.success).toBe(true);
      expect(result.tokens).toBeDefined();
      expect(result.tokens?.accessToken).toBeDefined();
      expect(result.tokens?.refreshToken).toBeDefined();
    });

    it('should reject invalid refresh token', async () => {
      const result = await userService.refreshTokens('invalid-token');

      expect(result.success).toBe(false);
    });
  });
});

describe('PasswordHasher', () => {
  describe('hash and compare', () => {
    it('should hash password and compare successfully', async () => {
      const password = 'TestPassword123!@#';
      const hash = await PasswordHasher.hash(password);

      expect(hash).toBeDefined();
      expect(hash).not.toBe(password);
      expect(await PasswordHasher.compare(password, hash)).toBe(true);
    });

    it('should reject wrong password', async () => {
      const password = 'TestPassword123!@#';
      const hash = await PasswordHasher.hash(password);

      expect(await PasswordHasher.compare('WrongPassword', hash)).toBe(false);
    });
  });

  describe('validateStrength', () => {
    it('should accept strong password', () => {
      const result = PasswordHasher.validateStrength('StrongPass123!@#');

      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should reject short password', () => {
      const result = PasswordHasher.validateStrength('Short1!');

      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Password must be at least 8 characters long');
    });

    it('should reject password without lowercase', () => {
      const result = PasswordHasher.validateStrength('NOLOWERCASE123!@#');

      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Password must contain at least one lowercase letter');
    });

    it('should reject password without uppercase', () => {
      const result = PasswordHasher.validateStrength('nouppercase123!@#');

      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Password must contain at least one uppercase letter');
    });

    it('should reject password without number', () => {
      const result = PasswordHasher.validateStrength('NoNumber!@#abc');

      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Password must contain at least one number');
    });

    it('should reject password without special character', () => {
      const result = PasswordHasher.validateStrength('NoSpecial123ABC');

      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Password must contain at least one special character');
    });
  });
});
