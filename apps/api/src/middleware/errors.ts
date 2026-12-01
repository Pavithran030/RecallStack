import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

export interface ErrorEnvelope {
  error: {
    code: string;
    message: string;
    requestId?: string;
    minProtocol?: number;
  };
}

/**
 * Emit uniform structured error JSON envelope carrying the request's correlation ID (O-02).
 */
export function apiError(
  c: Context,
  status: ContentfulStatusCode,
  code: string,
  message: string,
  extra?: { minProtocol?: number },
) {
  const requestId = c.get('requestId' as never) as string | undefined;
  const body: ErrorEnvelope = {
    error: {
      code,
      message,
      ...(requestId ? { requestId } : {}),
      ...(extra?.minProtocol !== undefined ? { minProtocol: extra.minProtocol } : {}),
    },
  };
  return c.json(body, status);
}
