import type { MiddlewareHandler } from 'hono';

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Create a bounded sliding-bucket rate limiter keyed by authenticated user or client IP.
 */
export function createRateLimiter(options: {
  maxRequests: number;
  windowMs: number;
  keyPrefix: string;
}): MiddlewareHandler {
  const buckets = new Map<string, Bucket>();

  return async (c, next) => {
    const now = Date.now();
    if (buckets.size > 2000) {
      for (const [key, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(key);
      }
    }

    const user = c.get('user' as never) as { id?: string } | undefined;
    const forwarded = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
    const clientKey = user?.id || forwarded || 'anonymous';
    const bucketKey = `${options.keyPrefix}:${clientKey}`;

    const existing = buckets.get(bucketKey);
    if (!existing || existing.resetAt <= now) {
      buckets.set(bucketKey, { count: 1, resetAt: now + options.windowMs });
      await next();
      return;
    }

    if (existing.count >= options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      c.header('Retry-After', String(retryAfterSec));
      return c.json(
        { error: 'Too many requests. Please slow down.', code: 'RATE_LIMITED' },
        429,
      );
    }

    existing.count += 1;
    await next();
  };
}
