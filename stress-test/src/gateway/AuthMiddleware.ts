import { Request, Response, NextFunction } from 'express';
import { JwtService } from '../utils/JwtService';

export class AuthMiddleware {
  private jwtService = new JwtService();

  authenticate(req: Request, res: Response, next: NextFunction): void {
    try {
      const authHeader = req.headers.authorization;
      const token = this.jwtService.extractTokenFromHeader(authHeader);

      if (!token) {
        res.status(401).json({ error: 'No token provided' });
        return;
      }

      const payload = this.jwtService.verifyAccessToken(token);

      (req as any).user = {
        userId: payload.userId,
        email: payload.email,
        role: payload.role,
      };

      next();
    } catch (error) {
      res.status(401).json({ error: 'Invalid or expired token' });
    }
  }

  authorize(req: Request, res: Response, next: NextFunction, ...roles: string[]): void {
    if (! (req as any).user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    if (roles.length > 0 && !roles.includes((req as any).user.role)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    next();
  }

  optional(req: Request, res: Response, next: NextFunction): void {
    try {
      const authHeader = req.headers.authorization;
      const token = this.jwtService.extractTokenFromHeader(authHeader);

      if (token) {
        const payload = this.jwtService.verifyAccessToken(token);
        (req as any).user = {
          userId: payload.userId,
          email: payload.email,
          role: payload.role,
        };
      }
    } catch {
    }

    next();
  }
}
