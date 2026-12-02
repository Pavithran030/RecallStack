import { createHash, timingSafeEqual } from 'node:crypto';
import { CursorInvalidError, IdCollisionError, ItemQuotaExceededError } from '@recallstack/db';
import {
  ITEM_SIZE_CAPS,
  RECALLSTACK_LEGAL_DOCS,
  clientErrorLogSchema,
  createItemSchema,
  exportQuerySchema,
  formatRecallItemsMarkdown,
  isUuid,
  searchQuerySchema,
  submitReviewSchema,
  syncPullQuerySchema,
  syncPushSchema,
  updateItemSchema,
  type RecallItem,
} from '@recallstack/shared';
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import type { z } from 'zod';
import {
  buildItemEmbeddingText,
  computeContentHash,
  type Embedder,
} from './embeddings.js';
import { apiError } from './middleware/errors.js';
import { requestIdMiddleware } from './middleware/request-id.js';
import { createRateLimiter } from './rate-limit.js';
import type { RecallDataAccess } from './repository.js';
import { scanForSecrets } from './services/secrets-scan.js';

export const CURRENT_SYNC_PROTOCOL = 2;

export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

export interface ApiDeps {
  data: RecallDataAccess;
  embedder: Embedder;
  trustedOrigins: string[];
  allowPublicSignup?: boolean;
  inviteCode?: string;
  minSyncProtocol?: number;
  dailyEmbeddingLimit?: number;
  androidPackageName?: string;
  androidSha256Fingerprints?: string[];
  waitUntil: (promise: Promise<unknown>) => void;
  authHandler: (req: Request) => Promise<Response>;
  getSession: (headers: Headers) => Promise<{ user: AuthUser } | null>;
}

/**
 * Build Google Play / Android App Links Digital Asset Links verification payload.
 */
export function buildAssetLinksPayload(
  packageName: string,
  sha256Fingerprints: readonly string[],
): Array<{
  relation: string[];
  target: {
    namespace: 'android_app';
    package_name: string;
    sha256_cert_fingerprints: string[];
  };
}> {
  const normalized = sha256Fingerprints.map((fp) => fp.trim().toUpperCase()).filter(Boolean);
  if (normalized.length === 0) {
    return [];
  }
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: packageName,
        sha256_cert_fingerprints: normalized,
      },
    },
  ];
}

type Variables = {
  user: AuthUser;
  requestId: string;
};

function constantTimeMatch(a: string, b: string): boolean {
  const hashA = createHash('sha256').update(a).digest();
  const hashB = createHash('sha256').update(b).digest();
  return timingSafeEqual(hashA, hashB);
}

async function parseBody<T>(
  c: Context,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  const rawText = await c.req.text();
  if (Buffer.byteLength(rawText, 'utf8') > ITEM_SIZE_CAPS.maxRequestBytes) {
    return {
      ok: false,
      response: apiError(c, 413, 'PAYLOAD_TOO_LARGE', 'Request body exceeds 256 KB limit.'),
    };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      response: apiError(c, 400, 'INVALID_JSON', 'Invalid JSON request body.'),
    };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      ok: false,
      response: apiError(
        c,
        400,
        'VALIDATION_ERROR',
        firstIssue ? `${firstIssue.path.join('.') || 'body'}: ${firstIssue.message}` : 'Validation failed',
      ),
    };
  }

  return { ok: true, data: parsed.data };
}

/**
 * Format user's vault items into a deterministic, portable Markdown knowledge archive.
 */
export function formatMarkdownExport(items: readonly RecallItem[]): string {
  return formatRecallItemsMarkdown(items);
}

/**
 * Hardened Hono API router (Sync v2, Postgres rate limits, invite-only signup, secret scan, RRF search).
 */
export function createApp(deps: ApiDeps) {
  const app = new Hono<{ Variables: Variables }>().basePath('/api');
  const minProtocol = deps.minSyncProtocol ?? 1;
  const dailyBudget = deps.dailyEmbeddingLimit ?? 500;
  const checkLimit = deps.data.checkRateLimit;

  app.use('*', requestIdMiddleware());

  app.onError((err, c) => {
    if (err instanceof CursorInvalidError) {
      return apiError(c, 410, 'CURSOR_INVALID', 'Sync cursor is invalid. Full resync required.');
    }
    if (err instanceof IdCollisionError) {
      return apiError(c, 409, 'ID_UNAVAILABLE', err.message);
    }
    if (err instanceof ItemQuotaExceededError) {
      return apiError(c, 403, 'QUOTA_EXCEEDED', err.message);
    }
    console.error('[RecallStack API Error]', err);
    return apiError(c, 500, 'INTERNAL_ERROR', 'Internal server error.');
  });

  app.use(
    '*',
    cors({
      origin: (origin) => {
        if (!origin) return deps.trustedOrigins[0] ?? '*';
        return deps.trustedOrigins.includes(origin) ? origin : '';
      },
      allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: [
        'Content-Type',
        'Authorization',
        'X-Idempotency-Key',
        'X-Client-Version',
        'X-Client-Platform',
        'X-Sync-Protocol',
        'X-Invite-Code',
      ],
      exposeHeaders: ['set-auth-token', 'Content-Disposition', 'X-Request-Id'],
      credentials: true,
    }),
  );

  // Request body cap guard for all mutating endpoints (SEC-06)
  app.use('*', async (c, next) => {
    const contentLength = Number(c.req.header('content-length') ?? 0);
    if (contentLength > ITEM_SIZE_CAPS.maxRequestBytes) {
      return apiError(c, 413, 'PAYLOAD_TOO_LARGE', 'Request body exceeds 256 KB limit.');
    }
    await next();
  });

  // App-version sync protocol check (X-02)
  app.use('*', async (c, next) => {
    if (
      c.req.path === '/api/health' ||
      c.req.path === '/api/legal' ||
      c.req.path.startsWith('/api/well-known/') ||
      c.req.path.startsWith('/api/auth/')
    ) {
      await next();
      return;
    }
    const headerVal = c.req.header('x-sync-protocol');
    if (headerVal !== undefined) {
      const protocol = Number(headerVal);
      if (!Number.isFinite(protocol) || protocol < minProtocol) {
        return apiError(c, 426, 'UPGRADE_REQUIRED', 'Please update your app to continue syncing.', {
          minProtocol,
        });
      }
    }
    await next();
  });

  // Zero-DB health endpoint by default (O-01); `?deep=1` tests Neon explicitly under strict rate-limit
  app.get('/health', async (c) => {
    if (c.req.query('deep') !== '1') {
      return c.json({
        status: 'ok',
        protocol: CURRENT_SYNC_PROTOCOL,
        minProtocol,
        timestamp: new Date().toISOString(),
      });
    }

    const rate = await checkLimit({
      key: `ip:${c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'health'}:health-deep`,
      maxRequests: 10,
      windowUnit: 'minute',
    });
    if (!rate.allowed) {
      c.header('Retry-After', '60');
      return apiError(c, 429, 'RATE_LIMITED', 'Too many deep health checks.');
    }

    const start = Date.now();
    try {
      await deps.data.ping();
      return c.json({
        status: 'ok',
        dbLatencyMs: Date.now() - start,
        protocol: CURRENT_SYNC_PROTOCOL,
        timestamp: new Date().toISOString(),
      });
    } catch {
      return apiError(c, 503, 'DB_UNAVAILABLE', 'Database connectivity check failed.');
    }
  });

  // Public Legal & Verification endpoints (Terms of Service, Privacy Policy, Digital Asset Links)
  app.get('/legal', (c) => {
    c.header('Cache-Control', 'public, max-age=300');
    return c.json(RECALLSTACK_LEGAL_DOCS);
  });

  app.get('/well-known/assetlinks.json', (c) => {
    c.header('Cache-Control', 'public, max-age=300');
    return c.json(
      buildAssetLinksPayload(
        deps.androidPackageName ?? 'dev.recallstack.app',
        deps.androidSha256Fingerprints ?? [],
      ),
    );
  });

  // Email signup guard BEFORE Better Auth: invite policy + legal consent validation (SEC-01)
  app.post('/auth/sign-up/email', async (c, next) => {
    let bodyInvite = '';
    let termsAccepted: boolean | undefined;
    try {
      const clone = c.req.raw.clone();
      const parsed = (await clone.json()) as { inviteCode?: string; termsAccepted?: unknown };
      bodyInvite = String(parsed.inviteCode ?? '');
      if (typeof parsed.termsAccepted === 'boolean') {
        termsAccepted = parsed.termsAccepted;
      }
    } catch {
      bodyInvite = '';
    }

    if (termsAccepted === false) {
      return apiError(
        c,
        400,
        'LEGAL_CONSENT_REQUIRED',
        'You must accept the Terms of Service and Privacy Policy to create an account.',
      );
    }

    const publicSignupAllowed = deps.allowPublicSignup ?? !deps.inviteCode;
    if (publicSignupAllowed) {
      await next();
      return;
    }
    if (!deps.inviteCode) {
      return apiError(
        c,
        403,
        'SIGNUP_DISABLED',
        'Public sign-up is disabled. Ask an administrator or run pnpm admin:create-user.',
      );
    }

    const provided = c.req.header('x-invite-code')?.trim() || bodyInvite.trim();
    if (!provided || !constantTimeMatch(provided, deps.inviteCode)) {
      return apiError(c, 403, 'INVITE_REQUIRED', 'Valid invite code required to register.');
    }
    await next();
  });

  app.use(
    '/auth/*',
    createRateLimiter({ checkLimit, maxRequests: 30, windowUnit: 'minute', keyPrefix: 'auth' }),
  );
  app.on(['GET', 'POST', 'OPTIONS'], '/auth/*', (c) => deps.authHandler(c.req.raw));

  // Protect all application routes: verify session + enforce Origin CSRF on cookie mutations (SEC-04)
  app.use('*', async (c, next) => {
    const path = c.req.path;
    if (
      path === '/api/health' ||
      path === '/api/legal' ||
      path.startsWith('/api/well-known/') ||
      path.startsWith('/api/auth/')
    ) {
      await next();
      return;
    }

    const method = c.req.method;
    const hasBearer = Boolean(c.req.header('authorization')?.startsWith('Bearer '));
    const origin = c.req.header('origin');
    const isMutation = method === 'POST' || method === 'PATCH' || method === 'DELETE';

    if (!hasBearer && isMutation && (!origin || !deps.trustedOrigins.includes(origin))) {
      return apiError(c, 403, 'CSRF_ORIGIN_DENIED', 'Missing or untrusted Origin header.');
    }

    const session = await deps.getSession(c.req.raw.headers);
    if (!session?.user) {
      return apiError(c, 401, 'UNAUTHORIZED', 'Authentication required.');
    }

    c.set('user', session.user);
    await next();
  });

  const embedSingleItem = async (userId: string, item: RecallItem) => {
    if (item.private || item.deletedAt) return;
    const scoped = deps.data.scoped(userId);
    const text = buildItemEmbeddingText(item);
    const contentHash = computeContentHash(text);

    await scoped.prepareForEmbedding(item.id, contentHash);

    const secretCheck = scanForSecrets([item.title, item.content, item.codeSnippet]);
    if (secretCheck.detected) {
      await scoped.updateItemEmbedding(item.id, contentHash, {
        status: 'failed',
        error: `Skipped AI indexing: detected ${secretCheck.reason}`,
      });
      return;
    }

    const withinBudget = await scoped.claimEmbeddingBudget(dailyBudget);
    if (!withinBudget) {
      await scoped.updateItemEmbedding(item.id, contentHash, {
        status: 'failed',
        error: 'Daily AI embedding quota reached',
      });
      return;
    }

    try {
      const vector = await deps.embedder.embedText(text, 'RETRIEVAL_DOCUMENT', item.title);
      if (vector) {
        await scoped.updateItemEmbedding(item.id, contentHash, {
          status: 'ready',
          embedding: vector,
          model: deps.embedder.model,
        });
      } else {
        await scoped.updateItemEmbedding(item.id, contentHash, {
          status: 'failed',
          error: 'Embedding provider returned null or key not configured',
        });
      }
    } catch (err) {
      await scoped.updateItemEmbedding(item.id, contentHash, {
        status: 'failed',
        error: err instanceof Error ? err.message : 'Embedding generation failed',
      });
    }
  };

  const scheduleEmbedding = (userId: string, item: RecallItem) => {
    if (item.private || item.deletedAt) return;
    deps.waitUntil(embedSingleItem(userId, item));
  };

  const schedulePendingRetries = (userId: string) => {
    const task = (async () => {
      const pending = await deps.data.scoped(userId).listPendingEmbeddingsForRetry(5);
      for (const item of pending) {
        await embedSingleItem(userId, item);
      }
    })();
    deps.waitUntil(task);
  };

  const writeLimiter = createRateLimiter({
    checkLimit,
    maxRequests: 120,
    windowUnit: 'minute',
    keyPrefix: 'write',
  });
  const searchLimiter = createRateLimiter({
    checkLimit,
    maxRequests: 30,
    windowUnit: 'minute',
    keyPrefix: 'search',
  });
  const exportLimiter = createRateLimiter({
    checkLimit,
    maxRequests: 5,
    windowUnit: 'hour',
    keyPrefix: 'export',
  });
  const logLimiter = createRateLimiter({
    checkLimit,
    maxRequests: 20,
    windowUnit: 'minute',
    keyPrefix: 'log',
  });

  // Keyset-paginated vault items (S-04 / R-01)
  app.get('/items', async (c) => {
    const user = c.get('user');
    const typeParam = c.req.query('type');
    const type = typeParam === 'hint' || typeParam === 'note' ? typeParam : undefined;
    const tag = c.req.query('tag')?.trim() || undefined;
    const collection = c.req.query('collection')?.trim() || undefined;
    const pinnedOnly = c.req.query('pinned') === 'true';
    const overdueOnly = c.req.query('overdue') === 'true' || c.req.query('stale') === 'true';
    const cursor = c.req.query('cursor')?.trim() || undefined;
    const limit = Math.min(200, Math.max(1, Number(c.req.query('limit') ?? 50) || 50));

    const res = await deps.data.scoped(user.id).listItems({
      type,
      tag,
      collection,
      pinnedOnly,
      overdueOnly,
      cursor,
      limit,
    });
    return c.json(res);
  });

  // Create item with client UUIDv7 support + secret scanner + async L2-normalized embedding
  app.post('/items', writeLimiter, async (c) => {
    const user = c.get('user');
    const parsed = await parseBody(c, createItemSchema);
    if (!parsed.ok) return parsed.response;

    const { item, created } = await deps.data.scoped(user.id).createItem(parsed.data);
    if (created) {
      scheduleEmbedding(user.id, item);
    }

    return c.json({ item, created }, created ? 201 : 200);
  });

  app.get('/items/:id', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    if (!isUuid(id)) {
      return apiError(c, 400, 'INVALID_ID', 'Invalid item id.');
    }

    const item = await deps.data.scoped(user.id).getById(id);
    if (!item) {
      return apiError(c, 404, 'NOT_FOUND', 'Item not found.');
    }
    return c.json({ item });
  });

  // Update item with mandatory expectedVersion returning authoritative server item on 409 (S-03)
  app.patch('/items/:id', writeLimiter, async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    if (!isUuid(id)) {
      return apiError(c, 400, 'INVALID_ID', 'Invalid item id.');
    }

    const parsed = await parseBody(c, updateItemSchema);
    if (!parsed.ok) return parsed.response;

    const updated = await deps.data.scoped(user.id).updateItem(id, parsed.data);
    if (updated.status === 'not_found') {
      return apiError(c, 404, 'NOT_FOUND', 'Item not found.');
    }
    if (updated.status === 'conflict') {
      return c.json(
        {
          error: {
            code: 'VERSION_CONFLICT',
            message: 'Item has newer server modifications.',
            requestId: c.get('requestId'),
          },
          server: updated.server,
        },
        409,
      );
    }

    if (
      parsed.data.title !== undefined ||
      parsed.data.content !== undefined ||
      parsed.data.codeSnippet !== undefined ||
      parsed.data.tags !== undefined ||
      parsed.data.collection !== undefined ||
      parsed.data.private === false
    ) {
      scheduleEmbedding(user.id, updated.item);
    }

    return c.json({ item: updated.item });
  });

  // Tombstone soft delete (wipes text/vector, keeps compact tombstone forever)
  app.delete('/items/:id', writeLimiter, async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    if (!isUuid(id)) {
      return apiError(c, 400, 'INVALID_ID', 'Invalid item id.');
    }

    const versionParam = c.req.query('expectedVersion');
    const expectedVersion = versionParam ? Number(versionParam) : undefined;
    if (versionParam !== undefined && (!Number.isInteger(expectedVersion) || (expectedVersion ?? 0) < 1)) {
      return apiError(c, 400, 'VALIDATION_ERROR', 'expectedVersion must be a positive integer.');
    }

    const res = await deps.data.scoped(user.id).softDeleteItem(id, expectedVersion);
    if (res.status === 'not_found') {
      return apiError(c, 404, 'NOT_FOUND', 'Item not found.');
    }
    if (res.status === 'conflict') {
      return c.json(
        {
          error: {
            code: 'VERSION_CONFLICT',
            message: 'Item has newer server modifications.',
            requestId: c.get('requestId'),
          },
          server: res.server,
        },
        409,
      );
    }
    return c.json({ deleted: true, id, version: res.item.version });
  });

  // Sync v2 Batch Push (§6.3 / §10.4)
  app.post('/sync/push', writeLimiter, async (c) => {
    const user = c.get('user');
    const parsed = await parseBody(c, syncPushSchema);
    if (!parsed.ok) return parsed.response;

    const { results, touchedItems } = await deps.data.scoped(user.id).pushMutations(parsed.data.mutations);
    for (const item of touchedItems) {
      scheduleEmbedding(user.id, item);
    }
    return c.json({ results });
  });

  // Sync v2 Incremental Pull with tombstones, 5s overlap & opportunistic embedding retry (S-01 / E-02)
  app.get('/sync/pull', async (c) => {
    const user = c.get('user');
    const parsed = syncPullQuerySchema.safeParse({
      cursor: c.req.query('cursor') || undefined,
      overlap: c.req.query('overlap'),
      limit: c.req.query('limit'),
    });
    if (!parsed.success) {
      return apiError(c, 400, 'VALIDATION_ERROR', 'Invalid sync pull query parameters.');
    }

    const res = await deps.data.scoped(user.id).pullChanges({
      cursor: parsed.data.cursor,
      overlapSeconds: parsed.data.overlap,
      limit: parsed.data.limit,
    });

    schedulePendingRetries(user.id);
    return c.json(res);
  });

  app.get('/items/:id/related', searchLimiter, async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    if (!isUuid(id)) {
      return apiError(c, 400, 'INVALID_ID', 'Invalid item id.');
    }
    const related = await deps.data.scoped(user.id).getRelatedItems(id, 5);
    return c.json({ items: related });
  });

  app.get('/search', searchLimiter, async (c) => {
    const user = c.get('user');
    const parsed = searchQuerySchema.safeParse({
      q: c.req.query('q') ?? '',
      tag: c.req.query('tag') || undefined,
      limit: c.req.query('limit'),
    });
    if (!parsed.success) {
      return apiError(c, 400, 'VALIDATION_ERROR', 'Invalid search parameters.');
    }

    let queryEmbedding: number[] | null = null;
    let semanticDegraded = false;
    if (parsed.data.q.length > 0) {
      try {
        queryEmbedding = await deps.embedder.embedText(parsed.data.q, 'RETRIEVAL_QUERY');
        if (!queryEmbedding) semanticDegraded = true;
      } catch {
        semanticDegraded = true;
      }
    }

    const results = await deps.data.scoped(user.id).hybridSearchItems({
      query: parsed.data.q,
      queryEmbedding,
      tag: parsed.data.tag,
      limit: parsed.data.limit,
    });

    return c.json({
      items: results,
      mode: queryEmbedding ? 'hybrid' : 'keyword_fallback',
      semanticDegraded,
    });
  });

  app.get('/review/due', async (c) => {
    const user = c.get('user');
    const items = await deps.data.scoped(user.id).listDueReviewItems(25);
    return c.json({ items });
  });

  app.post('/review/:id', writeLimiter, async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    if (!isUuid(id)) {
      return apiError(c, 400, 'INVALID_ID', 'Invalid item id.');
    }

    const parsed = await parseBody(c, submitReviewSchema);
    if (!parsed.ok) return parsed.response;

    const updated = await deps.data.scoped(user.id).submitReview({
      itemId: id,
      quality: parsed.data.quality,
      idempotencyKey: parsed.data.idempotencyKey,
      reviewedAt: parsed.data.reviewedAt,
      scheduler: parsed.data.scheduler,
    });

    if (!updated) {
      return apiError(c, 404, 'NOT_FOUND', 'Item not found for review.');
    }
    return c.json({ item: updated });
  });

  app.get('/tracker/stats', async (c) => {
    const user = c.get('user');
    const tz = c.req.query('tz');
    const stats = await deps.data.scoped(user.id).getTrackerStats(tz);
    return c.json({ stats });
  });

  app.get('/export', exportLimiter, async (c) => {
    const user = c.get('user');
    const parsed = exportQuerySchema.safeParse({ format: c.req.query('format') });
    if (!parsed.success) {
      return apiError(c, 400, 'VALIDATION_ERROR', 'Invalid export format.');
    }

    const { items } = await deps.data.scoped(user.id).listItems({ limit: 200 });
    const stamp = new Date().toISOString().slice(0, 10);

    if (parsed.data.format === 'markdown') {
      const md = formatMarkdownExport(items);
      c.header('Content-Type', 'text/markdown; charset=utf-8');
      c.header('Content-Disposition', `attachment; filename="recallstack-${stamp}.md"`);
      return c.body(md);
    }

    const payload = JSON.stringify(
      { exportedAt: new Date().toISOString(), count: items.length, items },
      null,
      2,
    );
    c.header('Content-Type', 'application/json; charset=utf-8');
    c.header('Content-Disposition', `attachment; filename="recallstack-${stamp}.json"`);
    return c.body(payload);
  });

  // Account hard deletion endpoint (SEC-03)
  app.delete('/account', writeLimiter, async (c) => {
    const user = c.get('user');
    await deps.data.scoped(user.id).hardDeleteAccount();
    return c.json({ deleted: true });
  });

  // Bounded client-error collector stored in Postgres and pruned > 7 days (O-02 / §6.8)
  app.post('/log', logLimiter, async (c) => {
    const user = c.get('user');
    const parsed = await parseBody(c, clientErrorLogSchema);
    if (!parsed.ok) return parsed.response;

    await deps.data.logClientError({
      userId: user.id,
      route: parsed.data.route,
      message: parsed.data.message,
      stack: parsed.data.stack,
      clientVersion: parsed.data.clientVersion,
    });
    return c.json({ logged: true }, 202);
  });

  return app;
}

export type AppType = ReturnType<typeof createApp>;
