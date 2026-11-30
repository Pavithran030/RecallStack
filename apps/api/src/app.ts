import {
  createItemSchema,
  exportQuerySchema,
  searchQuerySchema,
  submitReviewSchema,
  updateItemSchema,
  type RecallItem,
} from '@recallstack/shared';
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import type { z } from 'zod';
import { buildItemEmbeddingText, type Embedder } from './embeddings.js';
import { createRateLimiter } from './rate-limit.js';
import type { RecallRepository } from './repository.js';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

export interface ApiDeps {
  repo: RecallRepository;
  embedder: Embedder;
  trustedOrigins: string[];
  waitUntil: (promise: Promise<unknown>) => void;
  authHandler: (req: Request) => Promise<Response>;
  getSession: (headers: Headers) => Promise<{ user: AuthUser } | null>;
}

type Variables = {
  user: AuthUser;
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(id: string): boolean {
  return UUID_REGEX.test(id);
}

async function parseBody<T>(
  c: Context,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return {
      ok: false,
      response: c.json({ error: 'Invalid JSON request body.', code: 'INVALID_JSON' }, 400),
    };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      ok: false,
      response: c.json(
        {
          error: firstIssue ? `${firstIssue.path.join('.') || 'body'}: ${firstIssue.message}` : 'Validation failed',
          code: 'VALIDATION_ERROR',
        },
        400,
      ),
    };
  }

  return { ok: true, data: parsed.data };
}

/**
 * Format user's vault items into a deterministic, portable Markdown knowledge archive.
 */
export function formatMarkdownExport(items: readonly RecallItem[]): string {
  const header = [
    '# RecallStack Vault Export',
    `Generated: ${new Date().toISOString()}`,
    `Items: ${items.length}`,
    '',
  ].join('\n');

  const sections = items.map((item) => {
    const tagList = item.tags.length > 0 ? item.tags.map((t) => `#${t}`).join(' ') : '_untagged_';
    const parts = [
      `## ${item.title}`,
      `- Type: ${item.type} | Mastery: ${item.masteryLevel} | Tags: ${tagList}`,
      `- Updated: ${item.updatedAt}`,
      '',
      item.content,
    ];
    if (item.codeSnippet) {
      parts.push('', `\`\`\`${item.language ?? ''}`, item.codeSnippet, '```');
    }
    return parts.join('\n');
  });

  return [header, ...sections].join('\n\n---\n\n');
}

/**
 * Construct the Hono API router cleanly decoupled from runtime host for serverless & Vitest testing.
 */
export function createApp(deps: ApiDeps) {
  const app = new Hono<{ Variables: Variables }>().basePath('/api');

  app.onError((err, c) => {
    console.error('[RecallStack API Error]', err);
    return c.json({ error: 'Internal server error.', code: 'INTERNAL_ERROR' }, 500);
  });

  app.use(
    '*',
    cors({
      origin: (origin) => {
        if (!origin) return deps.trustedOrigins[0] ?? '*';
        return deps.trustedOrigins.includes(origin) ? origin : '';
      },
      allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization', 'X-Idempotency-Key'],
      exposeHeaders: ['set-auth-token', 'Content-Disposition'],
      credentials: true,
    }),
  );

  // Auth routes powered by Better Auth (cookie sessions on Web + Bearer tokens on Android)
  app.use('/auth/*', createRateLimiter({ maxRequests: 30, windowMs: 60_000, keyPrefix: 'auth' }));
  app.on(['GET', 'POST', 'OPTIONS'], '/auth/*', (c) => deps.authHandler(c.req.raw));

  // Unauthenticated readiness health probe
  app.get('/health', async (c) => {
    const start = Date.now();
    try {
      await deps.repo.ping();
      return c.json({
        status: 'ok',
        dbLatencyMs: Date.now() - start,
        timestamp: new Date().toISOString(),
      });
    } catch {
      return c.json({ status: 'degraded', code: 'DB_UNAVAILABLE' }, 503);
    }
  });

  // Require authenticated user & verify Origin for cookie-based mutations
  app.use('*', async (c, next) => {
    const path = c.req.path;
    if (path === '/api/health' || path.startsWith('/api/auth/')) {
      await next();
      return;
    }

    const method = c.req.method;
    const hasBearer = Boolean(c.req.header('authorization')?.startsWith('Bearer '));
    const origin = c.req.header('origin');
    if (
      !hasBearer &&
      (method === 'POST' || method === 'PATCH' || method === 'DELETE') &&
      origin &&
      !deps.trustedOrigins.includes(origin)
    ) {
      return c.json({ error: 'Untrusted request origin.', code: 'CSRF_ORIGIN_DENIED' }, 403);
    }

    const session = await deps.getSession(c.req.raw.headers);
    if (!session?.user) {
      return c.json({ error: 'Authentication required.', code: 'UNAUTHORIZED' }, 401);
    }

    c.set('user', session.user);
    await next();
  });

  const scheduleEmbedding = (userId: string, item: RecallItem) => {
    const text = buildItemEmbeddingText(item);
    const task = (async () => {
      try {
        const vector = await deps.embedder.embedText(text);
        if (vector) {
          await deps.repo.updateEmbedding(userId, item.id, { status: 'ready', embedding: vector });
        } else {
          await deps.repo.updateEmbedding(userId, item.id, {
            status: 'failed',
            error: 'Embedding provider returned null or key not configured.',
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Embedding generation failed';
        await deps.repo.updateEmbedding(userId, item.id, { status: 'failed', error: msg });
      }
    })();

    deps.waitUntil(task);
  };

  // List vault items
  app.get('/items', async (c) => {
    const user = c.get('user');
    const typeParam = c.req.query('type');
    const type = typeParam === 'hint' || typeParam === 'note' ? typeParam : undefined;
    const tag = c.req.query('tag')?.trim() || undefined;
    const staleOnly = c.req.query('stale') === 'true';
    const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') ?? 50) || 50));
    const offset = Math.max(0, Number(c.req.query('offset') ?? 0) || 0);

    const rows = await deps.repo.listItems({
      userId: user.id,
      type,
      tag,
      staleOnly,
      limit,
      offset,
    });
    return c.json({ items: rows });
  });

  // Create item with offline clientId idempotency + async background Gemini embedding
  app.post('/items', async (c) => {
    const user = c.get('user');
    const parsed = await parseBody(c, createItemSchema);
    if (!parsed.ok) return parsed.response;

    const { item, created } = await deps.repo.createItem(user.id, parsed.data);
    if (created) {
      scheduleEmbedding(user.id, item);
    }

    return c.json({ item, created }, created ? 201 : 200);
  });

  // Get single item
  app.get('/items/:id', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    if (!isValidUuid(id)) {
      return c.json({ error: 'Invalid item id.', code: 'INVALID_ID' }, 400);
    }

    const item = await deps.repo.getItemById(user.id, id);
    if (!item) {
      return c.json({ error: 'Item not found.', code: 'NOT_FOUND' }, 404);
    }
    return c.json({ item });
  });

  // Update item with optional optimistic version check + re-index embedding on content edits
  app.patch('/items/:id', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    if (!isValidUuid(id)) {
      return c.json({ error: 'Invalid item id.', code: 'INVALID_ID' }, 400);
    }

    const parsed = await parseBody(c, updateItemSchema);
    if (!parsed.ok) return parsed.response;

    const updated = await deps.repo.updateItem(user.id, id, parsed.data);
    if (updated.status === 'not_found') {
      return c.json({ error: 'Item not found.', code: 'NOT_FOUND' }, 404);
    }
    if (updated.status === 'conflict') {
      return c.json(
        { error: 'Item has newer server modifications.', code: 'VERSION_CONFLICT' },
        409,
      );
    }

    if (
      parsed.data.title !== undefined ||
      parsed.data.content !== undefined ||
      parsed.data.codeSnippet !== undefined ||
      parsed.data.tags !== undefined
    ) {
      scheduleEmbedding(user.id, updated.item);
    }

    return c.json({ item: updated.item });
  });

  // Soft-delete item
  app.delete('/items/:id', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    if (!isValidUuid(id)) {
      return c.json({ error: 'Invalid item id.', code: 'INVALID_ID' }, 400);
    }

    const deleted = await deps.repo.softDeleteItem(user.id, id);
    if (!deleted) {
      return c.json({ error: 'Item not found.', code: 'NOT_FOUND' }, 404);
    }
    return c.json({ deleted: true, id });
  });

  // Top-5 semantically related notes & hints
  app.get('/items/:id/related', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    if (!isValidUuid(id)) {
      return c.json({ error: 'Invalid item id.', code: 'INVALID_ID' }, 400);
    }

    const related = await deps.repo.getRelated({ userId: user.id, itemId: id, limit: 5 });
    return c.json({ items: related });
  });

  // Hybrid search (FTS + trigram + pgvector cosine with RRF) + graceful FTS fallback
  app.get(
    '/search',
    createRateLimiter({ maxRequests: 60, windowMs: 60_000, keyPrefix: 'search' }),
    async (c) => {
      const user = c.get('user');
      const parsed = searchQuerySchema.safeParse({
        q: c.req.query('q') ?? '',
        tag: c.req.query('tag') || undefined,
        limit: c.req.query('limit'),
        offset: c.req.query('offset'),
      });
      if (!parsed.success) {
        return c.json({ error: 'Invalid search parameters.', code: 'VALIDATION_ERROR' }, 400);
      }

      let queryEmbedding: number[] | null = null;
      let semanticDegraded = false;
      if (parsed.data.q.length > 0) {
        try {
          queryEmbedding = await deps.embedder.embedText(parsed.data.q);
          if (!queryEmbedding) semanticDegraded = true;
        } catch {
          semanticDegraded = true;
        }
      }

      const results = await deps.repo.hybridSearch({
        userId: user.id,
        query: parsed.data.q,
        queryEmbedding,
        tag: parsed.data.tag,
        limit: parsed.data.limit,
        offset: parsed.data.offset,
      });

      return c.json({
        items: results,
        mode: queryEmbedding ? 'hybrid' : 'keyword_fallback',
        semanticDegraded,
      });
    },
  );

  // Daily Review queue
  app.get('/review/due', async (c) => {
    const user = c.get('user');
    const items = await deps.repo.listDueReviews(user.id, 25);
    return c.json({ items });
  });

  // Atomic idempotent SM-2 review submission
  app.post('/review/:id', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    if (!isValidUuid(id)) {
      return c.json({ error: 'Invalid item id.', code: 'INVALID_ID' }, 400);
    }

    const parsed = await parseBody(c, submitReviewSchema);
    if (!parsed.ok) return parsed.response;

    const updated = await deps.repo.submitReview({
      userId: user.id,
      itemId: id,
      quality: parsed.data.quality,
      idempotencyKey: parsed.data.idempotencyKey,
    });

    if (!updated) {
      return c.json({ error: 'Item not found for review.', code: 'NOT_FOUND' }, 404);
    }

    return c.json({ item: updated });
  });

  // 365-day learning tracker & stale topics
  app.get('/tracker/stats', async (c) => {
    const user = c.get('user');
    const tz = c.req.query('tz');
    const stats = await deps.repo.getTrackerStats({ userId: user.id, timezone: tz });
    return c.json({ stats });
  });

  // Vault export (JSON snapshot or Markdown knowledge bundle)
  app.get('/export', async (c) => {
    const user = c.get('user');
    const parsed = exportQuerySchema.safeParse({ format: c.req.query('format') });
    if (!parsed.success) {
      return c.json({ error: 'Invalid export format.', code: 'VALIDATION_ERROR' }, 400);
    }

    const rows = await deps.repo.listItems({ userId: user.id, limit: 1000, offset: 0 });
    const stamp = new Date().toISOString().slice(0, 10);

    if (parsed.data.format === 'markdown') {
      const md = formatMarkdownExport(rows);
      c.header('Content-Type', 'text/markdown; charset=utf-8');
      c.header('Content-Disposition', `attachment; filename="recallstack-${stamp}.md"`);
      return c.body(md);
    }

    const payload = JSON.stringify(
      { exportedAt: new Date().toISOString(), count: rows.length, items: rows },
      null,
      2,
    );
    c.header('Content-Type', 'application/json; charset=utf-8');
    c.header('Content-Disposition', `attachment; filename="recallstack-${stamp}.json"`);
    return c.body(payload);
  });

  return app;
}

export type AppType = ReturnType<typeof createApp>;
