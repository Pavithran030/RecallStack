import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { uuidv7 } from '@recallstack/shared';
import { drizzle } from 'drizzle-orm/pglite';
import { describe, expect, it } from 'vitest';
import {
  checkAndIncrementRateLimit,
  computeStreaksFromHeatmap,
  createScopedRepository,
  decodeCursor,
  formatVectorLiteral,
  IdCollisionError,
  normalizeTimezone,
  recordClientError,
  toRecallItem,
} from '../src/index.js';
import type { RecallDb } from '../src/client.js';
import { schema, user as usersTable } from '../src/schema.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Boot an in-memory WASM Postgres instance and apply all ordered Drizzle SQL files cleanly.
 * Note: PGlite bundles pg_trgm natively; halfvec(768)/hnsw DDL is mapped to text in WASM tests
 * while Neon executes native pgvector DDL unchanged.
 */
async function createPgliteRecallDb() {
  const pg = new PGlite({ extensions: { pg_trgm } });
  await pg.exec('CREATE EXTENSION IF NOT EXISTS pg_trgm;');

  const files = [
    '../drizzle/0000_great_lionheart.sql',
    '../drizzle/0001_dazzling_corsair.sql',
    '../drizzle/0002_triggers_trgm_and_rpcs.sql',
    '../drizzle/0003_jittery_james_howlett.sql',
  ];

  for (const rel of files) {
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

  return { pg, db: drizzle(pg, { schema }) as unknown as RecallDb };
}

describe('database pure helpers', () => {
  it('formats embedding vectors to fixed-precision pgvector literal', () => {
    expect(formatVectorLiteral([0.12345678, -0.5, Number.NaN])).toBe('[0.123457,-0.5,0]');
  });

  it('validates IANA timezones and falls back to UTC on invalid strings', () => {
    expect(normalizeTimezone('Asia/Kolkata')).toBe('Asia/Kolkata');
    expect(normalizeTimezone('Mars/Olympus; DROP TABLE items;')).toBe('UTC');
    expect(normalizeTimezone(undefined)).toBe('UTC');
  });

  it('computes current and longest streaks accurately across a heatmap', () => {
    const days = [
      { date: '2026-11-24', count: 2 },
      { date: '2026-11-25', count: 3 },
      { date: '2026-11-26', count: 1 },
      { date: '2026-11-27', count: 0 },
      { date: '2026-11-28', count: 4 },
      { date: '2026-11-29', count: 2 },
      { date: '2026-11-30', count: 0 },
    ];
    const stats = computeStreaksFromHeatmap(days);
    expect(stats.longestStreak).toBe(3);
    expect(stats.currentStreak).toBe(2);
    expect(stats.totalReviews).toBe(12);
  });

  it('strips internal vector/hash fields from API DTOs', () => {
    const mapped = toRecallItem({
      id: '11111111-1111-1111-1111-111111111111',
      user_id: 'user_1',
      type: 'hint',
      title: 'Git soft reset',
      content: 'Keep changes staged',
      code_snippet: 'git reset --soft HEAD~1',
      tags: ['git'],
      private: true,
      mastery_level: 'relearning',
      easiness_factor: 2.5,
      interval: 1,
      repetitions: 0,
      next_review_at: '2026-12-01T00:00:00.000Z',
      last_reviewed_at: null,
      embedding: '[0.1,0.2]',
      embedding_content_hash: 'abc123',
      search_vector: "'git':1A",
      version: 2,
    });
    expect(mapped.private).toBe(true);
    expect(mapped.masteryLevel).toBe('relearning');
    expect('embedding' in mapped).toBe(false);
    expect('embedding_content_hash' in mapped).toBe(false);
  });
});

describe('PGlite PostgreSQL integration (migrations, sync v2, FTS, reviews, rate limits)', () => {
  it('runs all Drizzle migrations, scoped CRUD, S-02b collision check, tombstone pull sync, and clamped SM-2 RPC', async () => {
    const { pg, db } = await createPgliteRecallDb();

    await db.insert(usersTable).values([
      { id: 'u1', name: 'Alice', email: 'alice@example.com' },
      { id: 'u2', name: 'Bob', email: 'bob@example.com' },
    ]);

    const aliceRepo = createScopedRepository(db, 'u1');
    const bobRepo = createScopedRepository(db, 'u2');

    const sharedId = uuidv7();
    const { item: created, created: wasCreated } = await aliceRepo.createItem({
      id: sharedId,
      type: 'hint',
      title: 'Reset git softly',
      content: 'Keep staged changes cleanly',
      codeSnippet: 'git reset --soft HEAD~1',
      tags: ['git'],
      pinned: true,
      collection: 'Engineering',
      template: 'reference',
    });
    expect(wasCreated).toBe(true);
    expect(created.id).toBe(sharedId);
    expect(created.pinned).toBe(true);
    expect(created.collection).toBe('Engineering');
    expect(created.template).toBe('reference');

    // Same user replay returns 200 existing item idempotently
    const replay = await aliceRepo.createItem({
      id: sharedId,
      type: 'hint',
      title: 'Reset git softly',
      content: 'Keep staged changes cleanly',
      tags: ['git'],
    });
    expect(replay.created).toBe(false);

    // Different user reusing same UUID gets generic IdCollisionError (S-02b)
    await expect(
      bobRepo.createItem({
        id: sharedId,
        type: 'hint',
        title: 'Probe',
        content: 'Probe',
      }),
    ).rejects.toBeInstanceOf(IdCollisionError);

    // Version conflict returns server item cleanly (S-03)
    const conflict = await aliceRepo.updateItem(sharedId, {
      title: 'Stale patch',
      expectedVersion: 99,
    });
    expect(conflict.status).toBe('conflict');

    // Valid update increments version
    const updated = await aliceRepo.updateItem(sharedId, {
      title: 'Reset git HEAD~1',
      expectedVersion: 1,
    });
    expect(updated.status).toBe('ok');
    if (updated.status === 'ok') {
      expect(updated.item.version).toBe(2);
    }

    // FTS + pg_trgm search matches technical snippet without vectors
    const found = await aliceRepo.hybridSearchItems({ query: 'HEAD~1' });
    expect(found).toHaveLength(1);
    expect(found[0]?.id).toBe(sharedId);

    // Clamped client reviewedAt + SM-2 RPC (R-02)
    const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000).toISOString();
    const reviewed = await aliceRepo.submitReview({
      itemId: sharedId,
      quality: 5,
      idempotencyKey: 'rev-pglite-1',
      reviewedAt: twoDaysAgo,
    });
    expect(reviewed?.masteryLevel).toBe('practicing');
    expect(Date.parse(reviewed!.lastReviewedAt!)).toBeLessThan(Date.now() - 86_400_000);

    // Soft-delete wipes content & keeps tombstone visible to pullChanges (S-01)
    const delRes = await aliceRepo.softDeleteItem(sharedId, reviewed!.version);
    expect(delRes.status).toBe('ok');

    const pull = await aliceRepo.pullChanges({ limit: 50 });
    expect(pull.changes).toHaveLength(1);
    expect(pull.changes[0]?.deleted).toBe(true);
    expect(pull.changes[0]?.item.title).toBe('');
    expect(decodeCursor(pull.nextCursor).i).toBe(sharedId);

    // Daily embedding budget (SEC-01) & Postgres rate limiter (SEC-02)
    expect(await aliceRepo.claimEmbeddingBudget(2)).toBe(true);
    expect(await aliceRepo.claimEmbeddingBudget(2)).toBe(true);
    expect(await aliceRepo.claimEmbeddingBudget(2)).toBe(false);

    expect((await checkAndIncrementRateLimit(db, { key: 'u:u1:write', maxRequests: 2 })).allowed).toBe(true);
    expect((await checkAndIncrementRateLimit(db, { key: 'u:u1:write', maxRequests: 2 })).allowed).toBe(true);
    expect((await checkAndIncrementRateLimit(db, { key: 'u:u1:write', maxRequests: 2 })).allowed).toBe(false);

    await recordClientError(db, { userId: 'u1', route: '/vault', message: 'Test error' });
    await aliceRepo.hardDeleteAccount();
    expect(await aliceRepo.listItems()).toEqual({ items: [], nextCursor: null });

    await pg.close();
  });
});
