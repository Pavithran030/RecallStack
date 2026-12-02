import { serve } from '@hono/node-server';
import { buildAssetLinksPayload } from './app.js';
import { createProductionApp } from './bootstrap.js';
import { loadApiEnv } from './config.js';

const app = createProductionApp((promise) => {
  void promise.catch((err) => console.error('[background embedding error]', err));
});

const port = Number(process.env.PORT ?? 8787);
serve(
  {
    fetch: (req) => {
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
            headers: { 'content-type': 'application/json; charset=utf-8' },
          },
        );
      }
      return app.fetch(req);
    },
    port,
  },
  (info) => {
    console.log(`RecallStack API listening on http://localhost:${info.port}`);
  },
);
