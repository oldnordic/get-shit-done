import { Request, Response, NextFunction, RequestHandler } from 'express';
import { AuthMiddleware } from './AuthMiddleware';
import { RateLimiter } from './RateLimiter';
import { RequestLogger } from './RequestLogger';
import { ErrorHandler } from './ErrorHandler';
import { MetricsCollector } from './MetricsCollector';

export type MiddlewareFunction = (req: Request, res: Response, next: NextFunction) => void | Promise<void>;

export class ApiGateway {
  private authMiddleware: AuthMiddleware;
  private rateLimiter: RateLimiter;
  private requestLogger: RequestLogger;
  private errorHandler: ErrorHandler;
  private metricsCollector: MetricsCollector;

  constructor() {
    this.authMiddleware = new AuthMiddleware();
    this.rateLimiter = new RateLimiter();
    this.requestLogger = new RequestLogger();
    this.errorHandler = new ErrorHandler();
    this.metricsCollector = new MetricsCollector();
  }

  middleware(): RequestHandler[] {
    return [
      this.requestLogger.log.bind(this.requestLogger),
      this.metricsCollector.collect.bind(this.metricsCollector),
      this.rateLimiter.limit.bind(this.rateLimiter),
      this.errorHandler.handle.bind(this.errorHandler),
    ];
  }

  auth(): RequestHandler {
    return this.authMiddleware.authenticate.bind(this.authMiddleware);
  }

  requireRole(...roles: string[]): RequestHandler {
    return this.authMiddleware.authorize.bind(this.authMiddleware, ...roles);
  }

  getMetrics() {
    return this.metricsCollector.getMetrics();
  }

  getHealthStatus() {
    return {
      status: 'healthy',
      uptime: process.uptime(),
      timestamp: new Date(),
      metrics: this.metricsCollector.getMetrics(),
    };
  }
}
