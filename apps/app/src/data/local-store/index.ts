import type { PlatformCapabilities } from '../../platform/types.js';
import { IndexedDbLocalStore } from './idb-adapter.js';
import { SqliteLocalStore } from './sqlite-adapter.js';
import type { LocalStore } from './types.js';

export * from './types.js';
export { IndexedDbLocalStore } from './idb-adapter.js';
export { SqliteLocalStore } from './sqlite-adapter.js';
export { runSqliteMigrations, SQL_BASE_TABLES } from './migrations.js';

/**
 * Open and migrate the platform-appropriate persistent local vault (SQLCipher on native Android,
 * IndexedDB on Web browsers). Ensures forward-only schema migrations before UI render.
 */
export async function openLocalStore(platform: PlatformCapabilities): Promise<LocalStore> {
  if (platform.openSqlDb) {
    const driver = await platform.openSqlDb();
    const store = new SqliteLocalStore(driver);
    await store.init();
    return store;
  }

  const store = new IndexedDbLocalStore();
  await store.init();
  return store;
}
