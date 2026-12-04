import type { NextFunction, Request, Response } from 'express';

interface Bucket {
  count: number;
  resetAt: number;
}

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  name: string;
}) {
  const buckets: Record<string, Bucket> = {};

  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${options.name}:${ip}`;
    const now = Date.now();
    const existing = buckets[key];

    if (!existing || now > existing.resetAt) {
      buckets[key] = { count: 1, resetAt: now + options.windowMs };
      return next();
    }

    if (existing.count >= options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: `Rate limit reached for ${options.name}. Please wait ${retryAfterSec}s before retrying.`,
      });
    }

    existing.count += 1;
    return next();
  };
}
