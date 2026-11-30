import { serve } from '@hono/node-server';
import { createProductionApp } from './bootstrap.js';

const app = createProductionApp((promise) => {
  void promise.catch((err) => console.error('[background embedding error]', err));
});

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: app.fetch, port }, (info) => {
  console.log(`RecallStack API listening on http://localhost:${info.port}`);
});
