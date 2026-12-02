import type { OutboxMutation, RecallItem } from '@recallstack/shared';
import type { SqlDriver } from '../../platform/types.js';
import {
  CURRENT_LOCAL_SCHEMA_VERSION,
  LocalDowngradeError,
  convertLegacyIdsToUuidv7,
  normalizeRecallItem,
} from './types.js';

export const SQL_BASE_TABLES = [
  `CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    client_id TEXT,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    code_snippet TEXT,
    language TEXT,
    tags_json TEXT NOT NULL,
    private INTEGER NOT NULL DEFAULT 0,
    pinned INTEGER NOT NULL DEFAULT 0,
    collection TEXT,
    template TEXT,
    mastery_level TEXT NOT NULL,
    easiness_factor REAL NOT NULL,
    interval INTEGER NOT NULL,
    repetitions INTEGER NOT NULL,
    next_review_at TEXT NOT NULL,
    last_reviewed_at TEXT,
    embedding_status TEXT NOT NULL,
    embedding_error TEXT,
    embedding_model TEXT,
    version INTEGER NOT NULL DEFAULT 1,
    deleted_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    sync_state TEXT NOT NULL DEFAULT 'synced'
  );`,
  `CREATE TABLE IF NOT EXISTS outbox (
    id TEXT PRIMARY KEY,
    entity_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    base_version INTEGER,
    base_fields_json TEXT,
    payload_json TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    next_retry_at TEXT NOT NULL,
    last_error TEXT
  );`,
  `CREATE TABLE IF NOT EXISTS conflicts (
    item_id TEXT PRIMARY KEY,
    mine_json TEXT NOT NULL,
    server_json TEXT NOT NULL,
    base_fields_json TEXT NOT NULL,
    server_deleted INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );`,
];

async function getSqliteColumns(driver: SqlDriver, table: string): Promise<Set<string>> {
  const rows = await driver.query(`PRAGMA table_info(${table});`);
  return new Set(rows.map((r) => String(r.name ?? '')));
}

export const SQLITE_UPSERT_ITEM_SQL = `INSERT OR REPLACE INTO items (
  id, user_id, client_id, type, title, content, code_snippet, language,
  tags_json, private, pinned, collection, template,
  mastery_level, easiness_factor, interval, repetitions,
  next_review_at, last_reviewed_at, embedding_status, embedding_error,
  embedding_model, version, deleted_at, created_at, updated_at, sync_state
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`;

export function recallItemToSqlParams(item: RecallItem): Array<string | number | null> {
  return [
    item.id,
    item.userId,
    item.clientId ?? null,
    item.type,
    item.title,
    item.content,
    item.codeSnippet ?? null,
    item.language ?? null,
    JSON.stringify(item.tags),
    item.private ? 1 : 0,
    item.pinned ? 1 : 0,
    item.collection ?? null,
    item.template ?? null,
    item.masteryLevel,
    item.easinessFactor,
    item.interval,
    item.repetitions,
    item.nextReviewAt,
    item.lastReviewedAt ?? null,
    item.embeddingStatus,
    item.embeddingError ?? null,
    item.embeddingModel ?? null,
    item.version,
    item.deletedAt ?? null,
    item.createdAt,
    item.updatedAt,
    item.syncState ?? 'synced',
  ];
}

export function rowToRecallItem(row: Record<string, unknown>): RecallItem {
  let tags: string[] = [];
  try {
    const parsed = JSON.parse(String(row.tags_json ?? '[]'));
    if (Array.isArray(parsed)) tags = parsed.map(String);
  } catch {
    tags = [];
  }

  return normalizeRecallItem({
    id: String(row.id),
    userId: String(row.user_id ?? 'local'),
    clientId: row.client_id ? String(row.client_id) : null,
    type: row.type === 'note' ? 'note' : 'hint',
    title: String(row.title ?? ''),
    content: String(row.content ?? ''),
    codeSnippet: row.code_snippet ? String(row.code_snippet) : null,
    language: row.language ? String(row.language) : null,
    tags,
    private: Boolean(Number(row.private ?? 0)),
    pinned: Boolean(Number(row.pinned ?? 0)),
    collection: row.collection ? String(row.collection) : null,
    template: (row.template as RecallItem['template']) ?? null,
    masteryLevel: (row.mastery_level as RecallItem['masteryLevel']) ?? 'new',
    easinessFactor: Number(row.easiness_factor ?? 2.5),
    interval: Number(row.interval ?? 0),
    repetitions: Number(row.repetitions ?? 0),
    nextReviewAt: String(row.next_review_at ?? new Date().toISOString()),
    lastReviewedAt: row.last_reviewed_at ? String(row.last_reviewed_at) : null,
    embeddingStatus: (row.embedding_status as RecallItem['embeddingStatus']) ?? 'pending',
    embeddingError: row.embedding_error ? String(row.embedding_error) : null,
    embeddingModel: row.embedding_model ? String(row.embedding_model) : null,
    version: Number(row.version ?? 1),
    deletedAt: row.deleted_at ? String(row.deleted_at) : null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
    syncState: (row.sync_state as RecallItem['syncState']) ?? 'synced',
  });
}

export function rowToOutboxMutation(row: Record<string, unknown>): OutboxMutation {
  return {
    id: String(row.id),
    entityId: String(row.entity_id),
    kind: row.kind as OutboxMutation['kind'],
    baseVersion: row.base_version !== null && row.base_version !== undefined ? Number(row.base_version) : undefined,
    baseFields: row.base_fields_json ? (JSON.parse(String(row.base_fields_json)) as Partial<RecallItem>) : undefined,
    payload: JSON.parse(String(row.payload_json ?? '{}')) as Record<string, unknown>,
    attempts: Number(row.attempts ?? 0),
    createdAt: String(row.created_at),
    nextRetryAt: String(row.next_retry_at),
    lastError: row.last_error ? String(row.last_error) : undefined,
  };
}

/**
 * Forward-only numbered SQLite schema migrations (v1 -> v2 -> v3) matching IndexedDB parity.
 */
export async function runSqliteMigrations(driver: SqlDriver): Promise<void> {
  await driver.run(SQL_BASE_TABLES[0]!);
  const metaTables = await driver.query(`SELECT name FROM sqlite_master WHERE type='table' AND name='items';`);
  const hasExistingItemsTable = metaTables.length > 0;

  const verRows = await driver.query(`SELECT value FROM meta WHERE key = 'schemaVersion';`);
  const currentVersion = verRows[0]?.value !== undefined
    ? Number(verRows[0].value)
    : hasExistingItemsTable
      ? 1
      : 0;

  if (currentVersion > CURRENT_LOCAL_SCHEMA_VERSION) {
    throw new LocalDowngradeError(currentVersion, CURRENT_LOCAL_SCHEMA_VERSION);
  }

  for (const ddl of SQL_BASE_TABLES) {
    await driver.run(ddl);
  }

  if (hasExistingItemsTable && currentVersion < CURRENT_LOCAL_SCHEMA_VERSION) {
    const cols = await getSqliteColumns(driver, 'items');
    if (!cols.has('private')) {
      await driver.run(`ALTER TABLE items ADD COLUMN private INTEGER NOT NULL DEFAULT 0;`);
    }
    if (!cols.has('sync_state')) {
      await driver.run(`ALTER TABLE items ADD COLUMN sync_state TEXT NOT NULL DEFAULT 'synced';`);
    }
    if (!cols.has('embedding_model')) {
      await driver.run(`ALTER TABLE items ADD COLUMN embedding_model TEXT;`);
    }
    if (!cols.has('pinned')) {
      await driver.run(`ALTER TABLE items ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;`);
    }
    if (!cols.has('collection')) {
      await driver.run(`ALTER TABLE items ADD COLUMN collection TEXT;`);
    }
    if (!cols.has('template')) {
      await driver.run(`ALTER TABLE items ADD COLUMN template TEXT;`);
    }
  }

  if (currentVersion < 2) {
    const existingItems = (await driver.query(`SELECT * FROM items;`)).map(rowToRecallItem);
    const existingOutbox = (await driver.query(`SELECT * FROM outbox;`)).map(rowToOutboxMutation);
    const { items: migratedItems, outbox: migratedOutbox, idMap } = convertLegacyIdsToUuidv7(
      existingItems,
      existingOutbox,
    );

    if (idMap.size > 0) {
      await driver.transaction(async (tx) => {
        for (const [oldId] of idMap.entries()) {
          await tx.run(`DELETE FROM items WHERE id = ?;`, [oldId]);
        }
        for (const item of migratedItems) {
          await tx.run(SQLITE_UPSERT_ITEM_SQL, recallItemToSqlParams(item));
        }
        await tx.run(`DELETE FROM outbox;`);
        for (const mut of migratedOutbox) {
          await tx.run(
            `INSERT INTO outbox (
              id, entity_id, kind, base_version, base_fields_json, payload_json,
              attempts, created_at, next_retry_at, last_error
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
            [
              mut.id,
              mut.entityId,
              mut.kind,
              mut.baseVersion ?? null,
              mut.baseFields ? JSON.stringify(mut.baseFields) : null,
              JSON.stringify(mut.payload),
              mut.attempts,
              mut.createdAt,
              mut.nextRetryAt,
              mut.lastError ?? null,
            ],
          );
        }
      });
    }
  }

  if (currentVersion < CURRENT_LOCAL_SCHEMA_VERSION) {
    await driver.run(
      `INSERT OR REPLACE INTO meta (key, value) VALUES ('schemaVersion', ?);`,
      [String(CURRENT_LOCAL_SCHEMA_VERSION)],
    );
  }
}
