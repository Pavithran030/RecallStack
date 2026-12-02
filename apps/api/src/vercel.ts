import { waitUntil as vercelWaitUntil } from '@vercel/functions';
import { handle } from 'hono/vercel';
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

const handler = (req: Request) => {
  const { pathname } = new URL(req.url);
  if (req.method === 'GET' && pathname === '/.well-known/assetlinks.json') {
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
  return handle(getApp())(req);
};

export const GET = handler;
export const POST = handler;
export const PATCH = handler;
export const DELETE = handler;
export const OPTIONS = handler;
export default handler;
