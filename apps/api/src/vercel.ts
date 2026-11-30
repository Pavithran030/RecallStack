import { waitUntil as vercelWaitUntil } from '@vercel/functions';
import { handle } from 'hono/vercel';
import { createProductionApp } from './bootstrap.js';

let cachedApp: ReturnType<typeof createProductionApp> | null = null;

function getApp() {
  if (!cachedApp) {
    cachedApp = createProductionApp((promise) => {
      vercelWaitUntil(promise);
    });
  }
  return cachedApp;
}

const handler = (req: Request) => handle(getApp())(req);

export const GET = handler;
export const POST = handler;
export const PATCH = handler;
export const DELETE = handler;
export const OPTIONS = handler;
export default handler;
