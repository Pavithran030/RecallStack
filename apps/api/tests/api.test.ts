import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { createPostgresDataAccess, type RecallDataAccess } from '../src/repository.js';
import { createApp, type AuthUser } from '../src/app.js';
import { buildItemEmbeddingText, computeContentHash, type Embedder } from '../src/embeddings.js';
import { items as itemsTable, schema, user as usersTable } from '@recallstack/db';
import type { RecallDb } from '@recallstack/db';
import { uuidv7 } from '@recallstack/shared';
import { and, eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { describe, expect, it, vi } from 'vitest';

const __dirname = dirname(fileURLToPath(import.meta.url));
const TRUSTED_ORIGIN = 'https://app.recallstack.test';

const USERS: Record<'alice' | 'bob', AuthUser> = {
  alice: { id: 'u-alice', email: 'alice@recallstack.test', name: 'Alice' },
  bob: { id: 'u-bob', email: 'bob@recallstack.test', name: 'Bob' },
};

async function createPgliteRecallDb() {
  const pg = new PGlite({ extensions: { pg_trgm } });
  await pg.exec('CREATE EXTENSION IF NOT EXISTS pg_trgm;');

  const migrationFiles = [
    '../../../packages/db/drizzle/0000_great_lionheart.sql',
    '../../../packages/db/drizzle/0001_dazzling_corsair.sql',
    '../../../packages/db/drizzle/0002_triggers_trgm_and_rpcs.sql',
    '../../../packages/db/drizzle/0003_jittery_james_howlett.sql',
  ];

  for (const rel of migrationFiles) {
    const raw = readFileSync(resolve(__dirname, rel), 'utf8')
      .replace(/halfvec\(768\)/g, 'text')
      .replace(/DROP INDEX "items_embedding_hnsw_idx";/g, '')
      .replace(/CREATE INDEX[^\n;]*USING hnsw[^;]*;/gi, '');
    const statements = raw
      .split('--> statement-breakpoint')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of statements) {
      await pg.exec(stmt);
    }
  }

  const db = drizzle(pg, { schema }) as unknown as RecallDb;
  await db.insert(usersTable).values([
    { id: USERS.alice.id, name: USERS.alice.name, email: USERS.alice.email },
    { id: USERS.bob.id, name: USERS.bob.name, email: USERS.bob.email },
  ]);

  return { pg, db };
}

interface TestHarnessOptions {
  allowPublicSignup?: boolean;
  inviteCode?: string;
  minSyncProtocol?: number;
  dailyEmbeddingLimit?: number;
  androidPackageName?: string;
  androidSha256Fingerprints?: string[];
  embedder?: Embedder;
  pingImpl?: () => Promise<boolean>;
  searchVectorFallback?: boolean;
}

async function createTestHarness(opts: TestHarnessOptions = {}) {
  const { pg, db } = await createPgliteRecallDb();
  const baseData = createPostgresDataAccess(db);
  const pendingTasks: Promise<unknown>[] = [];

  const flushBackgroundTasks = async () => {
    while (pendingTasks.length > 0) {
      const batch = pendingTasks.splice(0, pendingTasks.length);
      await Promise.allSettled(batch);
    }
  };

  // Wrap Postgres access only where PGlite lacks pgvector::halfvec casts
  const data: RecallDataAccess = {
    ping: opts.pingImpl ?? (() => baseData.ping()),
    checkRateLimit: (params) => baseData.checkRateLimit(params),
    logClientError: (entry) => baseData.logClientError(entry),
    scoped: (userId) => {
      const inner = baseData.scoped(userId);
      return {
        ...inner,
        async updateItemEmbedding(itemId, expectedContentHash, result) {
          if (result.status === 'ready') {
            const updated = await db
              .update(itemsTable)
              .set({
                embeddingStatus: 'ready',
                embeddingError: null,
                embeddingModel: result.model,
                embeddingAttempts: 0,
              })
              .where(
                and(
                  eq(itemsTable.id, itemId),
                  eq(itemsTable.userId, userId),
                  sql`deleted_at IS NULL`,
                  eq(itemsTable.embeddingContentHash, expectedContentHash),
                ),
              )
              .returning({ id: itemsTable.id });
            if (updated.length > 0) {
              await db.execute(
                sql`UPDATE items SET embedding = ${JSON.stringify(result.embedding)} WHERE id = ${itemId}::uuid`,
              );
            }
            return updated.length > 0;
          }
          return inner.updateItemEmbedding(itemId, expectedContentHash, result);
        },
        async hybridSearchItems(params) {
          if (opts.searchVectorFallback && params.queryEmbedding) {
            return inner.hybridSearchItems({ ...params, queryEmbedding: undefined });
          }
          return inner.hybridSearchItems(params);
        },
      };
    },
  };

  const authHandler = vi.fn(async (req: Request) => {
    const url = new URL(req.url);
    return new Response(JSON.stringify({ ok: true, path: url.pathname }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });

  const embedder: Embedder = opts.embedder ?? {
    model: 'gemini-embedding-001',
    async embedText() {
      return null;
    },
  };

  const app = createApp({
    data,
    embedder,
    trustedOrigins: [TRUSTED_ORIGIN],
    allowPublicSignup: opts.allowPublicSignup,
    inviteCode: opts.inviteCode,
    minSyncProtocol: opts.minSyncProtocol ?? 2,
    dailyEmbeddingLimit: opts.dailyEmbeddingLimit ?? 500,
    androidPackageName: opts.androidPackageName,
    androidSha256Fingerprints: opts.androidSha256Fingerprints,
    waitUntil: (promise) => {
      pendingTasks.push(promise);
    },
    authHandler,
    getSession: async (headers) => {
      const authz = headers.get('authorization');
      if (authz?.startsWith('Bearer ')) {
        const key = authz.slice('Bearer '.length).trim();
        if (key === 'alice' || key === 'bob') return { user: USERS[key] };
        return null;
      }
      const cookie = headers.get('cookie') ?? '';
      const match = /session=([a-z]+)/.exec(cookie);
      if (match?.[1] === 'alice' || match?.[1] === 'bob') {
        return { user: USERS[match[1]] };
      }
      return null;
    },
  });

  return {
    app,
    pg,
    db,
    authHandler,
    flushBackgroundTasks,
    async request(
      path: string,
      init: Omit<RequestInit, 'mode'> & {
        authMode?: 'cookie' | 'bearer';
        actor?: 'alice' | 'bob';
        origin?: string | null;
      } = {},
    ) {
      const headers = new Headers(init.headers);
      const actor = init.actor ?? 'alice';
      const authMode = init.authMode ?? 'cookie';

      if (authMode === 'bearer') {
        headers.set('Authorization', `Bearer ${actor}`);
      } else {
        headers.set('Cookie', `session=${actor}`);
        if (init.origin !== null) {
          headers.set('Origin', init.origin ?? TRUSTED_ORIGIN);
        }
      }

      if (init.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const fetchInit: RequestInit = { ...init };
      delete (fetchInit as Record<string, unknown>).authMode;
      delete (fetchInit as Record<string, unknown>).actor;
      delete (fetchInit as Record<string, unknown>).origin;
      return app.request(`http://api.recallstack.test${path}`, {
        ...fetchInit,
        headers,
      });
    },
    close: () => pg.close(),
  };
}

describe('RecallStack API security & resilience contracts', () => {
  it('O-01: GET /api/health avoids DB calls while ?deep=1 checks Postgres and handles failures/rate limits', async () => {
    let pingCalls = 0;
    let shouldFail = false;
    const h = await createTestHarness({
      pingImpl: async () => {
        pingCalls += 1;
        if (shouldFail) throw new Error('Neon unreachable');
        return true;
      },
    });

    const quickRes = await h.app.request('http://api.recallstack.test/api/health');
    expect(quickRes.status).toBe(200);
    expect(pingCalls).toBe(0);
    const quickBody = (await quickRes.json()) as { status: string; protocol: number };
    expect(quickBody.status).toBe('ok');
    expect(quickBody.protocol).toBe(2);

    const deepRes = await h.app.request('http://api.recallstack.test/api/health?deep=1');
    expect(deepRes.status).toBe(200);
    expect(pingCalls).toBe(1);
    const deepBody = (await deepRes.json()) as { status: string; dbLatencyMs: number };
    expect(typeof deepBody.dbLatencyMs).toBe('number');

    shouldFail = true;
    const failRes = await h.app.request('http://api.recallstack.test/api/health?deep=1');
    expect(failRes.status).toBe(503);

    // Exhaust 10/min rate limit on ?deep=1
    shouldFail = false;
    for (let i = 0; i < 8; i += 1) {
      await h.app.request('http://api.recallstack.test/api/health?deep=1');
    }
    const throttled = await h.app.request('http://api.recallstack.test/api/health?deep=1');
    expect(throttled.status).toBe(429);
    expect(throttled.headers.get('retry-after')).toBe('60');

    await h.close();
  });

  it('SEC-01: invite-only signup blocks uninvited registrations and forwards matching invite codes', async () => {
    const hDisabled = await createTestHarness({ allowPublicSignup: false });
    const blocked = await hDisabled.app.request('http://api.recallstack.test/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: TRUSTED_ORIGIN },
      body: JSON.stringify({ email: 'new@example.com', password: 'password123', name: 'New' }),
    });
    expect(blocked.status).toBe(403);
    expect(((await blocked.json()) as { error: { code: string } }).error.code).toBe('SIGNUP_DISABLED');
    expect(hDisabled.authHandler).not.toHaveBeenCalled();
    await hDisabled.close();

    const hInvite = await createTestHarness({ allowPublicSignup: false, inviteCode: 'recall-secret-2026' });
    const badInvite = await hInvite.app.request('http://api.recallstack.test/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: TRUSTED_ORIGIN, 'x-invite-code': 'wrong' },
      body: JSON.stringify({ email: 'new@example.com', password: 'password123', name: 'New' }),
    });
    expect(badInvite.status).toBe(403);
    expect(((await badInvite.json()) as { error: { code: string } }).error.code).toBe('INVITE_REQUIRED');

    const goodInvite = await hInvite.app.request('http://api.recallstack.test/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: TRUSTED_ORIGIN },
      body: JSON.stringify({
        email: 'new@example.com',
        password: 'password123',
        name: 'New',
        inviteCode: 'recall-secret-2026',
      }),
    });
    expect(goodInvite.status).toBe(200);
    expect(hInvite.authHandler).toHaveBeenCalledTimes(1);
    await hInvite.close();

    // Open email signup when public access enabled; explicit termsAccepted=false rejected cleanly
    const hPublic = await createTestHarness({ allowPublicSignup: true });
    const rejectedConsent = await hPublic.app.request('http://api.recallstack.test/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: TRUSTED_ORIGIN },
      body: JSON.stringify({
        email: 'consent@example.com',
        password: 'password123',
        name: 'Consent Check',
        termsAccepted: false,
      }),
    });
    expect(rejectedConsent.status).toBe(400);
    expect(((await rejectedConsent.json()) as { error: { code: string } }).error.code).toBe(
      'LEGAL_CONSENT_REQUIRED',
    );

    const openOk = await hPublic.app.request('http://api.recallstack.test/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: TRUSTED_ORIGIN },
      body: JSON.stringify({
        email: 'open@example.com',
        password: 'password123',
        name: 'Open User',
        termsAccepted: true,
      }),
    });
    expect(openOk.status).toBe(200);
    await hPublic.close();
  }, 20_000);

  it('serves public legal documents and Digital Asset Links verification manifest', async () => {
    const h = await createTestHarness({
      androidPackageName: 'dev.recallstack.app',
      androidSha256Fingerprints: ['AA:BB:CC:DD'],
    });

    const legalRes = await h.app.request('http://api.recallstack.test/api/legal');
    expect(legalRes.status).toBe(200);
    const legalBody = (await legalRes.json()) as {
      version: string;
      termsOfService: { sections: unknown[] };
      privacyPolicy: { sections: unknown[] };
      apkVerificationNotice: { sections: unknown[] };
    };
    expect(legalBody.version).toBeTruthy();
    expect(legalBody.termsOfService.sections.length).toBeGreaterThanOrEqual(3);
    expect(legalBody.privacyPolicy.sections.length).toBeGreaterThanOrEqual(3);
    expect(legalBody.apkVerificationNotice.sections.length).toBeGreaterThanOrEqual(1);

    const assetRes = await h.app.request('http://api.recallstack.test/api/well-known/assetlinks.json');
    expect(assetRes.status).toBe(200);
    const assetBody = (await assetRes.json()) as Array<{
      target: { package_name: string; sha256_cert_fingerprints: string[] };
    }>;
    expect(assetBody).toHaveLength(1);
    expect(assetBody[0]?.target.package_name).toBe('dev.recallstack.app');
    expect(assetBody[0]?.target.sha256_cert_fingerprints).toEqual(['AA:BB:CC:DD']);
    await h.close();
  }, 20_000);

  it('SEC-04 & X-02 & SEC-06: enforces Origin CSRF check, 426 protocol skew, and 256 KB body caps', async () => {
    const h = await createTestHarness({ minSyncProtocol: 2 });

    // Missing Origin on cookie mutation -> 403
    const noOrigin = await h.request('/api/items', {
      method: 'POST',
      origin: null,
      body: JSON.stringify({ type: 'hint', title: 'Test', content: 'Body' }),
    });
    expect(noOrigin.status).toBe(403);
    expect(((await noOrigin.json()) as { error: { code: string } }).error.code).toBe('CSRF_ORIGIN_DENIED');

    // Untrusted Origin -> 403
    const evilOrigin = await h.request('/api/items', {
      method: 'POST',
      origin: 'https://evil.example',
      body: JSON.stringify({ type: 'hint', title: 'Test', content: 'Body' }),
    });
    expect(evilOrigin.status).toBe(403);

    // Unauthenticated -> 401
    const unauth = await h.app.request('http://api.recallstack.test/api/items');
    expect(unauth.status).toBe(401);

    // Outdated sync protocol -> 426
    const oldProto = await h.request('/api/sync/pull', {
      headers: { 'X-Sync-Protocol': '1' },
    });
    expect(oldProto.status).toBe(426);
    const oldBody = (await oldProto.json()) as { error: { code: string; minProtocol: number } };
    expect(oldBody.error.code).toBe('UPGRADE_REQUIRED');
    expect(oldBody.error.minProtocol).toBe(2);

    // Oversized body > 256 KB -> 413
    const huge = 'x'.repeat(270 * 1024);
    const tooBig = await h.request('/api/items', {
      method: 'POST',
      body: JSON.stringify({ type: 'note', title: 'Huge', content: huge }),
    });
    expect(tooBig.status).toBe(413);

    await h.close();
  });

  it('SEC-10, E-03, SEC-01(budget), E-02: secret scan, private skip, hash-guard, daily budget, and pull retry', async () => {
    let resolveDelayedEmbed: ((vec: number[]) => void) | null = null;
    const embedCalls: Array<{ text: string; taskType?: string; title?: string }> = [];

    const h = await createTestHarness({
      dailyEmbeddingLimit: 4,
      embedder: {
        model: 'gemini-embedding-001',
        async embedText(text, taskType, title) {
          embedCalls.push({ text, taskType, title });
          if (text.includes('TRIGGER_RACE')) {
            return await new Promise<number[]>((resolve) => {
              resolveDelayedEmbed = resolve;
            });
          }
          if (text.includes('FAIL_FIRST') && embedCalls.filter((c) => c.text.includes('FAIL_FIRST')).length === 1) {
            throw new Error('Gemini 503');
          }
          return [0.6, 0.8, ...new Array<number>(766).fill(0)];
        },
      },
    });

    // 1. Secret detection skips Gemini completely
    const secretId = uuidv7();
    await h.request('/api/items', {
      method: 'POST',
      body: JSON.stringify({
        id: secretId,
        type: 'hint',
        title: 'AWS prod token',
        content: 'Key AKIAIOSFODNN7EXAMPLE here',
      }),
    });
    await h.flushBackgroundTasks();
    expect(embedCalls).toHaveLength(0);
    const secretItemRes = await h.request(`/api/items/${secretId}`);
    const secretItem = ((await secretItemRes.json()) as { item: { embeddingStatus: string; embeddingError: string } }).item;
    expect(secretItem.embeddingStatus).toBe('failed');
    expect(secretItem.embeddingError).toContain('Skipped AI indexing');

    // 2. Private items never sent to Gemini
    await h.request('/api/items', {
      method: 'POST',
      body: JSON.stringify({
        type: 'note',
        title: 'Private journal',
        content: 'Personal private secret notes',
        private: true,
      }),
    });
    await h.flushBackgroundTasks();
    expect(embedCalls).toHaveLength(0);

    // 3. E-03 hash-guard: stale async embed never overwrites newer PATCH edit
    const raceId = uuidv7();
    const createdRace = await h.request('/api/items', {
      method: 'POST',
      body: JSON.stringify({
        id: raceId,
        type: 'hint',
        title: 'TRIGGER_RACE v1',
        content: 'First draft text',
      }),
    });
    expect(createdRace.status).toBe(201);

    // Wait a tick so embedText starts and captures v1 hash
    await new Promise((r) => setTimeout(r, 20));
    expect(resolveDelayedEmbed).not.toBeNull();

    // User immediately edits title before first embed finishes
    const patchedRace = await h.request(`/api/items/${raceId}`, {
      method: 'PATCH',
      body: JSON.stringify({ title: 'Updated v2 safe title', expectedVersion: 1 }),
    });
    expect(patchedRace.status).toBe(200);

    // Resolve the stale v1 embed AFTER v2 update wrote new hash
    resolveDelayedEmbed!([0.1, 0.2, ...new Array<number>(766).fill(0)]);
    await h.flushBackgroundTasks();

    const [rowAfter] = await h.db.select().from(itemsTable).where(eq(itemsTable.id, raceId));
    expect(rowAfter?.title).toBe('Updated v2 safe title');
    expect(rowAfter?.embeddingContentHash).toBe(
      computeContentHash(
        buildItemEmbeddingText({
          title: 'Updated v2 safe title',
          content: 'First draft text',
          tags: [],
        }),
      ),
    );
    expect(rowAfter?.embeddingStatus).toBe('ready');

    // 4. Failed embed marks 'failed', then GET /api/sync/pull retries it opportunistically to 'ready' (E-02)
    const retryId = uuidv7();
    await h.request('/api/items', {
      method: 'POST',
      body: JSON.stringify({
        id: retryId,
        type: 'hint',
        title: 'FAIL_FIRST retryable hint',
        content: 'Will retry cleanly on pull',
      }),
    });
    await h.flushBackgroundTasks();

    const failedBefore = (
      await (await h.request(`/api/items/${retryId}`)).json() as {
        item: { embeddingStatus: string; embeddingError: string };
      }
    ).item;
    expect(failedBefore.embeddingStatus).toBe('failed');
    expect(failedBefore.embeddingError).toBe('Gemini 503');

    await h.request('/api/sync/pull');
    await h.flushBackgroundTasks();

    const retriedAfter = (
      await (await h.request(`/api/items/${retryId}`)).json() as { item: { embeddingStatus: string } }
    ).item;
    expect(retriedAfter.embeddingStatus).toBe('ready');

    // 5. Daily embedding budget exhausted (limit 4 consumed) skips embedder cleanly
    const overBudgetId = uuidv7();
    await h.request('/api/items', {
      method: 'POST',
      body: JSON.stringify({
        id: overBudgetId,
        type: 'hint',
        title: 'Over quota item',
        content: 'Should hit daily quota cleanly',
      }),
    });
    await h.flushBackgroundTasks();
    const overBudgetItem = (
      await (await h.request(`/api/items/${overBudgetId}`)).json() as { item: { embeddingError: string } }
    ).item;
    expect(overBudgetItem.embeddingError).toBe('Daily AI embedding quota reached');

    await h.close();
  });

  it('O-02 & search semanticDegraded: accepts /api/log cleanly and signals semanticDegraded when embeddings throw', async () => {
    const h = await createTestHarness({
      embedder: {
        model: 'gemini-embedding-001',
        async embedText() {
          throw new Error('Provider timeout');
        },
      },
    });

    await h.request('/api/items', {
      method: 'POST',
      body: JSON.stringify({
        type: 'hint',
        title: 'Tar gzip extraction',
        content: 'Use tar -xzf archive.tar.gz',
        tags: ['linux'],
      }),
    });
    await h.flushBackgroundTasks();

    const searchRes = await h.request('/api/search?q=tar');
    expect(searchRes.status).toBe(200);
    const searchJson = (await searchRes.json()) as {
      items: Array<{ title: string }>;
      mode: string;
      semanticDegraded: boolean;
    };
    expect(searchJson.mode).toBe('keyword_fallback');
    expect(searchJson.semanticDegraded).toBe(true);
    expect(searchJson.items).toHaveLength(1);

    const logRes = await h.request('/api/log', {
      method: 'POST',
      body: JSON.stringify({
        route: '/vault',
        message: 'Simulated client uncaught error',
        clientVersion: '1.0.0',
      }),
    });
    expect(logRes.status).toBe(202);

    await h.flushBackgroundTasks();
    await h.close();
  });
});

describe.each(['cookie', 'bearer'] as const)('PGlite PostgreSQL parity flow (%s auth)', (authMode) => {
  it('supports Sync v2 push/pull tombstones, conflicts, search, clamped reviews, export, and account deletion', async () => {
    const h = await createTestHarness();
    const itemId = uuidv7();
    const secondId = uuidv7();

    // 1. Sync v2 batch push create (S-01 + S-02b)
    const pushCreate = await h.request('/api/sync/push', {
      authMode,
      method: 'POST',
      body: JSON.stringify({
        mutations: [
          {
            mutationId: 'mut-create-1',
            kind: 'create',
            item: {
              id: itemId,
              type: 'hint',
              title: 'Git soft reset',
              content: 'Move HEAD without touching staged changes',
              codeSnippet: 'git reset --soft HEAD~1',
              language: 'bash',
              tags: ['git'],
              pinned: true,
              collection: 'Engineering',
              template: 'reference',
            },
          },
          {
            mutationId: 'mut-create-2',
            kind: 'create',
            item: {
              id: secondId,
              type: 'note',
              title: 'Postgres vacuum notes',
              content: 'Autovacuum keeps dead tuples bounded',
              tags: ['postgres'],
            },
          },
        ],
      }),
    });
    expect(pushCreate.status).toBe(200);
    const pushBody = (await pushCreate.json()) as {
      results: Array<{ mutationId: string; status: string; item?: { version: number } }>;
    };
    expect(pushBody.results.every((r) => r.status === 'ok')).toBe(true);

    // 2. Bob attempting to claim Alice's UUID gets generic error without revealing Alice's data (S-02b)
    const bobProbe = await h.request('/api/sync/push', {
      authMode,
      actor: 'bob',
      method: 'POST',
      body: JSON.stringify({
        mutations: [
          {
            mutationId: 'mut-bob-probe',
            kind: 'create',
            item: { id: itemId, type: 'hint', title: 'Probe', content: 'Probe' },
          },
        ],
      }),
    });
    expect(bobProbe.status).toBe(200);
    const bobProbeJson = (await bobProbe.json()) as {
      results: Array<{ status: string; code?: string }>;
    };
    expect(bobProbeJson.results[0]?.status).toBe('rejected');
    expect(bobProbeJson.results[0]?.code).toBe('ID_UNAVAILABLE');

    // Bob creates his own item so we can prove DELETE /api/account leaves Bob untouched (SEC-08)
    const bobOwnId = uuidv7();
    await h.request('/api/items', {
      authMode,
      actor: 'bob',
      method: 'POST',
      body: JSON.stringify({
        id: bobOwnId,
        type: 'hint',
        title: 'Bob private shell alias',
        content: 'alias gs="git status"',
      }),
    });

    // 3. PATCH conflict returns 409 + authoritative server object (S-03)
    const stalePatch = await h.request(`/api/items/${itemId}`, {
      authMode,
      method: 'PATCH',
      body: JSON.stringify({ title: 'Wrong version', expectedVersion: 99 }),
    });
    expect(stalePatch.status).toBe(409);
    const conflictJson = (await stalePatch.json()) as {
      error: { code: string };
      server: { title: string; version: number };
    };
    expect(conflictJson.error.code).toBe('VERSION_CONFLICT');
    expect(conflictJson.server.title).toBe('Git soft reset');
    expect(conflictJson.server.version).toBe(1);

    // Valid PATCH advances version to 2
    const goodPatch = await h.request(`/api/items/${itemId}`, {
      authMode,
      method: 'PATCH',
      body: JSON.stringify({ title: 'Git reset HEAD~1 safely', expectedVersion: 1 }),
    });
    expect(goodPatch.status).toBe(200);

    // 4. FTS + pg_trgm search matches technical snippet
    const searchRes = await h.request('/api/search?q=HEAD~1', { authMode });
    expect(searchRes.status).toBe(200);
    const searchBody = (await searchRes.json()) as { items: Array<{ id: string }> };
    expect(searchBody.items[0]?.id).toBe(itemId);

    // 5. Due review & SM-2 review submission with clamped client timestamp (R-02)
    const dueRes = await h.request('/api/review/due', { authMode });
    expect(dueRes.status).toBe(200);
    expect(((await dueRes.json()) as { items: unknown[] }).items.length).toBeGreaterThanOrEqual(2);

    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    const reviewRes = await h.request(`/api/review/${itemId}`, {
      authMode,
      method: 'POST',
      body: JSON.stringify({
        quality: 5,
        idempotencyKey: `review-${authMode}-1`,
        reviewedAt: yesterday,
      }),
    });
    expect(reviewRes.status).toBe(200);
    const reviewedItem = ((await reviewRes.json()) as { item: { masteryLevel: string; version: number } }).item;
    expect(reviewedItem.masteryLevel).toBe('practicing');

    // FSRS-6 server review parity & idempotent replay
    const fsrsReviewRes = await h.request(`/api/review/${itemId}`, {
      authMode,
      method: 'POST',
      body: JSON.stringify({
        quality: 5,
        scheduler: 'fsrs',
        idempotencyKey: `review-fsrs-${authMode}-1`,
      }),
    });
    expect(fsrsReviewRes.status).toBe(200);
    const fsrsItem = ((await fsrsReviewRes.json()) as { item: { version: number; repetitions: number } }).item;
    expect(fsrsItem.version).toBe(reviewedItem.version + 1);
    expect(fsrsItem.repetitions).toBeGreaterThanOrEqual(1);

    const fsrsReplayRes = await h.request(`/api/review/${itemId}`, {
      authMode,
      method: 'POST',
      body: JSON.stringify({
        quality: 5,
        scheduler: 'fsrs',
        idempotencyKey: `review-fsrs-${authMode}-1`,
      }),
    });
    expect(fsrsReplayRes.status).toBe(200);
    const fsrsReplay = ((await fsrsReplayRes.json()) as { item: { version: number } }).item;
    expect(fsrsReplay.version).toBe(fsrsItem.version);

    // Tracker stats reflect review & overdueItems array
    const statsRes = await h.request('/api/tracker/stats?tz=Asia/Kolkata', { authMode });
    expect(statsRes.status).toBe(200);
    const statsJson = (await statsRes.json()) as { stats: { overdueItems: unknown[]; mastery: { total: number } } };
    expect(statsJson.stats.mastery.total).toBe(2);
    expect(Array.isArray(statsJson.stats.overdueItems)).toBe(true);

    // 6. Export Markdown and JSON
    const mdRes = await h.request('/api/export?format=markdown', { authMode });
    expect(mdRes.status).toBe(200);
    expect(await mdRes.text()).toContain('Git reset HEAD~1 safely');

    const jsonRes = await h.request('/api/export?format=json', { authMode });
    expect(jsonRes.status).toBe(200);

    // 7. Delete secondId -> Sync v2 pull exposes wiped tombstone; invalid cursor -> 410
    const delRes = await h.request(`/api/items/${secondId}`, {
      authMode,
      method: 'DELETE',
    });
    expect(delRes.status).toBe(200);

    const pullRes = await h.request('/api/sync/pull?limit=50', { authMode });
    expect(pullRes.status).toBe(200);
    const pullJson = (await pullRes.json()) as {
      changes: Array<{ deleted: boolean; item: { id: string; title: string } }>;
      nextCursor: string;
    };
    const tomb = pullJson.changes.find((c) => c.item.id === secondId);
    expect(tomb?.deleted).toBe(true);
    expect(tomb?.item.title).toBe('');

    const badCursorRes = await h.request('/api/sync/pull?cursor=not-valid-base64', { authMode });
    expect(badCursorRes.status).toBe(410);

    // 8. Account deletion permanently deletes Alice's rows while preserving Bob's rows (SEC-03)
    const delAccount = await h.request('/api/account', { authMode, method: 'DELETE' });
    expect(delAccount.status).toBe(200);

    const aliceRemaining = await h.db.select().from(itemsTable).where(eq(itemsTable.userId, USERS.alice.id));
    expect(aliceRemaining).toHaveLength(0);

    const bobRemaining = await h.db
      .select()
      .from(itemsTable)
      .where(and(eq(itemsTable.userId, USERS.bob.id), eq(itemsTable.id, bobOwnId)));
    expect(bobRemaining).toHaveLength(1);

    await h.flushBackgroundTasks();
    await h.close();
  });
});
