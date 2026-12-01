import type { MiddlewareHandler } from 'hono';
import { apiError } from './middleware/errors.js';

export type RateLimitChecker = (params: {
  key: string;
  maxRequests: number;
  windowUnit: 'minute' | 'hour';
}) => Promise<{ allowed: boolean; count: number }>;

/**
 * Create a Postgres-backed rate limiter middleware scoped per user or client IP (SEC-02).
 */
export function createRateLimiter(options: {
  checkLimit: RateLimitChecker;
  maxRequests: number;
  windowUnit?: 'minute' | 'hour';
  keyPrefix: string;
}): MiddlewareHandler {
  const unit = options.windowUnit === 'hour' ? 'hour' : 'minute';

  return async (c, next) => {
    const user = c.get('user' as never) as { id?: string } | undefined;
    const forwarded = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
    const key = user?.id
      ? `u:${user.id}:${options.keyPrefix}`
      : `ip:${forwarded || 'anonymous'}:${options.keyPrefix}`;

    const res = await options.checkLimit({
      key,
      maxRequests: options.maxRequests,
      windowUnit: unit,
    });

    if (!res.allowed) {
      c.header('Retry-After', unit === 'hour' ? '3600' : '60');
      return apiError(c, 429, 'RATE_LIMITED', 'Too many requests. Please slow down.');
    }

    await next();
  };
}
