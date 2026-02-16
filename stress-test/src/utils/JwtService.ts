import jwt from 'jsonwebtoken';
import config from '../config/config';

export interface TokenPayload {
  userId: string;
  email: string;
  role: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export class JwtService {
  private static readonly SECRET = config.jwt.secret;
  private static readonly ACCESS_EXPIRES_IN = config.jwt.expiresIn;
  private static readonly REFRESH_EXPIRES_IN = config.jwt.refreshExpiresIn;

  static generateAccessToken(payload: TokenPayload): string {
    return jwt.sign(payload, JwtService.SECRET, {
      expiresIn: JwtService.ACCESS_EXPIRES_IN,
    });
  }

  static generateRefreshToken(payload: TokenPayload): string {
    return jwt.sign(payload, JwtService.SECRET, {
      expiresIn: JwtService.REFRESH_EXPIRES_IN,
    });
  }

  static generateTokenPair(payload: TokenPayload): TokenPair {
    return {
      accessToken: JwtService.generateAccessToken(payload),
      refreshToken: JwtService.generateRefreshToken(payload),
    };
  }

  static verifyAccessToken(token: string): TokenPayload {
    try {
      return jwt.verify(token, JwtService.SECRET) as TokenPayload;
    } catch (error) {
      throw new Error('Invalid or expired access token');
    }
  }

  static verifyRefreshToken(token: string): TokenPayload {
    try {
      return jwt.verify(token, JwtService.SECRET) as TokenPayload;
    } catch (error) {
      throw new Error('Invalid or expired refresh token');
    }
  }

  static decodeToken(token: string): TokenPayload | null {
    try {
      return jwt.decode(token) as TokenPayload;
    } catch {
      return null;
    }
  }

  static extractTokenFromHeader(authHeader: string | undefined): string | null {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return null;
    }
    return authHeader.substring(7);
  }
}
