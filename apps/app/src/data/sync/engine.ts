import {
  autoMergeMutation,
  buildCreateItemPayload,
  calculateBackoffMs,
  scheduleReview,
  uuidv7,
  type CreateItemInput,
  type OutboxMutation,
  type RecallItem,
  type ReviewQuality,
  type SchedulerKind,
  type SyncPushMutation,
  type SyncPushResult,
  type SyncStatus,
  type UpdateItemInput,
} from '@recallstack/shared';
import type { PlatformCapabilities } from '../../platform/types.js';
import { ApiClient, ApiError } from '../api-client.js';
import type { LocalStore } from '../local-store/types.js';

const DEBOUNCE_SYNC_MS = 500;
const FOREGROUND_POLL_MS = 5 * 60 * 1000;
const PUSH_BATCH_SIZE = 50;
const MAX_PULL_PAGES = 20;
const MAX_AUTOMERGE_ROUNDS = 3;

export type ConflictResolutionChoice =
  | { action: 'keep_server' }
  | { action: 'keep_mine' }
  | { action: 'merge'; patch: Partial<Omit<UpdateItemInput, 'expectedVersion'>> };

function toPushMutation(mut: OutboxMutation): SyncPushMutation {
  switch (mut.kind) {
    case 'create':
      return {
        mutationId: mut.id,
        kind: 'create',
        item: {
          id: mut.entityId,
          ...(mut.payload as unknown as CreateItemInput),
        },
      };
    case 'update':
      return {
        mutationId: mut.id,
        kind: 'update',
        id: mut.entityId,
        baseVersion: mut.baseVersion ?? 1,
        patch: mut.payload as unknown as Omit<UpdateItemInput, 'expectedVersion'>,
      };
    case 'delete':
      return {
        mutationId: mut.id,
        kind: 'delete',
        id: mut.entityId,
        baseVersion: mut.baseVersion ?? 1,
      };
    case 'review':
      return {
        mutationId: mut.id,
        kind: 'review',
        id: mut.entityId,
        quality: Number(mut.payload.quality) as ReviewQuality,
        reviewedAt: String(mut.payload.reviewedAt),
      };
  }
}

export class SyncEngine {
  private status: SyncStatus = {
    state: 'idle',
    pendingCount: 0,
    conflictCount: 0,
    lastSyncedAt: null,
    lastError: null,
  };
  private authenticated = false;
  private userId = 'local';
  private online = true;
  private activePromise: Promise<void> | null = null;
  private rerunRequested = false;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private cleanupFns: Array<() => void> = [];
  private listeners = new Set<() => void>();

  constructor(
    private readonly store: LocalStore,
    private readonly api: ApiClient,
    private readonly platform: PlatformCapabilities,
  ) {}

  getStatus(): SyncStatus {
    return this.status;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private async refreshCounts(partial: Partial<SyncStatus> = {}): Promise<void> {
    const [outbox, conflicts, lastSyncedAt] = await Promise.all([
      this.store.getOutbox(),
      this.store.getConflicts(),
      this.store.getMeta('lastSyncedAt'),
    ]);
    this.status = {
      ...this.status,
      ...partial,
      pendingCount: outbox.length,
      conflictCount: conflicts.length,
      lastSyncedAt: partial.lastSyncedAt !== undefined ? partial.lastSyncedAt : lastSyncedAt,
    };
    this.emit();
  }

  async start(): Promise<void> {
    this.online = await this.platform.network.isOnline();
    await this.refreshCounts({
      state: this.online ? 'idle' : 'offline',
    });

    this.cleanupFns.push(
      this.platform.network.subscribe((isOnline) => {
        this.online = isOnline;
        this.status = {
          ...this.status,
          state: isOnline ? (this.status.state === 'offline' ? 'idle' : this.status.state) : 'offline',
        };
        this.emit();
        if (isOnline && this.authenticated) {
          void this.syncNow();
        }
      }),
    );

    this.cleanupFns.push(
      this.platform.onResume(() => {
        if (this.authenticated && this.online) {
          void this.syncNow();
        }
      }),
    );

    this.pollTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (this.authenticated && this.online) {
        void this.syncNow();
      }
    }, FOREGROUND_POLL_MS);
  }

  stop(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    for (const fn of this.cleanupFns.splice(0, this.cleanupFns.length)) {
      fn();
    }
  }

  setAuthContext(userId: string | null): void {
    this.authenticated = Boolean(userId);
    this.userId = userId ?? 'local';
  }

  scheduleSync(): void {
    if (!this.authenticated) return;
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.syncNow();
    }, DEBOUNCE_SYNC_MS);
  }

  async createLocalItem(
    rawInput: string,
    overrides?: Partial<Omit<CreateItemInput, 'id'>>,
  ): Promise<RecallItem> {
    const payload = buildCreateItemPayload(rawInput, overrides);
    const id = uuidv7();
    const now = new Date().toISOString();
    const item: RecallItem = {
      id,
      userId: this.userId,
      clientId: id,
      type: payload.type,
      title: payload.title,
      content: payload.content,
      codeSnippet: payload.codeSnippet ?? null,
      language: payload.language ?? null,
      tags: payload.tags ?? [],
      private: Boolean(payload.private ?? false),
      pinned: Boolean(payload.pinned ?? false),
      collection: payload.collection ?? null,
      template: payload.template ?? null,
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
      syncState: 'pending',
    };

    await this.store.upsertItem(item);
    await this.store.enqueueOutbox({
      id: uuidv7(),
      entityId: id,
      kind: 'create',
      payload: { ...payload, id } as unknown as Record<string, unknown>,
      attempts: 0,
      createdAt: now,
      nextRetryAt: now,
    });
    await this.refreshCounts();
    this.scheduleSync();
    return item;
  }

  async updateLocalItem(
    id: string,
    patch: Omit<UpdateItemInput, 'expectedVersion'>,
  ): Promise<RecallItem | null> {
    const existing = await this.store.getItem(id);
    if (!existing || existing.deletedAt) return null;

    const now = new Date().toISOString();
    const baseFields: Partial<RecallItem> = {};
    for (const key of Object.keys(patch) as Array<keyof typeof patch>) {
      if (patch[key] !== undefined) {
        (baseFields as Record<string, unknown>)[key] = existing[key];
      }
    }

    const updated: RecallItem = {
      ...existing,
      type: patch.type ?? existing.type,
      title: patch.title ?? existing.title,
      content: patch.content ?? existing.content,
      codeSnippet: patch.codeSnippet !== undefined ? patch.codeSnippet : existing.codeSnippet,
      language: patch.language !== undefined ? patch.language : existing.language,
      tags: patch.tags ?? existing.tags,
      private: patch.private ?? existing.private,
      pinned: patch.pinned ?? existing.pinned,
      collection: patch.collection !== undefined ? patch.collection : existing.collection,
      template: patch.template !== undefined ? patch.template : existing.template,
      updatedAt: now,
      syncState: 'pending',
    };

    await this.store.upsertItem(updated);
    await this.store.enqueueOutbox({
      id: uuidv7(),
      entityId: id,
      kind: 'update',
      baseVersion: existing.version,
      baseFields,
      payload: patch as Record<string, unknown>,
      attempts: 0,
      createdAt: now,
      nextRetryAt: now,
    });
    await this.refreshCounts();
    this.scheduleSync();
    return updated;
  }

  async deleteLocalItem(id: string): Promise<void> {
    const existing = await this.store.getItem(id);
    if (!existing) return;

    const now = new Date().toISOString();
    const mergedOutbox = await this.store.enqueueOutbox({
      id: uuidv7(),
      entityId: id,
      kind: 'delete',
      baseVersion: existing.version,
      baseFields: {
        title: existing.title,
        content: existing.content,
      },
      payload: {},
      attempts: 0,
      createdAt: now,
      nextRetryAt: now,
    });

    const stillPending = mergedOutbox.some((m) => m.entityId === id);
    if (!stillPending) {
      await this.store.removeItem(id);
    } else {
      await this.store.markDeleted(id, now, existing.version);
    }

    await this.refreshCounts();
    this.scheduleSync();
  }

  async reviewLocalItem(
    id: string,
    quality: ReviewQuality,
    schedulerKind: SchedulerKind,
    now: Date = new Date(),
  ): Promise<RecallItem | null> {
    const existing = await this.store.getItem(id);
    if (!existing || existing.deletedAt) return null;

    const nowIso = now.toISOString();
    const nextSchedule = scheduleReview(existing, quality, schedulerKind, now);
    const updated: RecallItem = {
      ...existing,
      ...nextSchedule,
      lastReviewedAt: nowIso,
      updatedAt: nowIso,
      syncState: 'pending',
    };

    await this.store.upsertItem(updated);
    await this.recordLocalReviewDate(nowIso);
    await this.store.enqueueOutbox({
      id: uuidv7(),
      entityId: id,
      kind: 'review',
      payload: {
        quality,
        reviewedAt: nowIso,
      },
      attempts: 0,
      createdAt: nowIso,
      nextRetryAt: nowIso,
    });
    await this.refreshCounts();
    this.scheduleSync();
    return updated;
  }

  async getRecentReviewTimestamps(): Promise<string[]> {
    const raw = await this.store.getMeta('recentReviewDates');
    if (!raw) return [];
    try {
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.map(String) : [];
    } catch {
      return [];
    }
  }

  private async recordLocalReviewDate(iso: string): Promise<void> {
    const existing = await this.getRecentReviewTimestamps();
    const cutoff = Date.now() - 90 * 86_400_000;
    const pruned = [...existing.filter((d) => Date.parse(d) >= cutoff), iso];
    await this.store.setMeta('recentReviewDates', JSON.stringify(pruned));
  }

  async resolveConflict(itemId: string, choice: ConflictResolutionChoice): Promise<void> {
    const conflicts = await this.store.getConflicts();
    const conflict = conflicts.find((c) => c.itemId === itemId);
    if (!conflict) return;

    const now = new Date().toISOString();
    if (choice.action === 'keep_server') {
      if (conflict.serverDeleted) {
        await this.store.removeItem(itemId);
      } else {
        await this.store.upsertItem({ ...conflict.server, syncState: 'synced' });
      }
      await this.store.resolveConflict(itemId);
      await this.refreshCounts();
      return;
    }

    const patchPayload =
      choice.action === 'merge' ? choice.patch : (conflict.mine as Partial<Omit<UpdateItemInput, 'expectedVersion'>>);

    if (conflict.serverDeleted) {
      // Server wiped this item while user edited locally: recreate with fresh UUIDv7
      await this.store.removeItem(itemId);
      await this.store.resolveConflict(itemId);
      await this.createLocalItem(String(patchPayload.content ?? conflict.mine.content ?? ''), {
        type: patchPayload.type ?? conflict.server.type,
        title: String(patchPayload.title ?? conflict.mine.title ?? 'Restored note'),
        content: String(patchPayload.content ?? conflict.mine.content ?? ''),
        codeSnippet:
          patchPayload.codeSnippet !== undefined
            ? patchPayload.codeSnippet
            : (conflict.mine.codeSnippet as string | null | undefined),
        language:
          patchPayload.language !== undefined
            ? patchPayload.language
            : (conflict.mine.language as string | null | undefined),
        tags: patchPayload.tags ?? (conflict.mine.tags as string[] | undefined) ?? [],
        private: patchPayload.private ?? Boolean(conflict.mine.private),
        pinned: patchPayload.pinned ?? Boolean(conflict.mine.pinned),
        collection:
          patchPayload.collection !== undefined
            ? patchPayload.collection
            : (conflict.mine.collection as string | null | undefined),
        template:
          patchPayload.template !== undefined
            ? patchPayload.template
            : (conflict.mine.template as RecallItem['template'] | null | undefined),
      });
      return;
    }

    const mergedItem: RecallItem = {
      ...conflict.server,
      ...patchPayload,
      syncState: 'pending',
      updatedAt: now,
    };
    const nextBaseFields: Partial<RecallItem> = {};
    for (const key of Object.keys(patchPayload) as Array<keyof typeof patchPayload>) {
      if (patchPayload[key] !== undefined) {
        (nextBaseFields as Record<string, unknown>)[key] = conflict.server[key];
      }
    }

    await this.store.upsertItem(mergedItem);
    await this.store.resolveConflict(itemId);
    await this.store.enqueueOutbox({
      id: uuidv7(),
      entityId: itemId,
      kind: 'update',
      baseVersion: conflict.server.version,
      baseFields: nextBaseFields,
      payload: patchPayload as Record<string, unknown>,
      attempts: 0,
      createdAt: now,
      nextRetryAt: now,
    });
    await this.refreshCounts();
    this.scheduleSync();
  }

  async syncNow(forceRetryAll: boolean = false): Promise<void> {
    if (!this.authenticated) return;
    if (this.status.state === 'upgrade_required') return;

    if (this.activePromise) {
      this.rerunRequested = true;
      return this.activePromise;
    }

    this.activePromise = this.runSyncCycle(forceRetryAll).finally(() => {
      this.activePromise = null;
      if (this.rerunRequested) {
        this.rerunRequested = false;
        void this.syncNow();
      }
    });

    return this.activePromise;
  }

  private async runSyncCycle(forceRetryAll: boolean): Promise<void> {
    const isOnlineNow = await this.platform.network.isOnline();
    this.online = isOnlineNow;
    if (!isOnlineNow) {
      await this.refreshCounts({ state: 'offline' });
      return;
    }

    await this.refreshCounts({ state: 'syncing', lastError: null });

    try {
      // Phase 1: Push outbox with 3-way conflict auto-merge loop
      for (let round = 0; round < MAX_AUTOMERGE_ROUNDS; round += 1) {
        const outbox = await this.store.getOutbox();
        const nowMs = Date.now();
        const due = forceRetryAll
          ? outbox.slice(0, PUSH_BATCH_SIZE)
          : outbox.filter((m) => Date.parse(m.nextRetryAt) <= nowMs).slice(0, PUSH_BATCH_SIZE);

        if (due.length === 0) break;

        let results: SyncPushResult[];
        try {
          results = await this.api.syncPush(due.map(toPushMutation));
        } catch (err) {
          if (err instanceof ApiError && err.status === 426) {
            await this.refreshCounts({ state: 'upgrade_required', lastError: err.message });
            return;
          }
          const updatedOutbox = outbox.map((mut) => {
            if (!due.some((d) => d.id === mut.id)) return mut;
            const attempts = mut.attempts + 1;
            return {
              ...mut,
              attempts,
              nextRetryAt: new Date(Date.now() + calculateBackoffMs(attempts)).toISOString(),
              lastError: err instanceof Error ? err.message : 'Sync push failed',
            };
          });
          await this.store.saveOutbox(updatedOutbox);
          await this.refreshCounts({
            state: this.online ? 'error' : 'offline',
            lastError: err instanceof Error ? err.message : 'Sync push failed',
          });
          return;
        }

        const resultMap = new Map(results.map((r) => [r.mutationId, r]));
        let nextOutbox = await this.store.getOutbox();
        let queuedAutoMergeRetry = false;

        for (const sent of due) {
          const res = resultMap.get(sent.id);
          if (!res) continue;

          if (res.status === 'ok') {
            nextOutbox = nextOutbox.filter((m) => m.id !== sent.id);
            if (res.deleted) {
              await this.store.removeItem(sent.entityId);
            } else if (res.item) {
              const hasMorePending = nextOutbox.some((m) => m.entityId === sent.entityId);
              if (!hasMorePending) {
                await this.store.upsertItem({ ...res.item, syncState: 'synced' });
              }
            }
          } else if (res.status === 'conflict') {
            nextOutbox = nextOutbox.filter((m) => m.id !== sent.id);
            const server = res.server;
            const nowIso = new Date().toISOString();

            if (sent.kind === 'delete') {
              if (server.deletedAt) {
                await this.store.removeItem(sent.entityId);
              } else {
                await this.store.putConflict({
                  itemId: sent.entityId,
                  mine: {},
                  server,
                  baseFields: sent.baseFields ?? {},
                  serverDeleted: false,
                  createdAt: nowIso,
                });
                await this.store.upsertItem({ ...server, syncState: 'conflict' });
              }
              continue;
            }

            if (sent.kind === 'update') {
              if (server.deletedAt) {
                await this.store.putConflict({
                  itemId: sent.entityId,
                  mine: sent.payload as Partial<RecallItem>,
                  server,
                  baseFields: sent.baseFields ?? {},
                  serverDeleted: true,
                  createdAt: nowIso,
                });
                const local = await this.store.getItem(sent.entityId);
                if (local) await this.store.upsertItem({ ...local, syncState: 'conflict' });
                continue;
              }

              const { keep, clash } = autoMergeMutation(sent, server);
              if (clash.length === 0) {
                if (Object.keys(keep).length === 0) {
                  await this.store.upsertItem({ ...server, syncState: 'synced' });
                } else {
                  const rebasedBaseFields: Partial<RecallItem> = {};
                  for (const key of Object.keys(keep) as Array<keyof typeof keep>) {
                    (rebasedBaseFields as Record<string, unknown>)[key] = server[key];
                  }
                  const rebasedMut: OutboxMutation = {
                    id: uuidv7(),
                    entityId: sent.entityId,
                    kind: 'update',
                    baseVersion: server.version,
                    baseFields: rebasedBaseFields,
                    payload: keep as Record<string, unknown>,
                    attempts: 0,
                    createdAt: nowIso,
                    nextRetryAt: nowIso,
                  };
                  nextOutbox.unshift(rebasedMut);
                  await this.store.upsertItem({ ...server, ...keep, syncState: 'pending' });
                  queuedAutoMergeRetry = true;
                }
              } else {
                await this.store.putConflict({
                  itemId: sent.entityId,
                  mine: sent.payload as Partial<RecallItem>,
                  server,
                  baseFields: sent.baseFields ?? {},
                  serverDeleted: false,
                  createdAt: nowIso,
                });
                await this.store.upsertItem({ ...server, syncState: 'conflict' });
              }
            }
          } else {
            // rejected (NOT_FOUND, ID_UNAVAILABLE, permanent validation error): drop to prevent poison queue
            nextOutbox = nextOutbox.filter((m) => m.id !== sent.id);
            if (res.code !== 'NOT_FOUND') {
              await this.store.removeItem(sent.entityId).catch(() => undefined);
            }
          }
        }

        await this.store.saveOutbox(nextOutbox);
        if (!queuedAutoMergeRetry) {
          // Only loop another round automatically if an auto-merge produced a rebased retry
          const remainingDue = nextOutbox.some((m) => Date.parse(m.nextRetryAt) <= Date.now());
          if (!remainingDue) break;
        }
      }

      // Phase 2: Incremental cursor pull with tombstones & 410 full-resync recovery (S-01 / S-04)
      let cursor = (await this.store.getMeta('lastSyncCursor')) || undefined;
      let cursorResetRetried = false;

      for (let page = 0; page < MAX_PULL_PAGES; page += 1) {
        const [pending, conflicts] = await Promise.all([
          this.store.getOutbox(),
          this.store.getConflicts(),
        ]);
        const protectedIds = new Set([
          ...pending.map((m) => m.entityId),
          ...conflicts.map((c) => c.itemId),
        ]);

        try {
          const pullRes = await this.api.syncPull(cursor, cursor ? 5 : 0, 100);
          await this.store.applyPullChanges(pullRes.changes, pullRes.nextCursor, protectedIds);
          cursor = pullRes.nextCursor;
          if (!pullRes.hasMore) break;
        } catch (err) {
          if (err instanceof ApiError && err.status === 426) {
            await this.refreshCounts({ state: 'upgrade_required', lastError: err.message });
            return;
          }
          if (err instanceof ApiError && err.status === 410 && !cursorResetRetried) {
            cursorResetRetried = true;
            cursor = undefined;
            await this.store.setMeta('lastSyncCursor', '');
            continue;
          }
          throw err;
        }
      }

      const syncedAt = new Date().toISOString();
      await this.store.setMeta('lastSyncedAt', syncedAt);
      await this.refreshCounts({ state: 'idle', lastSyncedAt: syncedAt, lastError: null });
    } catch (err) {
      await this.refreshCounts({
        state: this.online ? 'error' : 'offline',
        lastError: err instanceof Error ? err.message : 'Sync failed',
      });
    }
  }

  async resetForSignOut(): Promise<void> {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    this.rerunRequested = false;
    this.authenticated = false;
    this.userId = 'local';
    if (this.activePromise) {
      await this.activePromise.catch(() => undefined);
    }
    await this.store.clearAll();
    await this.refreshCounts({ state: 'idle', lastSyncedAt: null, lastError: null });
  }
}

export async function checkLatestGithubRelease(
  repo = 'Pavithran030/RecallStack',
): Promise<{ tagName: string; htmlUrl: string } | null> {
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { tag_name?: string; html_url?: string };
    if (!data.tag_name || !data.html_url) return null;
    return { tagName: data.tag_name, htmlUrl: data.html_url };
  } catch {
    return null;
  }
}
