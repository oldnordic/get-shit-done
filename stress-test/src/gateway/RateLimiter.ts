import { Request, Response, NextFunction } from 'express';

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

export class RateLimiter {
  private limits: Map<string, RateLimitEntry> = new Map();
  private windowMs: number = 60000;
  private maxRequests: number = 100;

  constructor(windowMs: number = 60000, maxRequests: number = 100) {
    this.windowMs = windowMs;
    this.maxRequests = maxRequests;
  }

  limit(req: Request, res: Response, next: NextFunction): void {
    const key = this.getKey(req);
    const now = Date.now();

    let entry = this.limits.get(key);

    if (!entry || now > entry.resetAt) {
      entry = {
        count: 1,
        resetAt: now + this.windowMs,
      };
      this.limits.set(key, entry);
    } else {
      entry.count++;
    }

    const remaining = Math.max(0, this.maxRequests - entry.count);
    const resetAt = new Date(entry.resetAt);

    res.setHeader('X-RateLimit-Limit', this.maxRequests);
    res.setHeader('X-RateLimit-Remaining', remaining);
    res.setHeader('X-RateLimit-Reset', resetAt.toISOString());

    if (entry.count > this.maxRequests) {
      const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
      res.setHeader('Retry-After', retryAfter.toString());
      res.status(429).json({
        error: 'Too many requests',
        retryAfter,
      });
      return;
    }

    next();
  }

  private getKey(req: Request): string {
    const userId = (req as any).user?.userId;
    if (userId) {
      return `user:${userId}`;
    }

    const ip = req.ip || req.connection.remoteAddress || 'unknown';
    return `ip:${ip}`;
  }

  reset(key: string): void {
    this.limits.delete(key);
  }

  clean(): void {
    const now = Date.now();
    for (const [key, entry] of this.limits.entries()) {
      if (now > entry.resetAt) {
        this.limits.delete(key);
      }
    }
  }
}
