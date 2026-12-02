import { waitUntil as vercelWaitUntil } from '@vercel/functions';
import { buildAssetLinksPayload } from './app.js';
import { createProductionApp } from './bootstrap.js';
import { loadApiEnv } from './config.js';

let cachedApp: ReturnType<typeof createProductionApp> | null = null;

function getApp() {
  if (!cachedApp) {
    cachedApp = createProductionApp((promise) => {
      vercelWaitUntil(promise);
    });
  }
  return cachedApp;
}

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin');
  if (!origin) return {};
  const { trustedOrigins } = loadApiEnv();
  if (!trustedOrigins.includes(origin)) return {};
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-credentials': 'true',
    vary: 'Origin',
  };
}

function configErrorResponse(req: Request, status: number, code: string, message: string): Response {
  return new Response(
    JSON.stringify({
      error: {
        code,
        message,
      },
    }),
    {
      status,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        ...buildCorsHeaders(req),
      },
    },
  );
}

/**
 * Vercel Web Standard Fetch handler (object with `.fetch`, never a bare default function).
 * Catches startup/environment errors cleanly rather than crashing with FUNCTION_INVOCATION_FAILED.
 */
async function handleRequest(req: Request): Promise<Response> {
  try {
    const url = new URL(req.url, 'https://localhost');

    if (req.method === 'GET' && url.pathname === '/.well-known/assetlinks.json') {
      const env = loadApiEnv();
      return new Response(
        JSON.stringify(
          buildAssetLinksPayload(env.androidPackageName, env.androidSha256Fingerprints),
          null,
          2,
        ),
        {
          status: 200,
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'public, max-age=300',
          },
        },
      );
    }

    const env = loadApiEnv();
    const missingEnv: string[] = [];
    if (!env.databaseUrl) missingEnv.push('DATABASE_URL');
    if (!env.betterAuthSecret || env.betterAuthSecret.length < 16) {
      missingEnv.push('BETTER_AUTH_SECRET (>= 16 chars)');
    }

    if (missingEnv.length > 0) {
      const msg = `Server environment variables missing or invalid: ${missingEnv.join(', ')}. Configure them in Vercel Project Settings -> Environment Variables and redeploy.`;
      console.error('[RecallStack Vercel Config Error]', msg);
      return configErrorResponse(req, 503, 'SERVER_CONFIG_ERROR', msg);
    }

    return await getApp().fetch(req);
  } catch (err) {
    console.error('[RecallStack Vercel Fatal Error]', err);
    const message =
      err instanceof Error
        ? `Server failed during execution: ${err.message}`
        : 'Server failed during execution.';
    return configErrorResponse(req, 500, 'FUNCTION_EXECUTION_ERROR', message);
  }
}

export default {
  fetch: handleRequest,
};
