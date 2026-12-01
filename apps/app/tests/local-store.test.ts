import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isUuid, uuidv7, type OutboxMutation, type RecallItem } from '@recallstack/shared';
import initSqlJs from 'sql.js';
import { describe, expect, it } from 'vitest';
import {
  IndexedDbLocalStore,
  LocalDowngradeError,
  SqliteLocalStore,
  type LocalStore,
} from '../src/data/local-store/index.js';
import type { SqlDriver, SqlParam } from '../src/platform/types.js';

const require = createRequire(import.meta.url);
const wasmBinary = readFileSync(require.resolve('sql.js/dist/sql-wasm.wasm'));

async function createSqlJsDriver(): Promise<{
  driver: SqlDriver;
  rawExec: (sql: string, params?: readonly SqlParam[]) => void;
}> {
  const SQL = await initSqlJs({ wasmBinary: new Uint8Array(wasmBinary) });
  const db = new SQL.Database();

  const query = async (sql: string, params?: readonly SqlParam[]) => {
    const stmt = db.prepare(sql);
    try {
      if (params && params.length > 0) {
        stmt.bind([...params]);
      }
      const rows: Record<string, unknown>[] = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as Record<string, unknown>);
      }
      return rows;
    } finally {
      stmt.free();
    }
  };

  const run = async (sql: string, params?: readonly SqlParam[]) => {
    db.run(sql, params ? [...params] : undefined);
  };

  let txDepth = 0;
  const driver: SqlDriver = {
    query,
    run,
    async transaction<T>(fn: (tx: SqlDriver) => Promise<T>): Promise<T> {
      if (txDepth > 0) {
        return fn(driver);
      }
      txDepth += 1;
      db.run('BEGIN IMMEDIATE;');
      try {
        const res = await fn(driver);
        db.run('COMMIT;');
        return res;
      } catch (err) {
        db.run('ROLLBACK;');
        throw err;
      } finally {
        txDepth -= 1;
      }
    },
    async close() {
      db.close();
    },
  };

  return {
    driver,
    rawExec: (sql: string, params?: readonly SqlParam[]) => db.run(sql, params ? [...params] : undefined),
  };
}

function makeItem(overrides: Partial<RecallItem> = {}): RecallItem {
  const now = new Date().toISOString();
  return {
    id: overrides.id ?? uuidv7(),
    userId: 'u1',
    clientId: null,
    type: 'hint',
    title: 'Git rebase interactive',
    content: 'Squash work-in-progress commits cleanly',
    codeSnippet: 'git rebase -i HEAD~3',
    language: 'bash',
    tags: ['git'],
    private: false,
    masteryLevel: 'new',
    easinessFactor: 2.5,
    interval: 0,
    repetitions: 0,
    nextReviewAt: now,
    lastReviewedAt: null,
    embeddingStatus: 'pending',
    embeddingError: null,
    embeddingModel: null,
    version: 1,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
    syncState: 'synced',
    ...overrides,
  };
}

let dbSeq = 0;

describe.each(['indexeddb', 'sqlite'] as const)('LocalStore shared contract (%s)', (backend) => {
  async function createStore(): Promise<LocalStore> {
    if (backend === 'indexeddb') {
      dbSeq += 1;
      const store = new IndexedDbLocalStore(`recallstack_contract_${dbSeq}_${Date.now()}`);
      await store.init();
      return store;
    }
    const { driver } = await createSqlJsDriver();
    const store = new SqliteLocalStore(driver);
    await store.init();
    return store;
  }

  it('persists CRUD, coalesces outbox mutations, protects pending items during pull, and exports rescue JSON', async () => {
    const store = await createStore();
    const idA = uuidv7();
    const idB = uuidv7();

    const itemA = makeItem({ id: idA, title: 'Pending draft' });
    const itemB = makeItem({ id: idB, title: 'Server clean item' });
    await store.upsertItems([itemA, itemB]);

    // Enqueue create + edit for itemA -> coalesced into single create
    const now = new Date().toISOString();
    const mut1: OutboxMutation = {
      id: uuidv7(),
      entityId: idA,
      kind: 'create',
      payload: { type: 'hint', title: 'Pending draft', content: 'v1' },
      attempts: 0,
      createdAt: now,
      nextRetryAt: now,
    };
    const mut2: OutboxMutation = {
      id: uuidv7(),
      entityId: idA,
      kind: 'update',
      baseVersion: 1,
      baseFields: { title: 'Pending draft' },
      payload: { title: 'Pending draft edited locally' },
      attempts: 0,
      createdAt: now,
      nextRetryAt: now,
    };
    await store.enqueueOutbox(mut1);
    const outbox = await store.enqueueOutbox(mut2);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]?.kind).toBe('create');
    expect(outbox[0]?.payload.title).toBe('Pending draft edited locally');

    // applyPullChanges leaves protected pending idA untouched while deleting tombstoned idB
    await store.applyPullChanges(
      [
        { item: { ...itemA, title: 'Old server version' }, deleted: false },
        { item: { ...itemB, title: '', content: '', deletedAt: now }, deleted: true },
      ],
      'cursor-v1',
      new Set([idA]),
    );

    const fetchedA = await store.getItem(idA);
    expect(fetchedA?.title).toBe('Pending draft');
    expect(await store.getItem(idB)).toBeNull();
    expect(await store.getMeta('lastSyncCursor')).toBe('cursor-v1');

    // Conflict tracking & recovery snapshot
    await store.putConflict({
      itemId: idA,
      mine: { title: 'Mine' },
      server: { ...itemA, title: 'Theirs', version: 2 },
      baseFields: { title: 'Base' },
      serverDeleted: false,
      createdAt: now,
    });
    expect(await store.getConflicts()).toHaveLength(1);

    const snapshot = JSON.parse(await store.exportRecoverySnapshot()) as {
      schemaVersion: number;
      items: RecallItem[];
      outbox: OutboxMutation[];
      conflicts: unknown[];
    };
    expect(snapshot.schemaVersion).toBe(3);
    expect(snapshot.items).toHaveLength(1);
    expect(snapshot.outbox).toHaveLength(1);
    expect(snapshot.conflicts).toHaveLength(1);

    await store.clearAll();
    expect(await store.getItems()).toHaveLength(0);
    expect(await store.getOutbox()).toHaveLength(0);
    await store.close?.();
  });
});

describe('Local schema migrations v1 -> v2 -> v3 & downgrade guard (X-03)', () => {
  it('migrates legacy v1 non-UUID IndexedDB rows to UUIDv7 + throws LocalDowngradeError on newer schema', async () => {
    dbSeq += 1;
    const name = `recallstack_mig_idb_${dbSeq}`;

    // Seed v1 database with legacy string ID and missing `private` flag
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('items', { keyPath: 'id' });
        db.createObjectStore('outbox', { keyPath: 'id' });
        db.createObjectStore('conflicts', { keyPath: 'itemId' });
        db.createObjectStore('meta', { keyPath: 'key' });
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(['items', 'outbox'], 'readwrite');
        tx.objectStore('items').put({
          id: 'local-seed-git-soft-reset',
          userId: 'local',
          type: 'hint',
          title: 'Legacy item',
          content: 'Keep content safe',
          tags: ['git'],
          masteryLevel: 'new',
          easinessFactor: 2.5,
          interval: 0,
          repetitions: 0,
          nextReviewAt: '2026-11-30T00:00:00.000Z',
          embeddingStatus: 'pending',
          version: 1,
          createdAt: '2026-11-01T00:00:00.000Z',
          updatedAt: '2026-11-01T00:00:00.000Z',
        });
        tx.objectStore('outbox').put({
          id: 'mut-legacy-1',
          entityId: 'local-seed-git-soft-reset',
          kind: 'update',
          baseVersion: 1,
          payload: { id: 'local-seed-git-soft-reset', title: 'Renamed legacy' },
          attempts: 0,
          createdAt: '2026-11-02T00:00:00.000Z',
          nextRetryAt: '2026-11-02T00:00:00.000Z',
        });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });

    const store = new IndexedDbLocalStore(name);
    await store.init();
    const migratedItems = await store.getItems();
    const migratedOutbox = await store.getOutbox();
    expect(migratedItems).toHaveLength(1);
    expect(isUuid(migratedItems[0]!.id)).toBe(true);
    expect(migratedItems[0]!.private).toBe(false);
    expect(migratedOutbox[0]!.entityId).toBe(migratedItems[0]!.id);
    expect(migratedOutbox[0]!.payload.id).toBe(migratedItems[0]!.id);
    expect(await store.getMeta('schemaVersion')).toBe('3');

    // Simulate opening a newer schema version in meta -> triggers LocalDowngradeError
    await store.setMeta('schemaVersion', '99');
    await store.close();

    const downgradedStore = new IndexedDbLocalStore(name);
    await expect(downgradedStore.init()).rejects.toBeInstanceOf(LocalDowngradeError);
  });

  it('migrates legacy v1 SQLite schema & converts non-UUID rows to UUIDv7 inside a transaction', async () => {
    const { driver, rawExec } = await createSqlJsDriver();
    rawExec(`
      CREATE TABLE items (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        client_id TEXT,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        code_snippet TEXT,
        language TEXT,
        tags_json TEXT NOT NULL,
        mastery_level TEXT NOT NULL,
        easiness_factor REAL NOT NULL,
        interval INTEGER NOT NULL,
        repetitions INTEGER NOT NULL,
        next_review_at TEXT NOT NULL,
        last_reviewed_at TEXT,
        embedding_status TEXT NOT NULL,
        embedding_error TEXT,
        version INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE outbox (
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
      );
    `);
    rawExec(
      `INSERT INTO items (id, user_id, type, title, content, tags_json, mastery_level, easiness_factor, interval, repetitions, next_review_at, embedding_status, version, created_at, updated_at)
       VALUES ('local-old-1', 'local', 'hint', 'Legacy SQL', 'Preserved content', '["sql"]', 'new', 2.5, 0, 0, '2026-11-01T00:00:00.000Z', 'pending', 1, '2026-11-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z');`,
    );

    const store = new SqliteLocalStore(driver);
    await store.init();
    const items = await store.getItems();
    expect(items).toHaveLength(1);
    expect(isUuid(items[0]!.id)).toBe(true);
    expect(items[0]!.private).toBe(false);
    expect(items[0]!.syncState).toBe('synced');
    expect(await store.getMeta('schemaVersion')).toBe('3');

    await store.setMeta('schemaVersion', '42');
    const downgraded = new SqliteLocalStore(driver);
    await expect(downgraded.init()).rejects.toBeInstanceOf(LocalDowngradeError);
    await store.close();
  });
});
