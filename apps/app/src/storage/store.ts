import { isNativePlatform } from '../platform/env.js';
import { createNativeLocalStore } from './native-store.js';
import type { LocalStore } from './types.js';
import { createWebLocalStore } from './web-store.js';

let singletonStore: LocalStore | null = null;

/**
 * Return the platform-appropriate local persistence adapter (SQLite on Android/iOS, IndexedDB on Web).
 */
export function getLocalStore(): LocalStore {
  if (!singletonStore) {
    singletonStore = isNativePlatform() ? createNativeLocalStore() : createWebLocalStore();
  }
  return singletonStore;
}
