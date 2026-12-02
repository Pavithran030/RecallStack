import {
  coalesceOutboxMutation,
  type LocalConflictRecord,
  type OutboxMutation,
  type RecallItem,
  type SyncPullChange,
} from '@recallstack/shared';
import {
  CURRENT_LOCAL_SCHEMA_VERSION,
  LocalDowngradeError,
  buildRecoverySnapshotJson,
  convertLegacyIdsToUuidv7,
  normalizeRecallItem,
  type LocalStore,
} from './types.js';

const STORE_ITEMS = 'items';
const STORE_OUTBOX = 'outbox';
const STORE_CONFLICTS = 'conflicts';
const STORE_META = 'meta';

interface MetaRecord {
  key: string;
  value: string;
}

function idbRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function idbTxDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export class IndexedDbLocalStore implements LocalStore {
  private db: IDBDatabase | null = null;
  private initPromise: Promise<void> | null = null;

  constructor(private readonly dbName: string = 'recallstack_vault') {}

  private async ensureDb(): Promise<IDBDatabase> {
    if (this.db) return this.db;
    await this.init();
    if (!this.db) {
      throw new Error('IndexedDB initialization did not open database');
    }
    return this.db;
  }

  async init(): Promise<void> {
    if (this.db) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = this.openAndMigrate().catch((err) => {
      this.initPromise = null;
      throw err;
    });
    return this.initPromise;
  }

  private async openAndMigrate(): Promise<void> {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(this.dbName, CURRENT_LOCAL_SCHEMA_VERSION);
      request.onupgradeneeded = () => {
        const upgradeDb = request.result;
        if (!upgradeDb.objectStoreNames.contains(STORE_ITEMS)) {
          upgradeDb.createObjectStore(STORE_ITEMS, { keyPath: 'id' });
        }
        if (!upgradeDb.objectStoreNames.contains(STORE_OUTBOX)) {
          upgradeDb.createObjectStore(STORE_OUTBOX, { keyPath: 'id' });
        }
        if (!upgradeDb.objectStoreNames.contains(STORE_CONFLICTS)) {
          upgradeDb.createObjectStore(STORE_CONFLICTS, { keyPath: 'itemId' });
        }
        if (!upgradeDb.objectStoreNames.contains(STORE_META)) {
          upgradeDb.createObjectStore(STORE_META, { keyPath: 'key' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        const err = request.error;
        if (err && err.name === 'VersionError') {
          reject(new LocalDowngradeError(CURRENT_LOCAL_SCHEMA_VERSION + 1, CURRENT_LOCAL_SCHEMA_VERSION));
          return;
        }
        reject(err ?? new Error('Failed to open IndexedDB'));
      };
    });

    this.db = db;

    // Logical forward-only data migration + downgrade guard (X-03)
    const tx = db.transaction([STORE_ITEMS, STORE_OUTBOX, STORE_META], 'readwrite');
    const metaStore = tx.objectStore(STORE_META);
    const itemsStore = tx.objectStore(STORE_ITEMS);
    const outboxStore = tx.objectStore(STORE_OUTBOX);

    const savedVerRec = (await idbRequest(metaStore.get('schemaVersion'))) as MetaRecord | undefined;
    const rawItems = (await idbRequest(itemsStore.getAll())) as Array<Partial<RecallItem> & { id: string }>;
    const rawOutbox = (await idbRequest(outboxStore.getAll())) as OutboxMutation[];

    const currentVersion = savedVerRec
      ? Number(savedVerRec.value)
      : rawItems.length > 0
        ? 1
        : 0;

    if (currentVersion > CURRENT_LOCAL_SCHEMA_VERSION) {
      tx.abort();
      await this.close();
      throw new LocalDowngradeError(currentVersion, CURRENT_LOCAL_SCHEMA_VERSION);
    }

    if (currentVersion < 2 && (rawItems.length > 0 || rawOutbox.length > 0)) {
      const { items: migratedItems, outbox: migratedOutbox } = convertLegacyIdsToUuidv7(
        rawItems,
        rawOutbox,
      );
      itemsStore.clear();
      for (const item of migratedItems) {
        itemsStore.put(item);
      }
      outboxStore.clear();
      for (const mut of migratedOutbox) {
        outboxStore.put(mut);
      }
    }

    if (currentVersion < CURRENT_LOCAL_SCHEMA_VERSION) {
      metaStore.put({ key: 'schemaVersion', value: String(CURRENT_LOCAL_SCHEMA_VERSION) });
    }

    await idbTxDone(tx);
  }

  async getItems(includeDeleted: boolean = false): Promise<RecallItem[]> {
    const db = await this.ensureDb();
    const tx = db.transaction(STORE_ITEMS, 'readonly');
    const all = (await idbRequest(tx.objectStore(STORE_ITEMS).getAll())) as RecallItem[];
    return all
      .map(normalizeRecallItem)
      .filter((item) => (includeDeleted ? true : item.deletedAt === null))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }

  async getItem(id: string): Promise<RecallItem | null> {
    const db = await this.ensureDb();
    const tx = db.transaction(STORE_ITEMS, 'readonly');
    const found = (await idbRequest(tx.objectStore(STORE_ITEMS).get(id))) as RecallItem | undefined;
    return found ? normalizeRecallItem(found) : null;
  }

  async upsertItem(item: RecallItem): Promise<void> {
    await this.upsertItems([item]);
  }

  async upsertItems(items: readonly RecallItem[]): Promise<void> {
    if (items.length === 0) return;
    const db = await this.ensureDb();
    const tx = db.transaction(STORE_ITEMS, 'readwrite');
    const store = tx.objectStore(STORE_ITEMS);
    for (const item of items) {
      store.put(normalizeRecallItem(item));
    }
    await idbTxDone(tx);
  }

  async markDeleted(id: string, deletedAt = new Date().toISOString(), version?: number): Promise<void> {
    const db = await this.ensureDb();
    const tx = db.transaction(STORE_ITEMS, 'readwrite');
    const store = tx.objectStore(STORE_ITEMS);
    const existing = (await idbRequest(store.get(id))) as RecallItem | undefined;
    if (existing) {
      store.put({
        ...normalizeRecallItem(existing),
        title: '',
        content: '',
        codeSnippet: null,
        language: null,
        tags: [],
        pinned: false,
        collection: null,
        template: null,
        deletedAt,
        updatedAt: deletedAt,
        version: version ?? existing.version + 1,
        syncState: 'pending',
      });
    }
    await idbTxDone(tx);
  }

  async removeItem(id: string): Promise<void> {
    const db = await this.ensureDb();
    const tx = db.transaction(STORE_ITEMS, 'readwrite');
    tx.objectStore(STORE_ITEMS).delete(id);
    await idbTxDone(tx);
  }

  async applyPullChanges(
    changes: readonly SyncPullChange[],
    nextCursor: string,
    protectedIds?: ReadonlySet<string>,
  ): Promise<void> {
    const db = await this.ensureDb();
    const tx = db.transaction([STORE_ITEMS, STORE_META], 'readwrite');
    const itemsStore = tx.objectStore(STORE_ITEMS);

    for (const change of changes) {
      if (protectedIds?.has(change.item.id)) continue;
      if (change.deleted) {
        itemsStore.delete(change.item.id);
      } else {
        itemsStore.put({
          ...normalizeRecallItem(change.item),
          syncState: 'synced',
        });
      }
    }

    tx.objectStore(STORE_META).put({ key: 'lastSyncCursor', value: nextCursor });
    await idbTxDone(tx);
  }

  async getOutbox(): Promise<OutboxMutation[]> {
    const db = await this.ensureDb();
    const tx = db.transaction(STORE_OUTBOX, 'readonly');
    const all = (await idbRequest(tx.objectStore(STORE_OUTBOX).getAll())) as OutboxMutation[];
    return all.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  }

  async enqueueOutbox(incoming: OutboxMutation): Promise<OutboxMutation[]> {
    const db = await this.ensureDb();
    const tx = db.transaction(STORE_OUTBOX, 'readwrite');
    const store = tx.objectStore(STORE_OUTBOX);
    const current = ((await idbRequest(store.getAll())) as OutboxMutation[]).sort(
      (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
    );
    const merged = coalesceOutboxMutation(current, incoming);
    store.clear();
    for (const mut of merged) {
      store.put(mut);
    }
    await idbTxDone(tx);
    return merged;
  }

  async saveOutbox(mutations: readonly OutboxMutation[]): Promise<void> {
    const db = await this.ensureDb();
    const tx = db.transaction(STORE_OUTBOX, 'readwrite');
    const store = tx.objectStore(STORE_OUTBOX);
    store.clear();
    for (const mut of mutations) {
      store.put(mut);
    }
    await idbTxDone(tx);
  }

  async getConflicts(): Promise<LocalConflictRecord[]> {
    const db = await this.ensureDb();
    const tx = db.transaction(STORE_CONFLICTS, 'readonly');
    const all = (await idbRequest(tx.objectStore(STORE_CONFLICTS).getAll())) as LocalConflictRecord[];
    return all.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  }

  async putConflict(conflict: LocalConflictRecord): Promise<void> {
    const db = await this.ensureDb();
    const tx = db.transaction(STORE_CONFLICTS, 'readwrite');
    tx.objectStore(STORE_CONFLICTS).put(conflict);
    await idbTxDone(tx);
  }

  async resolveConflict(itemId: string): Promise<void> {
    const db = await this.ensureDb();
    const tx = db.transaction(STORE_CONFLICTS, 'readwrite');
    tx.objectStore(STORE_CONFLICTS).delete(itemId);
    await idbTxDone(tx);
  }

  async getMeta(key: string): Promise<string | null> {
    const db = await this.ensureDb();
    const tx = db.transaction(STORE_META, 'readonly');
    const rec = (await idbRequest(tx.objectStore(STORE_META).get(key))) as MetaRecord | undefined;
    return rec?.value ?? null;
  }

  async setMeta(key: string, value: string): Promise<void> {
    const db = await this.ensureDb();
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put({ key, value });
    await idbTxDone(tx);
  }

  async exportRecoverySnapshot(): Promise<string> {
    return buildRecoverySnapshotJson(this);
  }

  async clearAll(): Promise<void> {
    const db = await this.ensureDb();
    const tx = db.transaction([STORE_ITEMS, STORE_OUTBOX, STORE_CONFLICTS, STORE_META], 'readwrite');
    tx.objectStore(STORE_ITEMS).clear();
    tx.objectStore(STORE_OUTBOX).clear();
    tx.objectStore(STORE_CONFLICTS).clear();
    const metaStore = tx.objectStore(STORE_META);
    metaStore.clear();
    metaStore.put({ key: 'schemaVersion', value: String(CURRENT_LOCAL_SCHEMA_VERSION) });
    await idbTxDone(tx);
  }

  async close(): Promise<void> {
    if (this.db) {
      this.db.close();
      this.db = null;
      this.initPromise = null;
    }
  }
}
