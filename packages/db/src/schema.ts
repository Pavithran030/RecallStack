import { sql } from 'drizzle-orm';
import {
  boolean,
  customType,
  date,
  halfvec,
  index,
  integer,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const tsvector = customType<{ data: string }>({
  dataType() {
    return 'tsvector';
  },
});

export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const session = pgTable('session', {
  id: text('id').primaryKey(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  token: text('token').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
});

export const account = pgTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
  scope: text('scope'),
  password: text('password'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const items = pgTable(
  'items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    clientId: text('client_id'),
    type: text('type').$type<'hint' | 'note'>().notNull().default('hint'),
    title: text('title').notNull(),
    content: text('content').notNull(),
    codeSnippet: text('code_snippet'),
    language: text('language'),
    tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
    pinned: boolean('pinned').notNull().default(false),
    collection: text('collection'),
    template: text('template').$type<
      'blank' | 'study-card' | 'book-highlight' | 'meeting-note' | 'checklist' | 'reference'
    >(),
    private: boolean('private').notNull().default(false),
    masteryLevel: text('mastery_level')
      .$type<'new' | 'practicing' | 'relearning' | 'confident'>()
      .notNull()
      .default('new'),
    easinessFactor: real('easiness_factor').notNull().default(2.5),
    interval: integer('interval').notNull().default(0),
    repetitions: integer('repetitions').notNull().default(0),
    nextReviewAt: timestamp('next_review_at', { withTimezone: true }).notNull().defaultNow(),
    lastReviewedAt: timestamp('last_reviewed_at', { withTimezone: true }),
    embedding: halfvec('embedding', { dimensions: 768 }),
    embeddingStatus: text('embedding_status')
      .$type<'pending' | 'ready' | 'failed'>()
      .notNull()
      .default('pending'),
    embeddingError: text('embedding_error'),
    embeddingModel: text('embedding_model'),
    embeddingContentHash: text('embedding_content_hash'),
    embeddingAttempts: integer('embedding_attempts').notNull().default(0),
    searchVector: tsvector('search_vector'),
    version: integer('version').notNull().default(1),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('items_user_id_uidx').on(table.userId, table.id),
    uniqueIndex('items_user_client_id_uidx')
      .on(table.userId, table.clientId)
      .where(sql`${table.clientId} IS NOT NULL`),
    // Non-partial change feed index so tombstones are included cleanly in /api/sync/pull (S-01)
    index('items_user_changes_idx').on(table.userId, table.updatedAt, table.id),
    index('items_user_next_review_idx')
      .on(table.userId, table.nextReviewAt)
      .where(sql`${table.deletedAt} IS NULL`),
    index('items_user_updated_idx')
      .on(table.userId, table.updatedAt)
      .where(sql`${table.deletedAt} IS NULL`),
    index('items_user_pinned_idx')
      .on(table.userId, table.pinned, table.updatedAt)
      .where(sql`${table.deletedAt} IS NULL`),
    index('items_tags_gin_idx').using('gin', table.tags),
    index('items_search_vector_gin_idx').using('gin', table.searchVector),
    index('items_embedding_hnsw_idx')
      .using('hnsw', table.embedding.op('halfvec_cosine_ops'))
      .where(sql`${table.embedding} IS NOT NULL AND ${table.deletedAt} IS NULL AND ${table.embeddingStatus} = 'ready'`),
  ],
);

export const reviewLogs = pgTable(
  'review_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    idempotencyKey: text('idempotency_key').notNull(),
    quality: integer('quality').$type<1 | 3 | 5>().notNull(),
    previousMastery: text('previous_mastery')
      .$type<'new' | 'practicing' | 'relearning' | 'confident'>()
      .notNull(),
    newMastery: text('new_mastery')
      .$type<'new' | 'practicing' | 'relearning' | 'confident'>()
      .notNull(),
    previousInterval: integer('previous_interval').notNull(),
    newInterval: integer('new_interval').notNull(),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('review_logs_user_idempotency_uidx').on(table.userId, table.idempotencyKey),
    index('review_logs_user_reviewed_at_idx').on(table.userId, table.reviewedAt),
    index('review_logs_item_id_idx').on(table.itemId),
  ],
);

export const embeddingUsage = pgTable(
  'embedding_usage',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    day: date('day').notNull(),
    count: integer('count').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.userId, table.day] })],
);

export const rateLimits = pgTable(
  'rate_limits',
  {
    key: text('key').notNull(),
    windowStart: timestamp('window_start', { withTimezone: true }).notNull(),
    count: integer('count').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.key, table.windowStart] })],
);

export const clientErrors = pgTable(
  'client_errors',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id'),
    route: text('route').notNull(),
    message: text('message').notNull(),
    stack: text('stack'),
    clientVersion: text('client_version'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('client_errors_created_at_idx').on(table.createdAt)],
);

export const schema = {
  user,
  session,
  account,
  verification,
  items,
  reviewLogs,
  embeddingUsage,
  rateLimits,
  clientErrors,
};
