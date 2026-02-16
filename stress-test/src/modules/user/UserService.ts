import { UserRepository } from './UserRepository';
import { PasswordHasher } from '../../utils/PasswordHasher';
import { JwtService, TokenPair } from '../../utils/JwtService';
import { SessionManager } from '../../utils/SessionManager';
import { User, CreateUserDto, UpdateUserDto, ChangePasswordDto, LoginCredentials, UserProfile } from './User';
import { UserValidator } from './UserValidator';

export interface AuthResult {
  success: boolean;
  user?: UserProfile;
  tokens?: TokenPair;
  error?: string;
}

export interface ServiceResult<T = any> {
  success: boolean;
  data?: T;
  error?: string;
}

export class UserService {
  private userRepository = new UserRepository();

  async register(dto: CreateUserDto): Promise<AuthResult> {
    const validation = UserValidator.validateCreateUser(dto);
    if (validation.error) {
      return { success: false, error: validation.error };
    }

    const emailExists = await this.userRepository.existsByEmail(dto.email);
    if (emailExists) {
      return { success: false, error: 'Email already registered' };
    }

    const passwordValidation = PasswordHasher.validateStrength(dto.password);
    if (!passwordValidation.valid) {
      return { success: false, error: passwordValidation.errors.join(', ') };
    }

    const passwordHash = await PasswordHasher.hash(dto.password);

    const user = await this.userRepository.create({
      ...dto,
      password: passwordHash,
    });

    return this.createAuthSession(user);
  }

  async login(credentials: LoginCredentials): Promise<AuthResult> {
    const validation = UserValidator.validateLogin(credentials);
    if (validation.error) {
      return { success: false, error: validation.error };
    }

    const user = await this.userRepository.findByEmail(credentials.email);
    if (!user) {
      return { success: false, error: 'Invalid email or password' };
    }

    if (!user.isActive) {
      return { success: false, error: 'Account is disabled' };
    }

    const passwordMatch = await PasswordHasher.compare(credentials.password, user.passwordHash);
    if (!passwordMatch) {
      return { success: false, error: 'Invalid email or password' };
    }

    return this.createAuthSession(user);
  }

  async logout(sessionId: string): Promise<ServiceResult> {
    const deleted = SessionManager.deleteSession(sessionId);
    if (!deleted) {
      return { success: false, error: 'Session not found' };
    }
    return { success: true };
  }

  async logoutAll(userId: string): Promise<ServiceResult<number>> {
    const count = SessionManager.deleteAllUserSessions(userId);
    return { success: true, data: count };
  }

  async getProfile(userId: string): Promise<ServiceResult<UserProfile>> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      return { success: false, error: 'User not found' };
    }

    const profile: UserProfile = {
      id: user.id,
      email: user.email,
      name: user.name,
      avatar: user.avatar,
      role: user.role,
      isActive: user.isActive,
      emailVerified: user.emailVerified,
      createdAt: user.createdAt,
    };

    return { success: true, data: profile };
  }

  async updateProfile(userId: string, dto: UpdateUserDto): Promise<ServiceResult<UserProfile>> {
    const validation = UserValidator.validateUpdateUser(dto);
    if (validation.error) {
      return { success: false, error: validation.error };
    }

    const user = await this.userRepository.update(userId, dto);
    if (!user) {
      return { success: false, error: 'User not found' };
    }

    const profile: UserProfile = {
      id: user.id,
      email: user.email,
      name: user.name,
      avatar: user.avatar,
      role: user.role,
      isActive: user.isActive,
      emailVerified: user.emailVerified,
      createdAt: user.createdAt,
    };

    return { success: true, data: profile };
  }

  async changePassword(userId: string, dto: ChangePasswordDto): Promise<ServiceResult> {
    const validation = UserValidator.validateChangePassword(dto);
    if (validation.error) {
      return { success: false, error: validation.error };
    }

    const user = await this.userRepository.findById(userId);
    if (!user) {
      return { success: false, error: 'User not found' };
    }

    const currentPasswordMatch = await PasswordHasher.compare(dto.currentPassword, user.passwordHash);
    if (!currentPasswordMatch) {
      return { success: false, error: 'Current password is incorrect' };
    }

    const passwordValidation = PasswordHasher.validateStrength(dto.newPassword);
    if (!passwordValidation.valid) {
      return { success: false, error: passwordValidation.errors.join(', ') };
    }

    const newPasswordHash = await PasswordHasher.hash(dto.newPassword);
    await this.userRepository.updatePassword(userId, newPasswordHash);

    await this.logoutAll(userId);

    return { success: true };
  }

  async deleteAccount(userId: string, password: string): Promise<ServiceResult> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      return { success: false, error: 'User not found' };
    }

    const passwordMatch = await PasswordHasher.compare(password, user.passwordHash);
    if (!passwordMatch) {
      return { success: false, error: 'Incorrect password' };
    }

    await this.logoutAll(userId);
    const deleted = await this.userRepository.delete(userId);

    if (!deleted) {
      return { success: false, error: 'Failed to delete account' };
    }

    return { success: true };
  }

  async refreshTokens(refreshToken: string): Promise<AuthResult> {
    try {
      const payload = JwtService.verifyRefreshToken(refreshToken);
      const user = await this.userRepository.findById(payload.userId);

      if (!user || !user.isActive) {
        return { success: false, error: 'Invalid token' };
      }

      return this.createAuthSession(user);
    } catch {
      return { success: false, error: 'Invalid refresh token' };
    }
  }

  async getAllUsers(limit: number = 100, offset: number = 0): Promise<ServiceResult<User[]>> {
    const users = await this.userRepository.findAll(limit, offset);
    return { success: true, data: users };
  }

  async getUserById(userId: string): Promise<ServiceResult<UserProfile>> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      return { success: false, error: 'User not found' };
    }

    const profile: UserProfile = {
      id: user.id,
      email: user.email,
      name: user.name,
      avatar: user.avatar,
      role: user.role,
      isActive: user.isActive,
      emailVerified: user.emailVerified,
      createdAt: user.createdAt,
    };

    return { success: true, data: profile };
  }

  async updateUserRole(userId: string, role: string): Promise<ServiceResult<UserProfile>> {
    const user = await this.userRepository.update(userId, { role });
    if (!user) {
      return { success: false, error: 'User not found' };
    }

    const profile: UserProfile = {
      id: user.id,
      email: user.email,
      name: user.name,
      avatar: user.avatar,
      role: user.role,
      isActive: user.isActive,
      emailVerified: user.emailVerified,
      createdAt: user.createdAt,
    };

    return { success: true, data: profile };
  }

  async deactivateUser(userId: string): Promise<ServiceResult> {
    const user = await this.userRepository.update(userId, { isActive: false });
    if (!user) {
      return { success: false, error: 'User not found' };
    }

    await this.logoutAll(userId);

    return { success: true };
  }

  async activateUser(userId: string): Promise<ServiceResult> {
    const user = await this.userRepository.update(userId, { isActive: true });
    if (!user) {
      return { success: false, error: 'User not found' };
    }

    return { success: true };
  }

  private createAuthSession(user: User): AuthResult {
    const tokenPayload = {
      userId: user.id,
      email: user.email,
      role: user.role,
    };

    const tokens = JwtService.generateTokenPair(tokenPayload);

    SessionManager.createSession(user.id);

    const profile: UserProfile = {
      id: user.id,
      email: user.email,
      name: user.name,
      avatar: user.avatar,
      role: user.role,
      isActive: user.isActive,
      emailVerified: user.emailVerified,
      createdAt: user.createdAt,
    };

    return {
      success: true,
      user: profile,
      tokens,
    };
  }
}
