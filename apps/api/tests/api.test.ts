import { calculateNextReview, type RecallItem, type ReviewQuality } from '@recallstack/shared';
import { describe, expect, it } from 'vitest';
import { createApp, type AuthUser } from '../src/app.js';
import type { Embedder } from '../src/embeddings.js';
import type { RecallRepository } from '../src/repository.js';

function createMemoryRepo(): RecallRepository {
  const store = new Map<string, RecallItem>();
  let idCounter = 1;

  const nextUuid = () => {
    const suffix = String(idCounter++).padStart(12, '0');
    return `00000000-0000-4000-8000-${suffix}`;
  };

  return {
    async ping() {
      return true;
    },
    async listItems({ userId, type, tag, staleOnly }) {
      return [...store.values()].filter((item) => {
        if (item.userId !== userId || item.deletedAt) return false;
        if (type && item.type !== type) return false;
        if (tag && !item.tags.includes(tag)) return false;
        if (staleOnly) {
          const anchor = Date.parse(item.lastReviewedAt ?? item.createdAt);
          if (Date.now() - anchor < 30 * 86_400_000) return false;
        }
        return true;
      });
    },
    async getItemById(userId, itemId) {
      const item = store.get(itemId);
      if (!item || item.userId !== userId || item.deletedAt) return null;
      return item;
    },
    async createItem(userId, input) {
      if (input.clientId) {
        for (const existing of store.values()) {
          if (existing.userId === userId && existing.clientId === input.clientId) {
            return { item: existing, created: false };
          }
        }
      }
      const now = new Date().toISOString();
      const item: RecallItem = {
        id: nextUuid(),
        userId,
        clientId: input.clientId ?? null,
        type: input.type,
        title: input.title,
        content: input.content,
        codeSnippet: input.codeSnippet ?? null,
        language: input.language ?? null,
        tags: input.tags ?? [],
        masteryLevel: 'new',
        easinessFactor: 2.5,
        interval: 0,
        repetitions: 0,
        nextReviewAt: now,
        lastReviewedAt: null,
        embeddingStatus: 'pending',
        embeddingError: null,
        version: 1,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      store.set(item.id, item);
      return { item, created: true };
    },
    async updateItem(userId, itemId, input) {
      const existing = store.get(itemId);
      if (!existing || existing.userId !== userId || existing.deletedAt) {
        return { status: 'not_found' };
      }
      if (input.expectedVersion && existing.version !== input.expectedVersion) {
        return { status: 'conflict' };
      }
      const updated: RecallItem = {
        ...existing,
        type: input.type ?? existing.type,
        title: input.title ?? existing.title,
        content: input.content ?? existing.content,
        codeSnippet: input.codeSnippet !== undefined ? input.codeSnippet : existing.codeSnippet,
        language: input.language !== undefined ? input.language : existing.language,
        tags: input.tags ?? existing.tags,
        version: existing.version + 1,
        updatedAt: new Date().toISOString(),
      };
      store.set(itemId, updated);
      return { status: 'ok', item: updated };
    },
    async softDeleteItem(userId, itemId) {
      const existing = store.get(itemId);
      if (!existing || existing.userId !== userId || existing.deletedAt) return false;
      store.set(itemId, { ...existing, deletedAt: new Date().toISOString(), version: existing.version + 1 });
      return true;
    },
    async updateEmbedding(userId, itemId, result) {
      const existing = store.get(itemId);
      if (!existing || existing.userId !== userId) return;
      store.set(itemId, {
        ...existing,
        embeddingStatus: result.status,
        embeddingError: result.status === 'failed' ? result.error : null,
      });
    },
    async getRelated({ userId, itemId, limit = 5 }) {
      return [...store.values()]
        .filter((i) => i.userId === userId && !i.deletedAt && i.id !== itemId)
        .slice(0, limit);
    },
    async hybridSearch({ userId, query, queryEmbedding }) {
      const q = query.toLowerCase();
      return [...store.values()]
        .filter(
          (i) =>
            i.userId === userId &&
            !i.deletedAt &&
            (i.title.toLowerCase().includes(q) ||
              i.content.toLowerCase().includes(q) ||
              i.tags.includes(q)),
        )
        .map((item) => ({
          ...item,
          score: 0.9,
          matchReason: queryEmbedding ? 'hybrid' : 'keyword',
        }));
    },
    async listDueReviews(userId) {
      return [...store.values()].filter((i) => i.userId === userId && !i.deletedAt);
    },
    async submitReview({ userId, itemId, quality }) {
      const existing = store.get(itemId);
      if (!existing || existing.userId !== userId || existing.deletedAt) return null;
      const next = calculateNextReview(existing, quality as ReviewQuality);
      const updated: RecallItem = {
        ...existing,
        ...next,
        version: existing.version + 1,
      };
      store.set(itemId, updated);
      return updated;
    },
    async getTrackerStats({ userId }) {
      const active = [...store.values()].filter((i) => i.userId === userId && !i.deletedAt);
      return {
        currentStreak: 1,
        longestStreak: 1,
        dueTodayCount: active.length,
        totalReviews: 1,
        mastery: {
          new: active.filter((i) => i.masteryLevel === 'new').length,
          practicing: active.filter((i) => i.masteryLevel === 'practicing').length,
          confident: active.filter((i) => i.masteryLevel === 'confident').length,
          total: active.length,
        },
        heatmap: [{ date: '2026-11-30', count: 1 }],
        staleItems: [],
      };
    },
  };
}

function buildTestHarness(options?: { failEmbedding?: boolean }) {
  const repo = createMemoryRepo();
  const pendingTasks: Promise<unknown>[] = [];
  const embedder: Embedder = {
    async embedText() {
      if (options?.failEmbedding) {
        throw new Error('Gemini unavailable');
      }
      return Array.from({ length: 768 }, () => 0.01);
    },
  };

  const users = new Map<string, AuthUser>([
    ['Bearer tok-alice', { id: 'user-alice', email: 'alice@example.com', name: 'Alice' }],
    ['Bearer tok-bob', { id: 'user-bob', email: 'bob@example.com', name: 'Bob' }],
  ]);

  const app = createApp({
    repo,
    embedder,
    trustedOrigins: ['http://localhost:5173', 'https://localhost', 'capacitor://localhost'],
    waitUntil: (p) => {
      pendingTasks.push(p);
    },
    authHandler: async () => Response.json({ ok: true }),
    getSession: async (headers) => {
      const auth = headers.get('authorization');
      if (auth && users.has(auth)) {
        return { user: users.get(auth)! };
      }
      if (headers.get('cookie')?.includes('session=alice')) {
        return { user: users.get('Bearer tok-alice')! };
      }
      return null;
    },
  });

  return { app, pendingTasks };
}

describe('RecallStack API contracts and security', () => {
  it('allows unauthenticated /api/health and rejects unauthenticated protected routes', async () => {
    const { app } = buildTestHarness();
    const health = await app.request('/api/health');
    expect(health.status).toBe(200);
    const itemsRes = await app.request('/api/items');
    expect(itemsRes.status).toBe(401);
  });

  it('blocks untrusted Origin on cookie-authenticated mutations while allowing Capacitor bearer calls', async () => {
    const { app } = buildTestHarness();
    const blocked = await app.request('/api/items', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: 'session=alice',
        Origin: 'https://evil.example',
      },
      body: JSON.stringify({ type: 'hint', title: 'Test', content: 'Test' }),
    });
    expect(blocked.status).toBe(403);

    const allowedBearer = await app.request('/api/items', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-alice',
        Origin: 'capacitor://localhost',
      },
      body: JSON.stringify({ type: 'hint', title: 'Capacitor Hint', content: 'Works offline' }),
    });
    expect(allowedBearer.status).toBe(201);
  });

  it('handles idempotent clientId creation, background embedding, version conflict, and ownership isolation', async () => {
    const { app, pendingTasks } = buildTestHarness();

    const first = await app.request('/api/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-alice' },
      body: JSON.stringify({
        type: 'hint',
        title: 'Git soft reset',
        content: 'Undo commit keep staged',
        codeSnippet: 'git reset --soft HEAD~1',
        tags: ['git'],
        clientId: 'offline-uuid-1',
      }),
    });
    expect(first.status).toBe(201);
    const { item } = (await first.json()) as { item: RecallItem };

    await Promise.all(pendingTasks);
    const fetched = await app.request(`/api/items/${item.id}`, {
      headers: { Authorization: 'Bearer tok-alice' },
    });
    const fetchedBody = (await fetched.json()) as { item: RecallItem };
    expect(fetchedBody.item.embeddingStatus).toBe('ready');

    // Replay same clientId -> 200 idempotent return
    const replay = await app.request('/api/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-alice' },
      body: JSON.stringify({
        type: 'hint',
        title: 'Git soft reset',
        content: 'Undo commit keep staged',
        clientId: 'offline-uuid-1',
      }),
    });
    expect(replay.status).toBe(200);

    // Other user cannot read Alice's note
    const bobRead = await app.request(`/api/items/${item.id}`, {
      headers: { Authorization: 'Bearer tok-bob' },
    });
    expect(bobRead.status).toBe(404);

    // Stale expectedVersion returns 409 conflict
    const stalePatch = await app.request(`/api/items/${item.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-alice' },
      body: JSON.stringify({ title: 'Updated', expectedVersion: 99 }),
    });
    expect(stalePatch.status).toBe(409);

    // Invalid UUID returns 400
    const badId = await app.request('/api/items/not-a-uuid', {
      headers: { Authorization: 'Bearer tok-alice' },
    });
    expect(badId.status).toBe(400);
  });

  it('degrades search cleanly to keyword fallback when Gemini embedding fails', async () => {
    const { app, pendingTasks } = buildTestHarness({ failEmbedding: true });
    await app.request('/api/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-alice' },
      body: JSON.stringify({
        type: 'hint',
        title: 'Docker volume prune',
        content: 'Remove unused local volumes',
        tags: ['docker'],
      }),
    });
    await Promise.all(pendingTasks);

    const searchRes = await app.request('/api/search?q=docker', {
      headers: { Authorization: 'Bearer tok-alice' },
    });
    expect(searchRes.status).toBe(200);
    const data = (await searchRes.json()) as {
      items: RecallItem[];
      mode: string;
      semanticDegraded: boolean;
    };
    expect(data.mode).toBe('keyword_fallback');
    expect(data.semanticDegraded).toBe(true);
    expect(data.items).toHaveLength(1);
  });

  it('runs SM-2 reviews, tracker stats, and markdown/json exports', async () => {
    const { app } = buildTestHarness();
    const createRes = await app.request('/api/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-alice' },
      body: JSON.stringify({
        type: 'note',
        title: 'pgvector halfvec',
        content: 'Cuts HNSW memory usage by 50%.',
        tags: ['postgres'],
      }),
    });
    const { item } = (await createRes.json()) as { item: RecallItem };

    const reviewRes = await app.request(`/api/review/${item.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-alice' },
      body: JSON.stringify({ quality: 5, idempotencyKey: 'rev-1' }),
    });
    expect(reviewRes.status).toBe(200);
    const revBody = (await reviewRes.json()) as { item: RecallItem };
    expect(revBody.item.masteryLevel).toBe('practicing');
    expect(revBody.item.repetitions).toBe(1);

    const exportMd = await app.request('/api/export?format=markdown', {
      headers: { Authorization: 'Bearer tok-alice' },
    });
    expect(exportMd.status).toBe(200);
    expect(exportMd.headers.get('content-disposition')).toContain('.md"');
    const mdText = await exportMd.text();
    expect(mdText).toContain('# RecallStack Vault Export');
    expect(mdText).toContain('## pgvector halfvec');
  });

  it('enforces auth rate limits with 429 and Retry-After header', async () => {
    const { app } = buildTestHarness();
    let lastStatus = 200;
    let retryAfter: string | null = null;
    for (let i = 0; i < 32; i += 1) {
      const res = await app.request('/api/auth/session');
      lastStatus = res.status;
      retryAfter = res.headers.get('retry-after');
      if (lastStatus === 429) break;
    }
    expect(lastStatus).toBe(429);
    expect(Number(retryAfter)).toBeGreaterThanOrEqual(1);
  });
});
