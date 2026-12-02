import 'fake-indexeddb/auto';
import { uuidv7, type RecallItem, type SyncPullResponse, type SyncPushMutation, type SyncPushResult } from '@recallstack/shared';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, type ApiClient } from '../src/data/api-client.js';
import { IndexedDbLocalStore } from '../src/data/local-store/idb-adapter.js';
import { SyncEngine } from '../src/data/sync/engine.js';
import { createWebPlatform } from '../src/platform/web.js';

function createMockItem(id: string, overrides: Partial<RecallItem> = {}): RecallItem {
  const now = new Date().toISOString();
  return {
    id,
    userId: 'u-alice',
    clientId: id,
    type: 'hint',
    title: 'Initial title',
    content: 'Initial body',
    codeSnippet: null,
    language: null,
    tags: ['git'],
    private: false,
    pinned: false,
    collection: null,
    template: null,
    masteryLevel: 'new',
    easinessFactor: 2.5,
    interval: 0,
    repetitions: 0,
    nextReviewAt: now,
    lastReviewedAt: null,
    embeddingStatus: 'ready',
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

function createHarness(options: {
  syncPushImpl: (muts: readonly SyncPushMutation[]) => Promise<SyncPushResult[]>;
  syncPullImpl: (cursor?: string, overlap?: number) => Promise<SyncPullResponse>;
  online?: boolean;
}) {
  let online = options.online ?? true;
  let onlineCb: ((val: boolean) => void) | null = null;
  const base = createWebPlatform();
  const platform = {
    ...base,
    network: {
      isOnline: async () => online,
      subscribe: (cb: (val: boolean) => void) => {
        onlineCb = cb;
        return () => {
          onlineCb = null;
        };
      },
    },
  };

  const store = new IndexedDbLocalStore(`recallstack_sync_${Date.now()}_${Math.random()}`);
  const api = {
    syncPush: vi.fn(options.syncPushImpl),
    syncPull: vi.fn(options.syncPullImpl),
  } as unknown as ApiClient;

  const engine = new SyncEngine(store, api, platform);
  engine.setAuthContext('u-alice');

  return {
    store,
    api,
    engine,
    setOnline(next: boolean) {
      online = next;
      onlineCb?.(next);
    },
  };
}

describe('SyncEngine resilience and conflict suite (S-01..S-07, X-02)', () => {
  it('auto-merges disjoint field edits cleanly on 409 conflict without interrupting user', async () => {
    const id = uuidv7();
    let pushRound = 0;

    const h = createHarness({
      syncPushImpl: async (muts) => {
        pushRound += 1;
        const m = muts[0]!;
        if (m.kind === 'update' && pushRound === 1) {
          return [
            {
              mutationId: m.mutationId,
              status: 'conflict',
              server: createMockItem(id, {
                version: 2,
                title: 'Server updated title',
                content: 'Initial body',
                tags: ['git', 'cli'],
              }),
            },
          ];
        }
        if (m.kind === 'update') {
          return [
            {
              mutationId: m.mutationId,
              status: 'ok',
              item: createMockItem(id, {
                version: 3,
                title: 'Server updated title',
                content: 'My offline body fix',
                tags: ['git', 'cli'],
              }),
            },
          ];
        }
        return [];
      },
      syncPullImpl: async () => ({ changes: [], nextCursor: 'c1', hasMore: false }),
    });

    await h.store.init();
    await h.store.upsertItem(createMockItem(id, { version: 1, title: 'Initial title', content: 'Initial body' }));
    await h.engine.updateLocalItem(id, { content: 'My offline body fix' });
    await h.engine.syncNow(true);

    expect(pushRound).toBe(2);
    expect(await h.store.getConflicts()).toHaveLength(0);
    expect(await h.store.getOutbox()).toHaveLength(0);
    const merged = await h.store.getItem(id);
    expect(merged?.title).toBe('Server updated title');
    expect(merged?.content).toBe('My offline body fix');
    expect(merged?.version).toBe(3);
    expect(merged?.syncState).toBe('synced');
    await h.store.close();
  });

  it('queues true conflicting edits into conflicts store and resolves via keep_mine without losing server edits', async () => {
    const id = uuidv7();
    const h = createHarness({
      syncPushImpl: async (muts) => {
        const m = muts[0]!;
        if (m.kind === 'update' && m.baseVersion === 1) {
          return [
            {
              mutationId: m.mutationId,
              status: 'conflict',
              server: createMockItem(id, {
                version: 2,
                title: 'Server version title',
              }),
            },
          ];
        }
        if (m.kind === 'update' && m.baseVersion === 2) {
          return [
            {
              mutationId: m.mutationId,
              status: 'ok',
              item: createMockItem(id, {
                version: 3,
                title: 'My conflicting title',
              }),
            },
          ];
        }
        return [];
      },
      syncPullImpl: async () => ({ changes: [], nextCursor: 'c2', hasMore: false }),
    });

    await h.store.init();
    await h.store.upsertItem(createMockItem(id, { version: 1, title: 'Base title' }));
    await h.engine.updateLocalItem(id, { title: 'My conflicting title' });
    await h.engine.syncNow(true);

    const conflicts = await h.store.getConflicts();
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]?.server.title).toBe('Server version title');
    expect((await h.store.getItem(id))?.syncState).toBe('conflict');

    // Resolve keeping mine -> enqueues rebased v2->v3 update and syncs cleanly
    await h.engine.resolveConflict(id, { action: 'keep_mine' });
    await h.engine.syncNow(true);

    expect(await h.store.getConflicts()).toHaveLength(0);
    expect((await h.store.getItem(id))?.title).toBe('My conflicting title');
    expect((await h.store.getItem(id))?.version).toBe(3);
    await h.store.close();
  });

  it('handles 410 CURSOR_INVALID by wiping local cursor and performing full resync', async () => {
    const pulledId = uuidv7();
    let pullCalls = 0;

    const h = createHarness({
      syncPushImpl: async () => [],
      syncPullImpl: async (cursor) => {
        pullCalls += 1;
        if (cursor === 'stale-cursor') {
          throw new ApiError('Cursor invalid', 410, 'CURSOR_INVALID');
        }
        return {
          changes: [{ item: createMockItem(pulledId, { title: 'Resynced item' }), deleted: false }],
          nextCursor: 'fresh-cursor',
          hasMore: false,
        };
      },
    });

    await h.store.init();
    await h.store.setMeta('lastSyncCursor', 'stale-cursor');
    await h.engine.syncNow(true);

    expect(pullCalls).toBe(2);
    expect(await h.store.getMeta('lastSyncCursor')).toBe('fresh-cursor');
    expect((await h.store.getItem(pulledId))?.title).toBe('Resynced item');
    await h.store.close();
  });

  it('drops permanent 404/NOT_FOUND review mutations without poison-looping outbox, preserves on 503 with backoff', async () => {
    const missingId = uuidv7();
    const healthyId = uuidv7();
    let failPush = true;

    const h = createHarness({
      syncPushImpl: async (muts) => {
        if (failPush) {
          throw new ApiError('Service unavailable', 503, 'DB_UNAVAILABLE');
        }
        return muts.map((m) => {
          const targetId = m.kind === 'create' ? m.item.id : m.id;
          return targetId === missingId
            ? { mutationId: m.mutationId, status: 'rejected', code: 'NOT_FOUND' }
            : {
                mutationId: m.mutationId,
                status: 'ok',
                item: createMockItem(targetId, { version: 2 }),
              };
        });
      },
      syncPullImpl: async () => ({ changes: [], nextCursor: 'c-ok', hasMore: false }),
    });

    await h.store.init();
    await h.store.upsertItem(createMockItem(missingId));
    await h.store.upsertItem(createMockItem(healthyId));
    await h.engine.reviewLocalItem(missingId, 5, 'sm2');
    await h.engine.reviewLocalItem(healthyId, 5, 'sm2');

    // First attempt hits 503 -> BOTH mutations remain queued with incremented attempts
    await h.engine.syncNow(true);
    const queuedAfter503 = await h.store.getOutbox();
    expect(queuedAfter503).toHaveLength(2);
    expect(queuedAfter503[0]?.attempts).toBe(1);
    expect(h.engine.getStatus().state).toBe('error');

    // Second attempt succeeds with partial NOT_FOUND rejection -> both clear outbox!
    failPush = false;
    await h.engine.syncNow(true);
    expect(await h.store.getOutbox()).toHaveLength(0);
    expect(h.engine.getStatus().state).toBe('idle');
    await h.store.close();
  });

  it('transitions to upgrade_required on HTTP 426 without dropping outbox', async () => {
    const id = uuidv7();
    const h = createHarness({
      syncPushImpl: async () => {
        throw new ApiError('Update app', 426, 'UPGRADE_REQUIRED', 3);
      },
      syncPullImpl: async () => ({ changes: [], nextCursor: 'c0', hasMore: false }),
    });

    await h.store.init();
    await h.engine.createLocalItem('git status #git');
    await h.engine.syncNow(true);

    expect(h.engine.getStatus().state).toBe('upgrade_required');
    expect(await h.store.getOutbox()).toHaveLength(1);
    await h.store.upsertItem(createMockItem(id));
    await h.store.close();
  });
});
