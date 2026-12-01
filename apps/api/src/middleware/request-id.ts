import { randomUUID } from 'node:crypto';
import type { MiddlewareHandler } from 'hono';

/**
 * Attach X-Request-Id and emit clean structured JSON request logs without sensitive bodies (O-02).
 */
export function requestIdMiddleware(): MiddlewareHandler {
  return async (c, next) => {
    const incoming = c.req.header('x-request-id')?.trim();
    const requestId = incoming && incoming.length <= 64 ? incoming : randomUUID();
    c.set('requestId' as never, requestId);
    c.header('X-Request-Id', requestId);

    const start = Date.now();
    await next();
    const durationMs = Date.now() - start;

    if (process.env.NODE_ENV !== 'test') {
      console.log(
        JSON.stringify({
          level: c.res.status >= 500 ? 'error' : 'info',
          requestId,
          method: c.req.method,
          path: c.req.path,
          status: c.res.status,
          durationMs,
        }),
      );
    }
  };
}
