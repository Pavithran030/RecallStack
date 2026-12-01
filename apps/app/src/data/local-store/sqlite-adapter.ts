import {
  coalesceOutboxMutation,
  type LocalConflictRecord,
  type OutboxMutation,
  type RecallItem,
  type SyncPullChange,
} from '@recallstack/shared';
import type { SqlDriver } from '../../platform/types.js';
import { rowToOutboxMutation, rowToRecallItem, runSqliteMigrations } from './migrations.js';
import {
  CURRENT_LOCAL_SCHEMA_VERSION,
  buildRecoverySnapshotJson,
  normalizeRecallItem,
  type LocalStore,
} from './types.js';

function rowToConflict(row: Record<string, unknown>): LocalConflictRecord {
  return {
    itemId: String(row.item_id),
    mine: JSON.parse(String(row.mine_json)) as Partial<RecallItem>,
    server: normalizeRecallItem(JSON.parse(String(row.server_json)) as RecallItem),
    baseFields: JSON.parse(String(row.base_fields_json ?? '{}')) as Partial<RecallItem>,
    serverDeleted: Boolean(Number(row.server_deleted ?? 0)),
    createdAt: String(row.created_at),
  };
}

export class SqliteLocalStore implements LocalStore {
  private initialized = false;
  private initPromise: Promise<void> | null = null;

  constructor(private readonly driver: SqlDriver) {}

  async init(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = runSqliteMigrations(this.driver)
      .then(() => {
        this.initialized = true;
      })
      .catch((err) => {
        this.initPromise = null;
        throw err;
      });
    return this.initPromise;
  }

  private async upsertItemOn(tx: SqlDriver, raw: RecallItem): Promise<void> {
    const item = normalizeRecallItem(raw);
    await tx.run(
      `INSERT OR REPLACE INTO items (
        id, user_id, client_id, type, title, content, code_snippet, language,
        tags_json, private, mastery_level, easiness_factor, interval, repetitions,
        next_review_at, last_reviewed_at, embedding_status, embedding_error,
        embedding_model, version, deleted_at, created_at, updated_at, sync_state
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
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
      ],
    );
  }

  async getItems(includeDeleted: boolean = false): Promise<RecallItem[]> {
    await this.init();
    const sql = includeDeleted
      ? `SELECT * FROM items ORDER BY updated_at DESC;`
      : `SELECT * FROM items WHERE deleted_at IS NULL ORDER BY updated_at DESC;`;
    const rows = await this.driver.query(sql);
    return rows.map(rowToRecallItem);
  }

  async getItem(id: string): Promise<RecallItem | null> {
    await this.init();
    const rows = await this.driver.query(`SELECT * FROM items WHERE id = ? LIMIT 1;`, [id]);
    return rows[0] ? rowToRecallItem(rows[0]) : null;
  }

  async upsertItem(item: RecallItem): Promise<void> {
    await this.init();
    await this.upsertItemOn(this.driver, item);
  }

  async upsertItems(items: readonly RecallItem[]): Promise<void> {
    if (items.length === 0) return;
    await this.init();
    await this.driver.transaction(async (tx) => {
      for (const item of items) {
        await this.upsertItemOn(tx, item);
      }
    });
  }

  async markDeleted(id: string, deletedAt = new Date().toISOString(), version?: number): Promise<void> {
    await this.init();
    const existing = await this.getItem(id);
    if (!existing) return;
    await this.upsertItemOn(this.driver, {
      ...existing,
      title: '',
      content: '',
      codeSnippet: null,
      language: null,
      tags: [],
      deletedAt,
      updatedAt: deletedAt,
      version: version ?? existing.version + 1,
      syncState: 'pending',
    });
  }

  async removeItem(id: string): Promise<void> {
    await this.init();
    await this.driver.run(`DELETE FROM items WHERE id = ?;`, [id]);
  }

  async applyPullChanges(
    changes: readonly SyncPullChange[],
    nextCursor: string,
    protectedIds?: ReadonlySet<string>,
  ): Promise<void> {
    await this.init();
    await this.driver.transaction(async (tx) => {
      for (const change of changes) {
        if (protectedIds?.has(change.item.id)) continue;
        if (change.deleted) {
          await tx.run(`DELETE FROM items WHERE id = ?;`, [change.item.id]);
        } else {
          await this.upsertItemOn(tx, { ...change.item, syncState: 'synced' });
        }
      }
      await tx.run(`INSERT OR REPLACE INTO meta (key, value) VALUES ('lastSyncCursor', ?);`, [nextCursor]);
    });
  }

  async getOutbox(): Promise<OutboxMutation[]> {
    await this.init();
    const rows = await this.driver.query(`SELECT * FROM outbox ORDER BY created_at ASC;`);
    return rows.map(rowToOutboxMutation);
  }

  async enqueueOutbox(incoming: OutboxMutation): Promise<OutboxMutation[]> {
    await this.init();
    return await this.driver.transaction(async (tx) => {
      const rows = await tx.query(`SELECT * FROM outbox ORDER BY created_at ASC;`);
      const current = rows.map(rowToOutboxMutation);
      const merged = coalesceOutboxMutation(current, incoming);
      await tx.run(`DELETE FROM outbox;`);
      for (const mut of merged) {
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
      return merged;
    });
  }

  async saveOutbox(mutations: readonly OutboxMutation[]): Promise<void> {
    await this.init();
    await this.driver.transaction(async (tx) => {
      await tx.run(`DELETE FROM outbox;`);
      for (const mut of mutations) {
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

  async getConflicts(): Promise<LocalConflictRecord[]> {
    await this.init();
    const rows = await this.driver.query(`SELECT * FROM conflicts ORDER BY created_at ASC;`);
    return rows.map(rowToConflict);
  }

  async putConflict(conflict: LocalConflictRecord): Promise<void> {
    await this.init();
    await this.driver.run(
      `INSERT OR REPLACE INTO conflicts (
        item_id, mine_json, server_json, base_fields_json, server_deleted, created_at
      ) VALUES (?, ?, ?, ?, ?, ?);`,
      [
        conflict.itemId,
        JSON.stringify(conflict.mine),
        JSON.stringify(conflict.server),
        JSON.stringify(conflict.baseFields),
        conflict.serverDeleted ? 1 : 0,
        conflict.createdAt,
      ],
    );
  }

  async resolveConflict(itemId: string): Promise<void> {
    await this.init();
    await this.driver.run(`DELETE FROM conflicts WHERE item_id = ?;`, [itemId]);
  }

  async getMeta(key: string): Promise<string | null> {
    await this.init();
    const rows = await this.driver.query(`SELECT value FROM meta WHERE key = ? LIMIT 1;`, [key]);
    return rows[0]?.value !== undefined ? String(rows[0].value) : null;
  }

  async setMeta(key: string, value: string): Promise<void> {
    await this.init();
    await this.driver.run(`INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?);`, [key, value]);
  }

  async exportRecoverySnapshot(): Promise<string> {
    return buildRecoverySnapshotJson(this);
  }

  async clearAll(): Promise<void> {
    await this.init();
    await this.driver.transaction(async (tx) => {
      await tx.run(`DELETE FROM items;`);
      await tx.run(`DELETE FROM outbox;`);
      await tx.run(`DELETE FROM conflicts;`);
      await tx.run(`DELETE FROM meta;`);
      await tx.run(`INSERT INTO meta (key, value) VALUES ('schemaVersion', ?);`, [
        String(CURRENT_LOCAL_SCHEMA_VERSION),
      ]);
    });
  }

  async close(): Promise<void> {
    await this.driver.close?.();
  }
}
