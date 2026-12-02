import {
  ITEM_SIZE_CAPS,
  isUuid,
  scheduleReview,
  uuidv7,
  type CreateItemInput,
  type HeatmapDay,
  type RecallItem,
  type ReviewQuality,
  type SchedulerKind,
  type SearchMatchReason,
  type SearchResultItem,
  type SyncPullChange,
  type SyncPullResponse,
  type SyncPushMutation,
  type SyncPushResult,
  type TrackerStats,
  type UpdateItemInput,
} from '@recallstack/shared';
import { and, desc, eq, isNull, lte, ne, sql } from 'drizzle-orm';
import type { RecallDb } from './client.js';
import { toRecallItem } from './mappers.js';
import { clientErrors, items, reviewLogs, user as usersTable } from './schema.js';

export class IdCollisionError extends Error {
  constructor() {
    super('Item identifier unavailable.');
    this.name = 'IdCollisionError';
  }
}

export class CursorInvalidError extends Error {
  constructor() {
    super('Sync cursor is malformed.');
    this.name = 'CursorInvalidError';
  }
}

export class ItemQuotaExceededError extends Error {
  constructor() {
    super('Maximum vault item limit reached.');
    this.name = 'ItemQuotaExceededError';
  }
}

const itemPublicColumns = {
  id: items.id,
  userId: items.userId,
  clientId: items.clientId,
  type: items.type,
  title: items.title,
  content: items.content,
  codeSnippet: items.codeSnippet,
  language: items.language,
  tags: items.tags,
  pinned: items.pinned,
  collection: items.collection,
  template: items.template,
  private: items.private,
  masteryLevel: items.masteryLevel,
  easinessFactor: items.easinessFactor,
  interval: items.interval,
  repetitions: items.repetitions,
  nextReviewAt: items.nextReviewAt,
  lastReviewedAt: items.lastReviewedAt,
  embeddingStatus: items.embeddingStatus,
  embeddingError: items.embeddingError,
  embeddingModel: items.embeddingModel,
  embeddingAttempts: items.embeddingAttempts,
  version: items.version,
  deletedAt: items.deletedAt,
  createdAt: items.createdAt,
  updatedAt: items.updatedAt,
};

export interface DecodedCursor {
  u: string;
  i: string;
}

export function encodeCursor(updatedAt: string, id: string): string {
  return Buffer.from(JSON.stringify({ u: updatedAt, i: id }), 'utf8').toString('base64url');
}

export function decodeCursor(cursor?: string): DecodedCursor {
  if (!cursor) {
    return { u: '1970-01-01T00:00:00.000Z', i: '00000000-0000-0000-0000-000000000000' };
  }
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw) as Partial<DecodedCursor>;
    if (
      typeof parsed.u !== 'string' ||
      Number.isNaN(Date.parse(parsed.u)) ||
      typeof parsed.i !== 'string' ||
      !isUuid(parsed.i)
    ) {
      throw new CursorInvalidError();
    }
    return { u: new Date(parsed.u).toISOString(), i: parsed.i };
  } catch {
    throw new CursorInvalidError();
  }
}

/**
 * Format a numeric embedding vector into pgvector literal text `[0.1,0.2,...]`.
 */
export function formatVectorLiteral(embedding: readonly number[]): string {
  return `[${embedding.map((n) => (Number.isFinite(n) ? Number(n.toFixed(6)) : 0)).join(',')}]`;
}

/**
 * Validate an IANA timezone string cleanly, falling back to UTC on invalid inputs.
 */
export function normalizeTimezone(timezone?: string): string {
  if (!timezone) return 'UTC';
  try {
    Intl.DateTimeFormat('en-US', { timeZone: timezone });
    return timezone;
  } catch {
    return 'UTC';
  }
}

/**
 * Pure helper computing current & longest streaks across an ordered ascending 365-day calendar.
 */
export function computeStreaksFromHeatmap(days: readonly HeatmapDay[]): {
  currentStreak: number;
  longestStreak: number;
  totalReviews: number;
} {
  let longestStreak = 0;
  let running = 0;
  let totalReviews = 0;

  for (const day of days) {
    totalReviews += day.count;
    if (day.count > 0) {
      running += 1;
      if (running > longestStreak) longestStreak = running;
    } else {
      running = 0;
    }
  }

  let currentStreak = 0;
  const lastIdx = days.length - 1;
  if (lastIdx >= 0) {
    let idx = (days[lastIdx]?.count ?? 0) > 0 ? lastIdx : lastIdx - 1;
    while (idx >= 0 && (days[idx]?.count ?? 0) > 0) {
      currentStreak += 1;
      idx -= 1;
    }
  }

  return { currentStreak, longestStreak, totalReviews };
}

export async function pingDatabase(db: RecallDb): Promise<boolean> {
  const res = await db.execute(sql`SELECT 1 AS ok`);
  return Array.isArray(res.rows) ? res.rows.length > 0 : true;
}

/**
 * Postgres-backed sliding window rate limiter (§10.3 SEC-02).
 */
export async function checkAndIncrementRateLimit(
  db: RecallDb,
  params: { key: string; maxRequests: number; windowUnit?: 'minute' | 'hour' },
): Promise<{ allowed: boolean; count: number }> {
  const unit = params.windowUnit === 'hour' ? 'hour' : 'minute';
  const result = await db.execute(sql`
    INSERT INTO rate_limits (key, window_start, count)
    VALUES (${params.key}, date_trunc(${unit}, NOW()), 1)
    ON CONFLICT (key, window_start)
    DO UPDATE SET count = rate_limits.count + 1
    RETURNING count
  `);
  const count = Number((result.rows?.[0] as { count?: number } | undefined)?.count ?? 1);
  return { allowed: count <= params.maxRequests, count };
}

/**
 * Store bounded client error telemetry and prune logs older than 7 days (O-02 / §6.8).
 */
export async function recordClientError(
  db: RecallDb,
  entry: { userId?: string | null; route: string; message: string; stack?: string; clientVersion?: string },
): Promise<void> {
  await db.insert(clientErrors).values({
    userId: entry.userId ?? null,
    route: entry.route.slice(0, 120),
    message: entry.message.slice(0, 2048),
    stack: entry.stack ? entry.stack.slice(0, 2048) : null,
    clientVersion: entry.clientVersion ? entry.clientVersion.slice(0, 32) : null,
  });
  await db.execute(sql`DELETE FROM client_errors WHERE created_at < NOW() - INTERVAL '7 days'`);
}

/**
 * Factory scoping EVERY vault/sync/review query strictly to one authenticated userId (SEC-08).
 */
export function createScopedRepository(db: RecallDb, userId: string) {
  const getById = async (itemId: string): Promise<RecallItem | null> => {
    const [row] = await db
      .select(itemPublicColumns)
      .from(items)
      .where(and(eq(items.id, itemId), eq(items.userId, userId), isNull(items.deletedAt)))
      .limit(1);
    return row ? toRecallItem(row) : null;
  };

  const listItems = async (params?: {
    type?: 'hint' | 'note';
    tag?: string;
    collection?: string;
    pinnedOnly?: boolean;
    overdueOnly?: boolean;
    cursor?: string;
    limit?: number;
  }): Promise<{ items: RecallItem[]; nextCursor: string | null }> => {
    const limit = Math.min(200, Math.max(1, params?.limit ?? 50));
    const conditions = [eq(items.userId, userId), isNull(items.deletedAt)];

    if (params?.type) {
      conditions.push(eq(items.type, params.type));
    }
    if (params?.tag) {
      conditions.push(sql`${items.tags} @> ARRAY[${params.tag}]::text[]`);
    }
    if (params?.collection) {
      conditions.push(eq(items.collection, params.collection));
    }
    if (params?.pinnedOnly) {
      conditions.push(eq(items.pinned, true));
    }
    if (params?.overdueOnly) {
      conditions.push(sql`${items.nextReviewAt} < NOW() - INTERVAL '14 days'`);
    }
    if (params?.cursor) {
      const decoded = decodeCursor(params.cursor);
      conditions.push(sql`(${items.updatedAt}, ${items.id}) < (${decoded.u}::timestamptz, ${decoded.i}::uuid)`);
    }

    const rows = await db
      .select(itemPublicColumns)
      .from(items)
      .where(and(...conditions))
      .orderBy(desc(items.updatedAt), desc(items.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const sliced = rows.slice(0, limit).map(toRecallItem);
    const last = sliced[sliced.length - 1];
    return {
      items: sliced,
      nextCursor: hasMore && last ? encodeCursor(last.updatedAt, last.id) : null,
    };
  };

  const createItem = async (
    input: CreateItemInput,
  ): Promise<{ item: RecallItem; created: boolean }> => {
    const targetId = input.id ?? uuidv7();
    const isPrivate = Boolean(input.private);

    if (input.clientId) {
      const [existingByClientId] = await db
        .select(itemPublicColumns)
        .from(items)
        .where(and(eq(items.userId, userId), eq(items.clientId, input.clientId)))
        .limit(1);
      if (existingByClientId) {
        return { item: toRecallItem(existingByClientId), created: false };
      }
    }

    const countRes = await db.execute(
      sql`SELECT COUNT(*)::int AS cnt FROM items WHERE user_id = ${userId} AND deleted_at IS NULL`,
    );
    const currentCount = Number((countRes.rows?.[0] as { cnt?: number } | undefined)?.cnt ?? 0);
    if (currentCount >= ITEM_SIZE_CAPS.maxItemsPerUser) {
      throw new ItemQuotaExceededError();
    }

    const inserted = await db
      .insert(items)
      .values({
        id: targetId,
        userId,
        clientId: input.clientId ?? null,
        type: input.type,
        title: input.title,
        content: input.content,
        codeSnippet: input.codeSnippet ?? null,
        language: input.language ?? null,
        tags: input.tags ?? [],
        pinned: Boolean(input.pinned),
        collection: input.collection ?? null,
        template: input.template ?? null,
        private: isPrivate,
        embeddingStatus: isPrivate ? 'failed' : 'pending',
        embeddingError: isPrivate ? 'Private item: AI indexing disabled' : null,
      })
      .onConflictDoNothing({ target: items.id })
      .returning(itemPublicColumns);

    if (inserted.length > 0) {
      return { item: toRecallItem(inserted[0]!), created: true };
    }

    // Check who owns existing row on ID collision without leaking ownership details (S-02b)
    const [existingById] = await db
      .select(itemPublicColumns)
      .from(items)
      .where(eq(items.id, targetId))
      .limit(1);

    if (!existingById || existingById.userId !== userId) {
      throw new IdCollisionError();
    }
    return { item: toRecallItem(existingById), created: false };
  };

  const updateItem = async (
    itemId: string,
    input: UpdateItemInput,
  ): Promise<
    | { status: 'ok'; item: RecallItem }
    | { status: 'not_found' }
    | { status: 'conflict'; server: RecallItem }
  > => {
    const [existingRow] = await db
      .select(itemPublicColumns)
      .from(items)
      .where(and(eq(items.id, itemId), eq(items.userId, userId)))
      .limit(1);

    if (!existingRow) return { status: 'not_found' };
    if (existingRow.deletedAt || existingRow.version !== input.expectedVersion) {
      return { status: 'conflict', server: toRecallItem(existingRow) };
    }

    const nextPrivate = input.private !== undefined ? input.private : existingRow.private;
    const textChanged =
      input.title !== undefined ||
      input.content !== undefined ||
      input.codeSnippet !== undefined ||
      input.tags !== undefined ||
      input.collection !== undefined;

    const resetToPrivate = nextPrivate && !existingRow.private;
    const shouldReindex = !nextPrivate && (textChanged || (existingRow.private && input.private === false));

    const [updated] = await db
      .update(items)
      .set({
        type: input.type ?? existingRow.type,
        title: input.title ?? existingRow.title,
        content: input.content ?? existingRow.content,
        codeSnippet: input.codeSnippet !== undefined ? input.codeSnippet : existingRow.codeSnippet,
        language: input.language !== undefined ? input.language : existingRow.language,
        tags: input.tags ?? existingRow.tags,
        pinned: input.pinned !== undefined ? input.pinned : existingRow.pinned,
        collection: input.collection !== undefined ? input.collection : existingRow.collection,
        template: input.template !== undefined ? input.template : existingRow.template,
        private: nextPrivate,
        embedding: resetToPrivate ? null : undefined,
        embeddingContentHash: resetToPrivate || shouldReindex ? null : undefined,
        embeddingStatus: nextPrivate
          ? 'failed'
          : shouldReindex
            ? 'pending'
            : existingRow.embeddingStatus,
        embeddingError: nextPrivate
          ? 'Private item: AI indexing disabled'
          : shouldReindex
            ? null
            : existingRow.embeddingError,
        embeddingAttempts: shouldReindex ? 0 : existingRow.embeddingAttempts,
        version: sql`${items.version} + 1`,
      })
      .where(
        and(
          eq(items.id, itemId),
          eq(items.userId, userId),
          isNull(items.deletedAt),
          eq(items.version, input.expectedVersion),
        ),
      )
      .returning(itemPublicColumns);

    if (!updated) {
      const [latest] = await db
        .select(itemPublicColumns)
        .from(items)
        .where(and(eq(items.id, itemId), eq(items.userId, userId)))
        .limit(1);
      return latest ? { status: 'conflict', server: toRecallItem(latest) } : { status: 'not_found' };
    }

    return { status: 'ok', item: toRecallItem(updated) };
  };

  /**
   * Wipe content/vector fields and keep a permanent compact tombstone for pull sync (S-01).
   */
  const softDeleteItem = async (
    itemId: string,
    expectedVersion?: number,
  ): Promise<
    | { status: 'ok'; item: RecallItem }
    | { status: 'not_found' }
    | { status: 'conflict'; server: RecallItem }
  > => {
    const [existing] = await db
      .select(itemPublicColumns)
      .from(items)
      .where(and(eq(items.id, itemId), eq(items.userId, userId)))
      .limit(1);

    if (!existing) return { status: 'not_found' };
    if (existing.deletedAt) {
      return { status: 'ok', item: toRecallItem(existing) };
    }
    if (expectedVersion !== undefined && existing.version !== expectedVersion) {
      return { status: 'conflict', server: toRecallItem(existing) };
    }

    const whereCond =
      expectedVersion !== undefined
        ? and(
            eq(items.id, itemId),
            eq(items.userId, userId),
            isNull(items.deletedAt),
            eq(items.version, expectedVersion),
          )
        : and(eq(items.id, itemId), eq(items.userId, userId), isNull(items.deletedAt));

    const [tombstone] = await db
      .update(items)
      .set({
        title: '',
        content: '',
        codeSnippet: null,
        language: null,
        tags: [],
        pinned: false,
        collection: null,
        template: null,
        embedding: null,
        embeddingContentHash: null,
        embeddingError: null,
        deletedAt: new Date(),
        version: sql`${items.version} + 1`,
      })
      .where(whereCond)
      .returning(itemPublicColumns);

    if (!tombstone) {
      const [latest] = await db
        .select(itemPublicColumns)
        .from(items)
        .where(and(eq(items.id, itemId), eq(items.userId, userId)))
        .limit(1);
      return latest ? { status: 'conflict', server: toRecallItem(latest) } : { status: 'not_found' };
    }

    return { status: 'ok', item: toRecallItem(tombstone) };
  };

  const submitReview = async (params: {
    itemId: string;
    quality: ReviewQuality;
    idempotencyKey: string;
    reviewedAt?: string;
    scheduler?: SchedulerKind;
  }): Promise<RecallItem | null> => {
    const nowMs = Date.now();
    const minMs = nowMs - 14 * 86_400_000;
    const requestedMs = params.reviewedAt ? Date.parse(params.reviewedAt) : nowMs;
    const clampedMs = Number.isNaN(requestedMs)
      ? nowMs
      : Math.min(Math.max(requestedMs, minMs), nowMs);
    const reviewedAtDate = new Date(clampedMs);
    const reviewedAtIso = reviewedAtDate.toISOString();

    if (params.scheduler === 'fsrs') {
      return await db.transaction(async (tx) => {
        const [existingLog] = await tx
          .select({ itemId: reviewLogs.itemId })
          .from(reviewLogs)
          .where(
            and(
              eq(reviewLogs.userId, userId),
              eq(reviewLogs.idempotencyKey, params.idempotencyKey),
            ),
          )
          .limit(1);

        if (existingLog) {
          const [replayRow] = await tx
            .select(itemPublicColumns)
            .from(items)
            .where(
              and(
                eq(items.id, existingLog.itemId),
                eq(items.userId, userId),
                isNull(items.deletedAt),
              ),
            )
            .limit(1);
          return replayRow ? toRecallItem(replayRow) : null;
        }

        const [existingRow] = await tx
          .select(itemPublicColumns)
          .from(items)
          .where(
            and(
              eq(items.id, params.itemId),
              eq(items.userId, userId),
              isNull(items.deletedAt),
            ),
          )
          .limit(1);

        if (!existingRow) return null;

        const current = toRecallItem(existingRow);
        const scheduled = scheduleReview(current, params.quality, 'fsrs', reviewedAtDate, {
          fuzz: false,
        });

        await tx
          .insert(reviewLogs)
          .values({
            itemId: current.id,
            userId,
            idempotencyKey: params.idempotencyKey,
            quality: params.quality,
            previousMastery: current.masteryLevel,
            newMastery: scheduled.masteryLevel,
            previousInterval: current.interval,
            newInterval: scheduled.interval,
            reviewedAt: reviewedAtDate,
          })
          .onConflictDoNothing();

        const [updated] = await tx
          .update(items)
          .set({
            easinessFactor: scheduled.easinessFactor,
            interval: scheduled.interval,
            repetitions: scheduled.repetitions,
            masteryLevel: scheduled.masteryLevel,
            lastReviewedAt: reviewedAtDate,
            nextReviewAt: new Date(scheduled.nextReviewAt),
            version: sql`${items.version} + 1`,
          })
          .where(and(eq(items.id, current.id), eq(items.userId, userId)))
          .returning(itemPublicColumns);

        return updated ? toRecallItem(updated) : null;
      });
    }

    const result = await db.execute(sql`
      SELECT
        id, user_id, client_id, type, title, content, code_snippet, language, tags, pinned, collection, template, private,
        mastery_level, easiness_factor, interval, repetitions, next_review_at,
        last_reviewed_at, embedding_status, embedding_error, embedding_model,
        version, deleted_at, created_at, updated_at
      FROM submit_review_tx(
        ${userId},
        ${params.itemId}::uuid,
        ${params.quality},
        ${params.idempotencyKey},
        ${reviewedAtIso}::timestamptz
      )
    `);
    const row = result.rows?.[0];
    return row ? toRecallItem(row) : null;
  };

  const pullChanges = async (params: {
    cursor?: string;
    overlapSeconds?: number;
    limit?: number;
  }): Promise<SyncPullResponse> => {
    const decoded = decodeCursor(params.cursor);
    const limit = Math.min(200, Math.max(1, params.limit ?? 100));
    const overlapMs = Math.max(0, Math.min(60, params.overlapSeconds ?? 0)) * 1000;
    const baseTimeMs = Math.max(0, Date.parse(decoded.u) - overlapMs);
    const effectiveU = new Date(baseTimeMs).toISOString();
    const effectiveI = overlapMs > 0 ? '00000000-0000-0000-0000-000000000000' : decoded.i;

    const result = await db.execute(sql`
      SELECT
        id, user_id, client_id, type, title, content, code_snippet, language, tags, pinned, collection, template, private,
        mastery_level, easiness_factor, interval, repetitions, next_review_at,
        last_reviewed_at, embedding_status, embedding_error, embedding_model,
        version, deleted_at, created_at, updated_at
      FROM items
      WHERE user_id = ${userId}
        AND (updated_at, id) > (${effectiveU}::timestamptz, ${effectiveI}::uuid)
      ORDER BY updated_at ASC, id ASC
      LIMIT ${limit + 1}
    `);

    const rows = (result.rows ?? []) as Array<Record<string, unknown>>;
    const hasMore = rows.length > limit;
    const slice = rows.slice(0, limit);
    const changes: SyncPullChange[] = slice.map((r) => {
      const item = toRecallItem(r);
      return { item, deleted: item.deletedAt !== null };
    });

    const lastItem = changes[changes.length - 1]?.item;
    const nextCursor = lastItem
      ? encodeCursor(lastItem.updatedAt, lastItem.id)
      : params.cursor ?? encodeCursor(decoded.u, decoded.i);

    return { changes, nextCursor, hasMore };
  };

  const pushMutations = async (
    mutations: readonly SyncPushMutation[],
  ): Promise<{ results: SyncPushResult[]; touchedItems: RecallItem[] }> => {
    const results: SyncPushResult[] = [];
    const touchedItems: RecallItem[] = [];

    for (const mut of mutations) {
      if (mut.kind === 'create') {
        try {
          const { item } = await createItem(mut.item);
          touchedItems.push(item);
          results.push({ mutationId: mut.mutationId, status: 'ok', item });
        } catch (err) {
          if (err instanceof IdCollisionError) {
            results.push({
              mutationId: mut.mutationId,
              status: 'rejected',
              code: 'ID_UNAVAILABLE',
              message: err.message,
            });
          } else if (err instanceof ItemQuotaExceededError) {
            results.push({
              mutationId: mut.mutationId,
              status: 'rejected',
              code: 'QUOTA_EXCEEDED',
              message: err.message,
            });
          } else {
            throw err;
          }
        }
      } else if (mut.kind === 'update') {
        const res = await updateItem(mut.id, {
          ...mut.patch,
          expectedVersion: mut.baseVersion,
        });
        if (res.status === 'ok') {
          touchedItems.push(res.item);
          results.push({ mutationId: mut.mutationId, status: 'ok', item: res.item });
        } else if (res.status === 'conflict') {
          results.push({ mutationId: mut.mutationId, status: 'conflict', server: res.server });
        } else {
          results.push({ mutationId: mut.mutationId, status: 'rejected', code: 'NOT_FOUND' });
        }
      } else if (mut.kind === 'delete') {
        const res = await softDeleteItem(mut.id, mut.baseVersion);
        if (res.status === 'ok') {
          results.push({ mutationId: mut.mutationId, status: 'ok', item: res.item, deleted: true });
        } else if (res.status === 'conflict') {
          results.push({ mutationId: mut.mutationId, status: 'conflict', server: res.server });
        } else {
          results.push({ mutationId: mut.mutationId, status: 'rejected', code: 'NOT_FOUND' });
        }
      } else if (mut.kind === 'review') {
        const updated = await submitReview({
          itemId: mut.id,
          quality: mut.quality,
          idempotencyKey: mut.mutationId,
          reviewedAt: mut.reviewedAt,
        });
        if (updated) {
          results.push({ mutationId: mut.mutationId, status: 'ok', item: updated });
        } else {
          results.push({ mutationId: mut.mutationId, status: 'rejected', code: 'NOT_FOUND' });
        }
      }
    }

    return { results, touchedItems };
  };

  const prepareForEmbedding = async (itemId: string, contentHash: string): Promise<void> => {
    await db
      .update(items)
      .set({ embeddingContentHash: contentHash })
      .where(and(eq(items.id, itemId), eq(items.userId, userId), isNull(items.deletedAt)));
  };

  const claimEmbeddingBudget = async (dailyLimit: number = 500): Promise<boolean> => {
    const res = await db.execute(sql`
      INSERT INTO embedding_usage (user_id, day, count)
      VALUES (${userId}, CURRENT_DATE, 1)
      ON CONFLICT (user_id, day)
      DO UPDATE SET count = embedding_usage.count + 1
      WHERE embedding_usage.count < ${dailyLimit}
      RETURNING count
    `);
    return (res.rows?.length ?? 0) > 0;
  };

  /**
   * Hash-guarded embedding update so an older async job can NEVER overwrite a newer PATCH edit (E-03).
   */
  const updateItemEmbedding = async (
    itemId: string,
    expectedHash: string,
    result:
      | { status: 'ready'; embedding: readonly number[]; model: string }
      | { status: 'failed'; error: string },
  ): Promise<boolean> => {
    if (result.status === 'ready') {
      const literal = formatVectorLiteral(result.embedding);
      const res = await db.execute(sql`
        UPDATE items
        SET embedding = ${literal}::halfvec(768),
            embedding_status = 'ready',
            embedding_error = NULL,
            embedding_model = ${result.model},
            embedding_attempts = 0
        WHERE id = ${itemId}::uuid
          AND user_id = ${userId}
          AND embedding_content_hash = ${expectedHash}
          AND deleted_at IS NULL
          AND private = false
        RETURNING id
      `);
      return (res.rows?.length ?? 0) > 0;
    }

    const res = await db
      .update(items)
      .set({
        embeddingStatus: 'failed',
        embeddingError: result.error.slice(0, 300),
        embeddingAttempts: sql`${items.embeddingAttempts} + 1`,
      })
      .where(
        and(
          eq(items.id, itemId),
          eq(items.userId, userId),
          eq(items.embeddingContentHash, expectedHash),
          isNull(items.deletedAt),
        ),
      )
      .returning({ id: items.id });
    return res.length > 0;
  };

  const listPendingEmbeddingsForRetry = async (limit: number = 5): Promise<RecallItem[]> => {
    const rows = await db
      .select(itemPublicColumns)
      .from(items)
      .where(
        and(
          eq(items.userId, userId),
          isNull(items.deletedAt),
          eq(items.private, false),
          sql`(${items.embeddingStatus} = 'pending' OR (${items.embeddingStatus} = 'failed' AND ${items.embeddingAttempts} < 5))`,
        ),
      )
      .orderBy(desc(items.updatedAt))
      .limit(limit);
    return rows.map(toRecallItem);
  };

  const listDueReviewItems = async (limit: number = 25): Promise<RecallItem[]> => {
    const rows = await db
      .select(itemPublicColumns)
      .from(items)
      .where(
        and(
          eq(items.userId, userId),
          isNull(items.deletedAt),
          lte(items.nextReviewAt, sql`NOW()`),
        ),
      )
      .orderBy(items.nextReviewAt)
      .limit(limit);
    return rows.map(toRecallItem);
  };

  const getRelatedItems = async (itemId: string, limit: number = 5): Promise<RecallItem[]> => {
    const target = await getById(itemId);
    if (!target) return [];

    if (target.embeddingStatus === 'ready' && !target.private) {
      const vectorRows = await db.execute(sql`
        WITH target_item AS (
          SELECT embedding
          FROM items
          WHERE id = ${itemId}::uuid
            AND user_id = ${userId}
            AND deleted_at IS NULL
            AND embedding IS NOT NULL
            AND embedding_status = 'ready'
          LIMIT 1
        )
        SELECT
          i.id, i.user_id, i.client_id, i.type, i.title, i.content, i.code_snippet, i.language,
          i.tags, i.pinned, i.collection, i.template, i.private, i.mastery_level, i.easiness_factor, i.interval, i.repetitions,
          i.next_review_at, i.last_reviewed_at, i.embedding_status, i.embedding_error,
          i.embedding_model, i.version, i.deleted_at, i.created_at, i.updated_at
        FROM items i, target_item t
        WHERE i.user_id = ${userId}
          AND i.deleted_at IS NULL
          AND i.embedding IS NOT NULL
          AND i.embedding_status = 'ready'
          AND i.id <> ${itemId}::uuid
        ORDER BY i.embedding <=> t.embedding ASC
        LIMIT ${limit}
      `);

      if (vectorRows.rows && vectorRows.rows.length > 0) {
        return vectorRows.rows.map(toRecallItem);
      }
    }

    if (target.tags.length > 0) {
      const tagLiteral = `{${target.tags.map((t) => `"${t.replace(/"/g, '')}"`).join(',')}}`;
      const fallbackRows = await db.execute(sql`
        SELECT
          id, user_id, client_id, type, title, content, code_snippet, language, tags, pinned, collection, template, private,
          mastery_level, easiness_factor, interval, repetitions, next_review_at,
          last_reviewed_at, embedding_status, embedding_error, embedding_model,
          version, deleted_at, created_at, updated_at
        FROM items
        WHERE user_id = ${userId}
          AND deleted_at IS NULL
          AND id <> ${itemId}::uuid
          AND tags && ${tagLiteral}::text[]
        ORDER BY updated_at DESC
        LIMIT ${limit}
      `);
      if (fallbackRows.rows && fallbackRows.rows.length > 0) {
        return fallbackRows.rows.map(toRecallItem);
      }
    }

    const recent = await db
      .select(itemPublicColumns)
      .from(items)
      .where(and(eq(items.userId, userId), isNull(items.deletedAt), ne(items.id, itemId)))
      .orderBy(desc(items.updatedAt))
      .limit(limit);
    return recent.map(toRecallItem);
  };

  const hybridSearchItems = async (params: {
    query: string;
    queryEmbedding?: readonly number[] | null;
    tag?: string;
    limit?: number;
  }): Promise<SearchResultItem[]> => {
    const limit = params.limit ?? 20;
    const trimmedQuery = params.query.trim();

    if (!trimmedQuery) {
      const { items: listed } = await listItems({ tag: params.tag, limit });
      return listed.map((item) => ({ ...item, score: 1, matchReason: 'keyword' }));
    }

    const vectorLiteral =
      params.queryEmbedding && params.queryEmbedding.length === 768
        ? formatVectorLiteral(params.queryEmbedding)
        : null;
    const tagFilter = params.tag ?? null;
    const k = 60;

    const semMatchesCte = vectorLiteral
      ? sql`
        SELECT
          id,
          ROW_NUMBER() OVER (
            ORDER BY embedding <=> ${vectorLiteral}::halfvec(768) ASC
          ) AS rnk
        FROM filtered
        WHERE deleted_at IS NULL
          AND embedding IS NOT NULL
          AND embedding_status = 'ready'
        LIMIT 40
      `
      : sql`SELECT NULL::uuid AS id, NULL::bigint AS rnk WHERE FALSE`;

    const result = await db.execute(sql`
      WITH filtered AS (
        SELECT *
        FROM items
        WHERE user_id = ${userId}
          AND deleted_at IS NULL
          AND (${tagFilter}::text IS NULL OR tags @> ARRAY[${tagFilter}]::text[])
      ),
      fts_matches AS (
        SELECT
          id,
          ROW_NUMBER() OVER (
            ORDER BY ts_rank_cd(
              search_vector,
              websearch_to_tsquery('english', ${trimmedQuery}) || plainto_tsquery('simple', ${trimmedQuery})
            ) DESC
          ) AS rnk
        FROM filtered
        WHERE search_vector @@ (
          websearch_to_tsquery('english', ${trimmedQuery}) || plainto_tsquery('simple', ${trimmedQuery})
        )
        LIMIT 40
      ),
      trgm_matches AS (
        SELECT
          id,
          ROW_NUMBER() OVER (
            ORDER BY GREATEST(
              similarity(title, ${trimmedQuery}),
              similarity(COALESCE(code_snippet, ''), ${trimmedQuery})
            ) DESC
          ) AS rnk
        FROM filtered
        WHERE title ILIKE '%' || ${trimmedQuery} || '%'
           OR content ILIKE '%' || ${trimmedQuery} || '%'
           OR COALESCE(code_snippet, '') ILIKE '%' || ${trimmedQuery} || '%'
           OR ${trimmedQuery} = ANY(tags)
        LIMIT 40
      ),
      sem_matches AS (
        ${semMatchesCte}
      ),
      combined AS (
        SELECT
          f.id,
          (
            COALESCE(1.0 / (${k} + fts.rnk), 0.0) * 1.15 +
            COALESCE(1.0 / (${k} + trgm.rnk), 0.0) * 0.85 +
            COALESCE(1.0 / (${k} + sem.rnk), 0.0) * 1.10
          ) AS rrf_score,
          CASE
            WHEN sem.rnk IS NOT NULL AND fts.rnk IS NOT NULL THEN 'hybrid'
            WHEN sem.rnk IS NOT NULL THEN 'semantic'
            WHEN ${trimmedQuery} = ANY(f.tags) THEN 'tag'
            ELSE 'keyword'
          END AS match_reason
        FROM filtered f
        LEFT JOIN fts_matches fts ON fts.id = f.id
        LEFT JOIN trgm_matches trgm ON trgm.id = f.id
        LEFT JOIN sem_matches sem ON sem.id = f.id
        WHERE fts.rnk IS NOT NULL OR trgm.rnk IS NOT NULL OR sem.rnk IS NOT NULL
      )
      SELECT
        i.id, i.user_id, i.client_id, i.type, i.title, i.content, i.code_snippet, i.language,
        i.tags, i.pinned, i.collection, i.template, i.private, i.mastery_level, i.easiness_factor, i.interval, i.repetitions,
        i.next_review_at, i.last_reviewed_at, i.embedding_status, i.embedding_error,
        i.embedding_model, i.version, i.deleted_at, i.created_at, i.updated_at,
        c.rrf_score AS score,
        c.match_reason AS match_reason
      FROM combined c
      JOIN items i ON i.id = c.id
      ORDER BY c.rrf_score DESC, i.updated_at DESC
      LIMIT ${limit}
    `);

    return (result.rows ?? []).map((row) => {
      const r = row as Record<string, unknown>;
      return {
        ...toRecallItem(r),
        score: Number(r.score ?? 0),
        matchReason: (r.match_reason as SearchMatchReason) ?? 'keyword',
      };
    });
  };

  const getTrackerStats = async (timezone?: string): Promise<TrackerStats> => {
    const tz = normalizeTimezone(timezone);

    const [countsRes, heatmapRes, overdueRes] = await Promise.all([
      db.execute(sql`
        SELECT
          COUNT(*) FILTER (WHERE mastery_level = 'new')::int AS new_count,
          COUNT(*) FILTER (WHERE mastery_level = 'practicing')::int AS practicing_count,
          COUNT(*) FILTER (WHERE mastery_level = 'relearning')::int AS relearning_count,
          COUNT(*) FILTER (WHERE mastery_level = 'confident')::int AS confident_count,
          COUNT(*)::int AS total_count,
          COUNT(*) FILTER (WHERE next_review_at <= NOW())::int AS due_today_count
        FROM items
        WHERE user_id = ${userId} AND deleted_at IS NULL
      `),
      db.execute(sql`
        WITH activity AS (
          SELECT (reviewed_at AT TIME ZONE ${tz})::date AS day, COUNT(*)::int AS cnt
          FROM review_logs
          WHERE user_id = ${userId}
            AND reviewed_at >= NOW() - INTERVAL '366 days'
          GROUP BY 1
          UNION ALL
          SELECT (created_at AT TIME ZONE ${tz})::date AS day, COUNT(*)::int AS cnt
          FROM items
          WHERE user_id = ${userId}
            AND deleted_at IS NULL
            AND created_at >= NOW() - INTERVAL '366 days'
          GROUP BY 1
        ),
        daily AS (
          SELECT day, SUM(cnt)::int AS count
          FROM activity
          GROUP BY day
        ),
        calendar AS (
          SELECT generate_series(
            (NOW() AT TIME ZONE ${tz})::date - 364,
            (NOW() AT TIME ZONE ${tz})::date,
            '1 day'::interval
          )::date AS day
        )
        SELECT to_char(c.day, 'YYYY-MM-DD') AS date, COALESCE(d.count, 0)::int AS count
        FROM calendar c
        LEFT JOIN daily d ON d.day = c.day
        ORDER BY c.day ASC
      `),
      db
        .select(itemPublicColumns)
        .from(items)
        .where(
          and(
            eq(items.userId, userId),
            isNull(items.deletedAt),
            sql`${items.nextReviewAt} < NOW() - INTERVAL '14 days'`,
          ),
        )
        .orderBy(items.nextReviewAt)
        .limit(20),
    ]);

    const counts = (countsRes.rows?.[0] ?? {}) as Record<string, unknown>;
    const heatmap: HeatmapDay[] = (heatmapRes.rows ?? []).map((r) => {
      const row = r as Record<string, unknown>;
      return {
        date: String(row.date),
        count: Number(row.count ?? 0),
      };
    });

    const { currentStreak, longestStreak, totalReviews } = computeStreaksFromHeatmap(heatmap);

    return {
      currentStreak,
      longestStreak,
      dueTodayCount: Number(counts.due_today_count ?? 0),
      totalReviews,
      mastery: {
        new: Number(counts.new_count ?? 0),
        practicing: Number(counts.practicing_count ?? 0),
        relearning: Number(counts.relearning_count ?? 0),
        confident: Number(counts.confident_count ?? 0),
        total: Number(counts.total_count ?? 0),
      },
      heatmap,
      overdueItems: overdueRes.map(toRecallItem),
    };
  };

  const hardDeleteAccount = async (): Promise<void> => {
    await db.delete(clientErrors).where(eq(clientErrors.userId, userId));
    await db.delete(usersTable).where(eq(usersTable.id, userId));
  };

  return {
    getById,
    listItems,
    createItem,
    updateItem,
    softDeleteItem,
    submitReview,
    pullChanges,
    pushMutations,
    prepareForEmbedding,
    claimEmbeddingBudget,
    updateItemEmbedding,
    listPendingEmbeddingsForRetry,
    listDueReviewItems,
    getRelatedItems,
    hybridSearchItems,
    getTrackerStats,
    hardDeleteAccount,
  };
}
