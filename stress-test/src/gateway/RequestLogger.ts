import { Request, Response, NextFunction } from 'express';

export interface RequestLog {
  id: string;
  method: string;
  path: string;
  statusCode: number;
  duration: number;
  ip: string;
  userId?: string;
  timestamp: Date;
}

export class RequestLogger {
  private logs: RequestLog[] = [];
  private maxLogs: number = 10000;

  log(req: Request, res: Response, next: NextFunction): void {
    const startTime = Date.now();
    const id = this.generateId();

    res.on('finish', () => {
      const duration = Date.now() - startTime;
      const log: RequestLog = {
        id,
        method: req.method,
        path: req.path,
        statusCode: res.statusCode,
        duration,
        ip: req.ip || 'unknown',
        userId: (req as any).user?.userId,
        timestamp: new Date(),
      };

      this.addLog(log);

      if (res.statusCode >= 400) {
        console.error(`[${log.method}] ${log.path} ${log.statusCode} - ${log.duration}ms`);
      } else {
        console.log(`[${log.method}] ${log.path} ${log.statusCode} - ${log.duration}ms`);
      }
    });

    next();
  }

  private addLog(log: RequestLog): void {
    this.logs.push(log);
    if (this.logs.length > this.maxLogs) {
      this.logs.shift();
    }
  }

  getLogs(limit: number = 100): RequestLog[] {
    return this.logs.slice(-limit);
  }

  getLogsByUserId(userId: string, limit: number = 100): RequestLog[] {
    return this.logs
      .filter(log => log.userId === userId)
      .slice(-limit);
  }

  getLogsByStatusCode(statusCode: number, limit: number = 100): RequestLog[] {
    return this.logs
      .filter(log => log.statusCode === statusCode)
      .slice(-limit);
  }

  clear(): void {
    this.logs = [];
  }

  private generateId(): string {
    return `req_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
  }
}
