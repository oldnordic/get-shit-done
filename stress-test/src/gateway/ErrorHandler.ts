import { Request, Response, NextFunction } from 'express';

export class ErrorHandler {
  handle(err: Error, req: Request, res: Response, next: NextFunction): void {
    console.error('Error:', err);

    const statusCode = this.getStatusCode(err);
    const message = this.getMessage(err);

    res.status(statusCode).json({
      error: message,
      ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
    });
  }

  private getStatusCode(err: Error): number {
    if ((err as any).statusCode) {
      return (err as any).statusCode;
    }

    if (err.name === 'ValidationError') {
      return 400;
    }

    if (err.name === 'UnauthorizedError') {
      return 401;
    }

    return 500;
  }

  private getMessage(err: Error): string {
    if (err.message) {
      return err.message;
    }

    return 'Internal server error';
  }

  notFound(req: Request, res: Response): void {
    res.status(404).json({
      error: 'Not found',
      path: req.path,
    });
  }

  methodNotAllowed(req: Request, res: Response): void {
    res.status(405).json({
      error: 'Method not allowed',
      method: req.method,
      path: req.path,
    });
  }
}
