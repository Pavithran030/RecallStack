import type { OutboxMutation, RecallItem } from '@recallstack/shared';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { LocalStore } from './types.js';

interface RecallIndexedDb extends DBSchema {
  items: {
    key: string;
    value: RecallItem;
  };
  outbox: {
    key: string;
    value: OutboxMutation;
  };
  meta: {
    key: string;
    value: { key: string; value: string };
  };
}

const DB_NAME = 'recallstack-local-v1';
const DB_VERSION = 1;

function createMemoryStore(): LocalStore {
  const itemMap = new Map<string, RecallItem>();
  let outbox: OutboxMutation[] = [];
  const metaMap = new Map<string, string>();

  return {
    async getItems() {
      return [...itemMap.values()].filter((i) => !i.deletedAt);
    },
    async saveItems(items) {
      for (const item of items) itemMap.set(item.id, item);
    },
    async upsertItem(item) {
      itemMap.set(item.id, item);
    },
    async removeItem(id) {
      itemMap.delete(id);
    },
    async replaceServerSnapshot(serverItems) {
      const serverIds = new Set(serverItems.map((i) => i.id));
      for (const [id, existing] of itemMap.entries()) {
        if (!existing.id.startsWith('local-') && !serverIds.has(id)) {
          itemMap.delete(id);
        }
      }
      for (const item of serverItems) {
        itemMap.set(item.id, item);
      }
    },
    async getOutbox() {
      return [...outbox];
    },
    async saveOutbox(mutations) {
      outbox = [...mutations];
    },
    async getMeta(key) {
      return metaMap.get(key) ?? null;
    },
    async setMeta(key, value) {
      metaMap.set(key, value);
    },
    async clearAll() {
      itemMap.clear();
      outbox = [];
      metaMap.clear();
    },
  };
}

/**
 * Create an IndexedDB-backed local store for Web browsers, falling back to memory if blocked.
 */
export function createWebLocalStore(): LocalStore {
  if (typeof indexedDB === 'undefined') {
    return createMemoryStore();
  }

  let dbPromise: Promise<IDBPDatabase<RecallIndexedDb>> | null = null;

  const getDb = () => {
    if (!dbPromise) {
      dbPromise = openDB<RecallIndexedDb>(DB_NAME, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains('items')) {
            db.createObjectStore('items', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('outbox')) {
            db.createObjectStore('outbox', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('meta')) {
            db.createObjectStore('meta', { keyPath: 'key' });
          }
        },
      });
    }
    return dbPromise;
  };

  return {
    async getItems() {
      const db = await getDb();
      const all = await db.getAll('items');
      return all.filter((i) => !i.deletedAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async saveItems(items) {
      const db = await getDb();
      const tx = db.transaction('items', 'readwrite');
      for (const item of items) {
        await tx.store.put(item);
      }
      await tx.done;
    },
    async upsertItem(item) {
      const db = await getDb();
      await db.put('items', item);
    },
    async removeItem(id) {
      const db = await getDb();
      await db.delete('items', id);
    },
    async replaceServerSnapshot(serverItems) {
      const db = await getDb();
      const tx = db.transaction('items', 'readwrite');
      const current = await tx.store.getAll();
      const serverIds = new Set(serverItems.map((i) => i.id));
      for (const existing of current) {
        if (!existing.id.startsWith('local-') && !serverIds.has(existing.id)) {
          await tx.store.delete(existing.id);
        }
      }
      for (const item of serverItems) {
        await tx.store.put(item);
      }
      await tx.done;
    },
    async getOutbox() {
      const db = await getDb();
      const rows = await db.getAll('outbox');
      return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },
    async saveOutbox(mutations) {
      const db = await getDb();
      const tx = db.transaction('outbox', 'readwrite');
      await tx.store.clear();
      for (const mut of mutations) {
        await tx.store.put(mut);
      }
      await tx.done;
    },
    async getMeta(key) {
      const db = await getDb();
      const row = await db.get('meta', key);
      return row?.value ?? null;
    },
    async setMeta(key, value) {
      const db = await getDb();
      await db.put('meta', { key, value });
    },
    async clearAll() {
      const db = await getDb();
      await Promise.all([db.clear('items'), db.clear('outbox'), db.clear('meta')]);
    },
  };
}
