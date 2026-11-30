import { FastSQL, type SQLConnection } from '@capgo/capacitor-fast-sql';
import type { OutboxMutation, RecallItem } from '@recallstack/shared';
import type { LocalStore } from './types.js';

const DB_NAME = 'recallstack';

/**
 * Create a native SQLite local store powered by @capgo/capacitor-fast-sql on Android/iOS.
 */
export function createNativeLocalStore(): LocalStore {
  let connPromise: Promise<SQLConnection> | null = null;

  const getConn = async (): Promise<SQLConnection> => {
    if (!connPromise) {
      connPromise = (async () => {
        const conn = await FastSQL.connect({ database: DB_NAME, walMode: true });
        await conn.run(`
          CREATE TABLE IF NOT EXISTS local_items (
            id TEXT PRIMARY KEY NOT NULL,
            updated_at TEXT NOT NULL,
            payload TEXT NOT NULL
          )
        `);
        await conn.run(`
          CREATE TABLE IF NOT EXISTS local_outbox (
            id TEXT PRIMARY KEY NOT NULL,
            created_at TEXT NOT NULL,
            payload TEXT NOT NULL
          )
        `);
        await conn.run(`
          CREATE TABLE IF NOT EXISTS local_meta (
            key TEXT PRIMARY KEY NOT NULL,
            value TEXT NOT NULL
          )
        `);
        return conn;
      })();
    }
    return connPromise;
  };

  return {
    async getItems() {
      const db = await getConn();
      const rows = await db.query('SELECT payload FROM local_items ORDER BY updated_at DESC');
      return rows
        .map((row) => JSON.parse(String(row.payload)) as RecallItem)
        .filter((i) => !i.deletedAt);
    },
    async saveItems(items) {
      const db = await getConn();
      await db.transaction(async (tx) => {
        for (const item of items) {
          await tx.run(
            'INSERT OR REPLACE INTO local_items (id, updated_at, payload) VALUES (?, ?, ?)',
            [item.id, item.updatedAt, JSON.stringify(item)],
          );
        }
      });
    },
    async upsertItem(item) {
      const db = await getConn();
      await db.run(
        'INSERT OR REPLACE INTO local_items (id, updated_at, payload) VALUES (?, ?, ?)',
        [item.id, item.updatedAt, JSON.stringify(item)],
      );
    },
    async removeItem(id) {
      const db = await getConn();
      await db.run('DELETE FROM local_items WHERE id = ?', [id]);
    },
    async replaceServerSnapshot(serverItems) {
      const db = await getConn();
      const existingRows = await db.query('SELECT id FROM local_items');
      const serverIds = new Set(serverItems.map((i) => i.id));
      await db.transaction(async (tx) => {
        for (const r of existingRows) {
          const id = String(r.id);
          if (!id.startsWith('local-') && !serverIds.has(id)) {
            await tx.run('DELETE FROM local_items WHERE id = ?', [id]);
          }
        }
        for (const item of serverItems) {
          await tx.run(
            'INSERT OR REPLACE INTO local_items (id, updated_at, payload) VALUES (?, ?, ?)',
            [item.id, item.updatedAt, JSON.stringify(item)],
          );
        }
      });
    },
    async getOutbox() {
      const db = await getConn();
      const rows = await db.query('SELECT payload FROM local_outbox ORDER BY created_at ASC');
      return rows.map((row) => JSON.parse(String(row.payload)) as OutboxMutation);
    },
    async saveOutbox(mutations) {
      const db = await getConn();
      await db.transaction(async (tx) => {
        await tx.run('DELETE FROM local_outbox');
        for (const mut of mutations) {
          await tx.run(
            'INSERT OR REPLACE INTO local_outbox (id, created_at, payload) VALUES (?, ?, ?)',
            [mut.id, mut.createdAt, JSON.stringify(mut)],
          );
        }
      });
    },
    async getMeta(key) {
      const db = await getConn();
      const rows = await db.query('SELECT value FROM local_meta WHERE key = ?', [key]);
      return rows[0]?.value ? String(rows[0].value) : null;
    },
    async setMeta(key, value) {
      const db = await getConn();
      await db.run('INSERT OR REPLACE INTO local_meta (key, value) VALUES (?, ?)', [key, value]);
    },
    async clearAll() {
      const db = await getConn();
      await db.transaction(async (tx) => {
        await tx.run('DELETE FROM local_items');
        await tx.run('DELETE FROM local_outbox');
        await tx.run('DELETE FROM local_meta');
      });
    },
  };
}
