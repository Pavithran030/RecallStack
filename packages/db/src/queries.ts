import type {
  CreateItemInput,
  HeatmapDay,
  RecallItem,
  ReviewQuality,
  SearchMatchReason,
  SearchResultItem,
  TrackerStats,
  UpdateItemInput,
} from '@recallstack/shared';
import { and, desc, eq, isNull, lte, ne, sql } from 'drizzle-orm';
import type { RecallDb } from './client.js';
import { toRecallItem } from './mappers.js';
import { items } from './schema.js';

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
  masteryLevel: items.masteryLevel,
  easinessFactor: items.easinessFactor,
  interval: items.interval,
  repetitions: items.repetitions,
  nextReviewAt: items.nextReviewAt,
  lastReviewedAt: items.lastReviewedAt,
  embeddingStatus: items.embeddingStatus,
  embeddingError: items.embeddingError,
  version: items.version,
  deletedAt: items.deletedAt,
  createdAt: items.createdAt,
  updatedAt: items.updatedAt,
};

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

export async function pingDatabase(db: RecallDb): Promise<boolean> {
  const res = await db.execute(sql`SELECT 1 AS ok`);
  return Array.isArray(res.rows) ? res.rows.length > 0 : true;
}

export async function listItemsForUser(
  db: RecallDb,
  params: {
    userId: string;
    type?: 'hint' | 'note';
    tag?: string;
    staleOnly?: boolean;
    limit?: number;
    offset?: number;
  },
): Promise<RecallItem[]> {
  const conditions = [eq(items.userId, params.userId), isNull(items.deletedAt)];

  if (params.type) {
    conditions.push(eq(items.type, params.type));
  }
  if (params.tag) {
    conditions.push(sql`${items.tags} @> ARRAY[${params.tag}]::text[]`);
  }
  if (params.staleOnly) {
    conditions.push(
      sql`COALESCE(${items.lastReviewedAt}, ${items.createdAt}) <= NOW() - INTERVAL '30 days'`,
    );
  }

  const rows = await db
    .select(itemPublicColumns)
    .from(items)
    .where(and(...conditions))
    .orderBy(desc(items.updatedAt))
    .limit(params.limit ?? 50)
    .offset(params.offset ?? 0);

  return rows.map(toRecallItem);
}

export async function getItemByIdForUser(
  db: RecallDb,
  userId: string,
  itemId: string,
): Promise<RecallItem | null> {
  const [row] = await db
    .select(itemPublicColumns)
    .from(items)
    .where(and(eq(items.id, itemId), eq(items.userId, userId), isNull(items.deletedAt)))
    .limit(1);

  return row ? toRecallItem(row) : null;
}

export async function createOrGetIdempotentItem(
  db: RecallDb,
  userId: string,
  input: CreateItemInput,
): Promise<{ item: RecallItem; created: boolean }> {
  if (input.clientId) {
    const [existing] = await db
      .select(itemPublicColumns)
      .from(items)
      .where(and(eq(items.userId, userId), eq(items.clientId, input.clientId)))
      .limit(1);

    if (existing) {
      return { item: toRecallItem(existing), created: false };
    }
  }

  const [inserted] = await db
    .insert(items)
    .values({
      userId,
      clientId: input.clientId ?? null,
      type: input.type,
      title: input.title,
      content: input.content,
      codeSnippet: input.codeSnippet ?? null,
      language: input.language ?? null,
      tags: input.tags ?? [],
      embeddingStatus: 'pending',
    })
    .returning(itemPublicColumns);

  return { item: toRecallItem(inserted!), created: true };
}

export async function updateItemForUser(
  db: RecallDb,
  userId: string,
  itemId: string,
  input: UpdateItemInput,
): Promise<{ status: 'ok'; item: RecallItem } | { status: 'not_found' } | { status: 'conflict' }> {
  const existing = await getItemByIdForUser(db, userId, itemId);
  if (!existing) return { status: 'not_found' };

  const shouldResetEmbedding =
    input.title !== undefined ||
    input.content !== undefined ||
    input.codeSnippet !== undefined ||
    input.tags !== undefined;

  const whereClause = input.expectedVersion
    ? and(
        eq(items.id, itemId),
        eq(items.userId, userId),
        isNull(items.deletedAt),
        eq(items.version, input.expectedVersion),
      )
    : and(eq(items.id, itemId), eq(items.userId, userId), isNull(items.deletedAt));

  const [updated] = await db
    .update(items)
    .set({
      type: input.type ?? existing.type,
      title: input.title ?? existing.title,
      content: input.content ?? existing.content,
      codeSnippet: input.codeSnippet !== undefined ? input.codeSnippet : existing.codeSnippet,
      language: input.language !== undefined ? input.language : existing.language,
      tags: input.tags ?? existing.tags,
      embeddingStatus: shouldResetEmbedding ? 'pending' : existing.embeddingStatus,
      embeddingError: shouldResetEmbedding ? null : existing.embeddingError,
      version: sql`${items.version} + 1`,
    })
    .where(whereClause)
    .returning(itemPublicColumns);

  if (!updated) {
    return { status: 'conflict' };
  }
  return { status: 'ok', item: toRecallItem(updated) };
}

export async function softDeleteItemForUser(
  db: RecallDb,
  userId: string,
  itemId: string,
): Promise<boolean> {
  const [deleted] = await db
    .update(items)
    .set({
      deletedAt: new Date(),
      version: sql`${items.version} + 1`,
    })
    .where(and(eq(items.id, itemId), eq(items.userId, userId), isNull(items.deletedAt)))
    .returning({ id: items.id });

  return Boolean(deleted);
}

export async function updateItemEmbedding(
  db: RecallDb,
  userId: string,
  itemId: string,
  result:
    | { status: 'ready'; embedding: readonly number[] }
    | { status: 'failed'; error: string },
): Promise<void> {
  if (result.status === 'ready') {
    const literal = formatVectorLiteral(result.embedding);
    await db.execute(sql`
      UPDATE items
      SET embedding = ${literal}::halfvec(768),
          embedding_status = 'ready',
          embedding_error = NULL
      WHERE id = ${itemId}::uuid AND user_id = ${userId} AND deleted_at IS NULL
    `);
    return;
  }

  await db
    .update(items)
    .set({
      embeddingStatus: 'failed',
      embeddingError: result.error.slice(0, 300),
    })
    .where(and(eq(items.id, itemId), eq(items.userId, userId), isNull(items.deletedAt)));
}

export async function listDueReviewItems(
  db: RecallDb,
  userId: string,
  limit: number = 25,
): Promise<RecallItem[]> {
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
}

export async function submitReviewTx(
  db: RecallDb,
  params: {
    userId: string;
    itemId: string;
    quality: ReviewQuality;
    idempotencyKey: string;
  },
): Promise<RecallItem | null> {
  const result = await db.execute(sql`
    SELECT
      id, user_id, client_id, type, title, content, code_snippet, language, tags,
      mastery_level, easiness_factor, interval, repetitions, next_review_at,
      last_reviewed_at, embedding_status, embedding_error, version, deleted_at,
      created_at, updated_at
    FROM submit_review_tx(
      ${params.userId},
      ${params.itemId}::uuid,
      ${params.quality},
      ${params.idempotencyKey}
    )
  `);

  const row = result.rows?.[0];
  return row ? toRecallItem(row) : null;
}

export async function getRelatedItems(
  db: RecallDb,
  params: {
    userId: string;
    itemId: string;
    limit?: number;
  },
): Promise<RecallItem[]> {
  const target = await getItemByIdForUser(db, params.userId, params.itemId);
  if (!target) return [];

  const limit = params.limit ?? 5;
  const vectorRows = await db.execute(sql`
    WITH target_item AS (
      SELECT embedding, tags
      FROM items
      WHERE id = ${params.itemId}::uuid AND user_id = ${params.userId} AND deleted_at IS NULL
      LIMIT 1
    )
    SELECT
      i.id, i.user_id, i.client_id, i.type, i.title, i.content, i.code_snippet, i.language,
      i.tags, i.mastery_level, i.easiness_factor, i.interval, i.repetitions, i.next_review_at,
      i.last_reviewed_at, i.embedding_status, i.embedding_error, i.version, i.deleted_at,
      i.created_at, i.updated_at
    FROM items i, target_item t
    WHERE i.user_id = ${params.userId}
      AND i.deleted_at IS NULL
      AND i.id <> ${params.itemId}::uuid
      AND (t.embedding IS NOT NULL AND i.embedding IS NOT NULL)
    ORDER BY i.embedding <=> t.embedding ASC
    LIMIT ${limit}
  `);

  if (vectorRows.rows && vectorRows.rows.length > 0) {
    return vectorRows.rows.map(toRecallItem);
  }

  // Tag overlap fallback while embeddings are pending or Gemini key is unavailable
  if (target.tags.length > 0) {
    const tagLiteral = `{${target.tags.map((t) => `"${t.replace(/"/g, '')}"`).join(',')}}`;
    const fallbackRows = await db.execute(sql`
      SELECT
        id, user_id, client_id, type, title, content, code_snippet, language, tags,
        mastery_level, easiness_factor, interval, repetitions, next_review_at,
        last_reviewed_at, embedding_status, embedding_error, version, deleted_at,
        created_at, updated_at
      FROM items
      WHERE user_id = ${params.userId}
        AND deleted_at IS NULL
        AND id <> ${params.itemId}::uuid
        AND tags && ${tagLiteral}::text[]
      ORDER BY array_length(tags & ${tagLiteral}::text[], 1) DESC NULLS LAST, updated_at DESC
      LIMIT ${limit}
    `);

    if (fallbackRows.rows && fallbackRows.rows.length > 0) {
      return fallbackRows.rows.map(toRecallItem);
    }
  }

  const recent = await db
    .select(itemPublicColumns)
    .from(items)
    .where(and(eq(items.userId, params.userId), isNull(items.deletedAt), ne(items.id, params.itemId)))
    .orderBy(desc(items.updatedAt))
    .limit(limit);

  return recent.map(toRecallItem);
}

export async function hybridSearchItems(
  db: RecallDb,
  params: {
    userId: string;
    query: string;
    queryEmbedding?: readonly number[] | null;
    tag?: string;
    limit?: number;
    offset?: number;
  },
): Promise<SearchResultItem[]> {
  const limit = params.limit ?? 20;
  const offset = params.offset ?? 0;
  const trimmedQuery = params.query.trim();

  if (!trimmedQuery) {
    const listed = await listItemsForUser(db, {
      userId: params.userId,
      tag: params.tag,
      limit,
      offset,
    });
    return listed.map((item) => ({ ...item, score: 1, matchReason: 'keyword' }));
  }

  const vectorLiteral =
    params.queryEmbedding && params.queryEmbedding.length === 768
      ? formatVectorLiteral(params.queryEmbedding)
      : null;

  const tagFilter = params.tag ?? null;
  const k = 60;

  const result = await db.execute(sql`
    WITH filtered AS (
      SELECT *
      FROM items
      WHERE user_id = ${params.userId}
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
      SELECT
        id,
        ROW_NUMBER() OVER (
          ORDER BY embedding <=> ${vectorLiteral}::halfvec(768) ASC
        ) AS rnk
      FROM filtered
      WHERE ${vectorLiteral}::text IS NOT NULL
        AND embedding IS NOT NULL
      LIMIT 40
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
      i.tags, i.mastery_level, i.easiness_factor, i.interval, i.repetitions, i.next_review_at,
      i.last_reviewed_at, i.embedding_status, i.embedding_error, i.version, i.deleted_at,
      i.created_at, i.updated_at,
      c.rrf_score AS score,
      c.match_reason AS match_reason
    FROM combined c
    JOIN items i ON i.id = c.id
    ORDER BY c.rrf_score DESC, i.updated_at DESC
    LIMIT ${limit}
    OFFSET ${offset}
  `);

  return (result.rows ?? []).map((row) => {
    const r = row as Record<string, unknown>;
    return {
      ...toRecallItem(r),
      score: Number(r.score ?? 0),
      matchReason: (r.match_reason as SearchMatchReason) ?? 'keyword',
    };
  });
}

export async function getTrackerStats(
  db: RecallDb,
  params: { userId: string; timezone?: string },
): Promise<TrackerStats> {
  const tz = normalizeTimezone(params.timezone);

  const [countsRes, heatmapRes, staleRes] = await Promise.all([
    db.execute(sql`
      SELECT
        COUNT(*) FILTER (WHERE mastery_level = 'new')::int AS new_count,
        COUNT(*) FILTER (WHERE mastery_level = 'practicing')::int AS practicing_count,
        COUNT(*) FILTER (WHERE mastery_level = 'confident')::int AS confident_count,
        COUNT(*)::int AS total_count,
        COUNT(*) FILTER (WHERE next_review_at <= NOW())::int AS due_today_count
      FROM items
      WHERE user_id = ${params.userId} AND deleted_at IS NULL
    `),
    db.execute(sql`
      WITH activity AS (
        SELECT (reviewed_at AT TIME ZONE ${tz})::date AS day, COUNT(*)::int AS cnt
        FROM review_logs
        WHERE user_id = ${params.userId}
          AND reviewed_at >= NOW() - INTERVAL '366 days'
        GROUP BY 1
        UNION ALL
        SELECT (created_at AT TIME ZONE ${tz})::date AS day, COUNT(*)::int AS cnt
        FROM items
        WHERE user_id = ${params.userId}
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
          eq(items.userId, params.userId),
          isNull(items.deletedAt),
          sql`COALESCE(${items.lastReviewedAt}, ${items.createdAt}) <= NOW() - INTERVAL '30 days'`,
        ),
      )
      .orderBy(sql`COALESCE(${items.lastReviewedAt}, ${items.createdAt}) ASC`)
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
      confident: Number(counts.confident_count ?? 0),
      total: Number(counts.total_count ?? 0),
    },
    heatmap,
    staleItems: staleRes.map(toRecallItem),
  };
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
    // Allow today to still have 0 if yesterday completed streak; start at today if >0, else yesterday
    let idx = (days[lastIdx]?.count ?? 0) > 0 ? lastIdx : lastIdx - 1;
    while (idx >= 0 && (days[idx]?.count ?? 0) > 0) {
      currentStreak += 1;
      idx -= 1;
    }
  }

  return { currentStreak, longestStreak, totalReviews };
}
