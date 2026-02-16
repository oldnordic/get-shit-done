export interface Metrics {
  requests: {
    total: number;
    byMethod: Record<string, number>;
    byPath: Record<string, number>;
    byStatus: Record<number, number>;
  };
  errors: {
    total: number;
    byType: Record<string, number>;
  };
  performance: {
    avgResponseTime: number;
    minResponseTime: number;
    maxResponseTime: number;
    p50ResponseTime: number;
    p95ResponseTime: number;
    p99ResponseTime: number;
  };
  uptime: number;
  timestamp: Date;
}

export class MetricsCollector {
  private requests: {
    total: number;
    byMethod: Record<string, number>;
    byPath: Record<string, number>;
    byStatus: Record<number, number>;
    responseTimes: number[];
  } = {
    total: 0,
    byMethod: {},
    byPath: {},
    byStatus: {},
    responseTimes: [],
  };

  private errors: {
    total: number;
    byType: Record<string, number>;
  } = {
    total: 0,
    byType: {},
  };

  private startTime: number = Date.now();

  collect(req: any, res: any, next: any): void {
    const startTime = Date.now();

    res.on('finish', () => {
      const duration = Date.now() - startTime;

      this.requests.total++;
      this.requests.byMethod[req.method] = (this.requests.byMethod[req.method] || 0) + 1;
      this.requests.byPath[req.path] = (this.requests.byPath[req.path] || 0) + 1;
      this.requests.byStatus[res.statusCode] = (this.requests.byStatus[res.statusCode] || 0) + 1;
      this.requests.responseTimes.push(duration);

      if (this.requests.responseTimes.length > 10000) {
        this.requests.responseTimes.shift();
      }

      if (res.statusCode >= 400) {
        this.errors.total++;
        const errorType = `${res.statusCode}`;
        this.errors.byType[errorType] = (this.errors.byType[errorType] || 0) + 1;
      }
    });

    next();
  }

  getMetrics(): Metrics {
    const responseTimes = this.requests.responseTimes;
    const sorted = [...responseTimes].sort((a, b) => a - b);

    const avgResponseTime = responseTimes.length > 0
      ? responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length
      : 0;

    const p50ResponseTime = sorted.length > 0 ? sorted[Math.floor(sorted.length * 0.5)] : 0;
    const p95ResponseTime = sorted.length > 0 ? sorted[Math.floor(sorted.length * 0.95)] : 0;
    const p99ResponseTime = sorted.length > 0 ? sorted[Math.floor(sorted.length * 0.99)] : 0;

    return {
      requests: {
        total: this.requests.total,
        byMethod: { ...this.requests.byMethod },
        byPath: { ...this.requests.byPath },
        byStatus: { ...this.requests.byStatus },
      },
      errors: {
        total: this.errors.total,
        byType: { ...this.errors.byType },
      },
      performance: {
        avgResponseTime: Math.round(avgResponseTime),
        minResponseTime: responseTimes.length > 0 ? Math.min(...responseTimes) : 0,
        maxResponseTime: responseTimes.length > 0 ? Math.max(...responseTimes) : 0,
        p50ResponseTime,
        p95ResponseTime,
        p99ResponseTime,
      },
      uptime: Math.round((Date.now() - this.startTime) / 1000),
      timestamp: new Date(),
    };
  }

  reset(): void {
    this.requests = {
      total: 0,
      byMethod: {},
      byPath: {},
      byStatus: {},
      responseTimes: [],
    };
    this.errors = {
      total: 0,
      byType: {},
    };
    this.startTime = Date.now();
  }
}
