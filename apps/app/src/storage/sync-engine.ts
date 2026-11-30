import {
  buildCreateItemPayload,
  calculateBackoffMs,
  calculateNextReview,
  coalesceOutboxMutation,
  isItemStale,
  type CreateItemInput,
  type HeatmapDay,
  type OutboxMutation,
  type RecallItem,
  type ReviewQuality,
  type SearchResultItem,
  type SyncStatus,
  type TrackerStats,
  type UpdateItemInput,
} from '@recallstack/shared';
import { apiClient } from '../lib/api-client.js';
import { buildInitialSeedItems } from './seed.js';
import { getLocalStore } from './store.js';

const SEEDED_META_KEY = 'recallstack.seeded.v1';
const LOCAL_LOG_KEY = 'recallstack.local_review_dates.v1';
const LAST_SYNCED_KEY = 'recallstack.last_synced_at';

function generateId(prefix = ''): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return prefix ? `${prefix}${crypto.randomUUID()}` : crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return prefix ? `${prefix}${hex}` : hex;
}

/**
 * Local fuzzy + weighted keyword ranker providing instant <10ms offline search results.
 */
export function searchLocalItems(
  items: readonly RecallItem[],
  query: string,
  tag?: string,
): SearchResultItem[] {
  const cleanQuery = query.trim().toLowerCase();
  const filteredByTag = tag ? items.filter((i) => !i.deletedAt && i.tags.includes(tag)) : items.filter((i) => !i.deletedAt);

  if (!cleanQuery) {
    return filteredByTag.map((item) => ({ ...item, score: 1, matchReason: 'local' }));
  }

  const tokens = cleanQuery.split(/\s+/).filter(Boolean);
  const scored: SearchResultItem[] = [];

  for (const item of filteredByTag) {
    const titleLower = item.title.toLowerCase();
    const contentLower = item.content.toLowerCase();
    const codeLower = (item.codeSnippet ?? '').toLowerCase();
    const tagsLower = item.tags.map((t) => t.toLowerCase());

    let score = 0;
    for (const token of tokens) {
      if (tagsLower.some((t) => t === token || t.includes(token))) score += 4;
      if (titleLower.includes(token)) score += 3;
      if (codeLower.includes(token)) score += 2.5;
      if (contentLower.includes(token)) score += 1.5;
    }

    if (score > 0) {
      const exactTagMatch = tagsLower.includes(cleanQuery);
      scored.push({
        ...item,
        score,
        matchReason: exactTagMatch ? 'tag' : 'local',
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score || b.updatedAt.localeCompare(a.updatedAt));
}

/**
 * Compute 365-day heatmap, streaks, due count, mastery summary, and stale topics locally.
 */
export function buildLocalTrackerStats(
  items: readonly RecallItem[],
  extraActivityDates: readonly string[] = [],
  now: Date = new Date(),
): TrackerStats {
  const active = items.filter((i) => !i.deletedAt);
  const countsByDate = new Map<string, number>();

  for (const item of active) {
    const createdDay = item.createdAt.slice(0, 10);
    countsByDate.set(createdDay, (countsByDate.get(createdDay) ?? 0) + 1);
    if (item.lastReviewedAt) {
      const reviewDay = item.lastReviewedAt.slice(0, 10);
      countsByDate.set(reviewDay, (countsByDate.get(reviewDay) ?? 0) + 1);
    }
  }
  for (const d of extraActivityDates) {
    const day = d.slice(0, 10);
    countsByDate.set(day, (countsByDate.get(day) ?? 0) + 1);
  }

  const heatmap: HeatmapDay[] = [];
  for (let offset = 364; offset >= 0; offset -= 1) {
    const d = new Date(now.getTime() - offset * 86_400_000).toISOString().slice(0, 10);
    heatmap.push({ date: d, count: countsByDate.get(d) ?? 0 });
  }

  let longestStreak = 0;
  let running = 0;
  let totalReviews = 0;
  for (const day of heatmap) {
    totalReviews += day.count;
    if (day.count > 0) {
      running += 1;
      if (running > longestStreak) longestStreak = running;
    } else {
      running = 0;
    }
  }

  let currentStreak = 0;
  const lastIdx = heatmap.length - 1;
  let idx = (heatmap[lastIdx]?.count ?? 0) > 0 ? lastIdx : lastIdx - 1;
  while (idx >= 0 && (heatmap[idx]?.count ?? 0) > 0) {
    currentStreak += 1;
    idx -= 1;
  }

  const dueTodayCount = active.filter((i) => Date.parse(i.nextReviewAt) <= now.getTime()).length;
  const staleItems = active.filter((i) => isItemStale(i, now));

  return {
    currentStreak,
    longestStreak,
    dueTodayCount,
    totalReviews,
    mastery: {
      new: active.filter((i) => i.masteryLevel === 'new').length,
      practicing: active.filter((i) => i.masteryLevel === 'practicing').length,
      confident: active.filter((i) => i.masteryLevel === 'confident').length,
      total: active.length,
    },
    heatmap,
    staleItems,
  };
}

export class LocalSyncManager {
  private readonly store = getLocalStore();
  private flushing = false;
  private isAuthenticated = false;
  private isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  private statusListeners = new Set<(status: SyncStatus) => void>();
  private itemsListeners = new Set<(items: RecallItem[]) => void>();

  setAuthenticated(authenticated: boolean): void {
    this.isAuthenticated = authenticated;
    void this.emitStatus();
  }

  setOnline(online: boolean): void {
    this.isOnline = online;
    void this.emitStatus();
  }

  onStatusChange(fn: (status: SyncStatus) => void): () => void {
    this.statusListeners.add(fn);
    void this.emitStatus();
    return () => {
      this.statusListeners.delete(fn);
    };
  }

  onItemsChange(fn: (items: RecallItem[]) => void): () => void {
    this.itemsListeners.add(fn);
    return () => {
      this.itemsListeners.delete(fn);
    };
  }

  private async emitItems(): Promise<RecallItem[]> {
    const items = await this.store.getItems();
    for (const fn of this.itemsListeners) fn(items);
    return items;
  }

  private async emitStatus(error?: string | null): Promise<void> {
    const outbox = await this.store.getOutbox();
    const lastSyncedAt = await this.store.getMeta(LAST_SYNCED_KEY);
    const state = !this.isOnline
      ? 'offline'
      : this.flushing
        ? 'syncing'
        : error
          ? 'error'
          : 'idle';
    const status: SyncStatus = {
      state,
      pendingCount: outbox.length,
      lastSyncedAt,
      lastError: error ?? null,
    };
    for (const fn of this.statusListeners) fn(status);
  }

  async loadInitialItems(): Promise<RecallItem[]> {
    const seeded = await this.store.getMeta(SEEDED_META_KEY);
    let items = await this.store.getItems();

    if (!seeded && items.length === 0) {
      items = buildInitialSeedItems();
      await this.store.saveItems(items);
      await this.store.setMeta(SEEDED_META_KEY, '1');
    }

    return items;
  }

  async captureQuickHint(rawInput: string, overrides?: Partial<CreateItemInput>): Promise<RecallItem> {
    const clientId = generateId('cid-');
    const payload = buildCreateItemPayload(rawInput, { ...overrides, clientId });
    return this.createItem(payload);
  }

  async createItem(input: CreateItemInput): Promise<RecallItem> {
    const now = new Date().toISOString();
    const clientId = input.clientId ?? generateId('cid-');
    const localItem: RecallItem = {
      id: generateId('local-'),
      userId: 'local',
      clientId,
      type: input.type,
      title: input.title,
      content: input.content,
      codeSnippet: input.codeSnippet ?? null,
      language: input.language ?? null,
      tags: input.tags ?? [],
      masteryLevel: 'new',
      easinessFactor: 2.5,
      interval: 0,
      repetitions: 0,
      nextReviewAt: now,
      lastReviewedAt: null,
      embeddingStatus: 'pending',
      embeddingError: null,
      version: 1,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    await this.store.upsertItem(localItem);

    if (this.isAuthenticated) {
      const outbox = await this.store.getOutbox();
      const nextOutbox = coalesceOutboxMutation(outbox, {
        id: generateId('mut-'),
        entityId: localItem.id,
        kind: 'create_item',
        payload: { ...input, clientId } as unknown as Record<string, unknown>,
        attempts: 0,
        createdAt: now,
        nextRetryAt: now,
      });
      await this.store.saveOutbox(nextOutbox);
      void this.flushOutbox();
    }

    await this.emitItems();
    await this.emitStatus();
    return localItem;
  }

  async updateItem(id: string, patch: UpdateItemInput): Promise<RecallItem | null> {
    const all = await this.store.getItems();
    const existing = all.find((i) => i.id === id);
    if (!existing) return null;

    const now = new Date().toISOString();
    const updated: RecallItem = {
      ...existing,
      type: patch.type ?? existing.type,
      title: patch.title ?? existing.title,
      content: patch.content ?? existing.content,
      codeSnippet: patch.codeSnippet !== undefined ? patch.codeSnippet : existing.codeSnippet,
      language: patch.language !== undefined ? patch.language : existing.language,
      tags: patch.tags ?? existing.tags,
      version: existing.version + 1,
      updatedAt: now,
    };

    await this.store.upsertItem(updated);

    if (this.isAuthenticated) {
      const outbox = await this.store.getOutbox();
      const nextOutbox = coalesceOutboxMutation(outbox, {
        id: generateId('mut-'),
        entityId: id,
        kind: 'update_item',
        payload: { ...patch, expectedVersion: existing.version } as unknown as Record<string, unknown>,
        attempts: 0,
        createdAt: now,
        nextRetryAt: now,
      });
      await this.store.saveOutbox(nextOutbox);
      void this.flushOutbox();
    }

    await this.emitItems();
    await this.emitStatus();
    return updated;
  }

  async deleteItem(id: string): Promise<void> {
    const all = await this.store.getItems();
    const existing = all.find((i) => i.id === id);
    await this.store.removeItem(id);

    if (this.isAuthenticated) {
      const now = new Date().toISOString();
      const outbox = await this.store.getOutbox();
      const nextOutbox = coalesceOutboxMutation(outbox, {
        id: generateId('mut-'),
        entityId: id,
        kind: 'delete_item',
        payload: { expectedVersion: existing?.version ?? 1 },
        attempts: 0,
        createdAt: now,
        nextRetryAt: now,
      });
      await this.store.saveOutbox(nextOutbox);
      void this.flushOutbox();
    }

    await this.emitItems();
    await this.emitStatus();
  }

  async submitReview(id: string, quality: ReviewQuality): Promise<RecallItem | null> {
    const all = await this.store.getItems();
    const existing = all.find((i) => i.id === id);
    if (!existing) return null;

    const now = new Date();
    const sm2 = calculateNextReview(existing, quality, now);
    const updated: RecallItem = {
      ...existing,
      ...sm2,
      version: existing.version + 1,
      updatedAt: now.toISOString(),
    };
    await this.store.upsertItem(updated);

    // Record local review activity day so offline heatmap updates immediately
    const rawLog = await this.store.getMeta(LOCAL_LOG_KEY);
    const logDates: string[] = rawLog ? (JSON.parse(rawLog) as string[]) : [];
    logDates.push(now.toISOString().slice(0, 10));
    await this.store.setMeta(LOCAL_LOG_KEY, JSON.stringify(logDates.slice(-500)));

    if (this.isAuthenticated) {
      const idempotencyKey = generateId('rev-');
      const outbox = await this.store.getOutbox();
      const nextOutbox = coalesceOutboxMutation(outbox, {
        id: generateId('mut-'),
        entityId: id,
        kind: 'submit_review',
        payload: { quality, idempotencyKey },
        attempts: 0,
        createdAt: now.toISOString(),
        nextRetryAt: now.toISOString(),
      });
      await this.store.saveOutbox(nextOutbox);
      void this.flushOutbox();
    }

    await this.emitItems();
    await this.emitStatus();
    return updated;
  }

  async getLocalReviewDates(): Promise<string[]> {
    const rawLog = await this.store.getMeta(LOCAL_LOG_KEY);
    return rawLog ? (JSON.parse(rawLog) as string[]) : [];
  }

  async pullRemoteSnapshot(): Promise<RecallItem[] | null> {
    if (!this.isAuthenticated || !this.isOnline) return null;
    try {
      const serverItems = await apiClient.listItems(250);
      await this.store.replaceServerSnapshot(serverItems);
      await this.store.setMeta(LAST_SYNCED_KEY, new Date().toISOString());
      await this.emitItems();
      await this.emitStatus();
      return await this.store.getItems();
    } catch {
      return null;
    }
  }

  async flushOutbox(): Promise<void> {
    if (this.flushing || !this.isAuthenticated || !this.isOnline) return;
    let outbox = await this.store.getOutbox();
    if (outbox.length === 0) return;

    this.flushing = true;
    await this.emitStatus();

    let lastError: string | null = null;
    const remaining: OutboxMutation[] = [];
    const idRemap = new Map<string, string>();

    try {
      for (let i = 0; i < outbox.length; i += 1) {
        const mut = outbox[i]!;
        const targetId = idRemap.get(mut.entityId) ?? mut.entityId;

        if (Date.parse(mut.nextRetryAt) > Date.now() && mut.attempts > 0) {
          remaining.push(mut);
          continue;
        }

        try {
          if (mut.kind === 'create_item') {
            const res = await apiClient.createItem(mut.payload as unknown as CreateItemInput);
            idRemap.set(mut.entityId, res.item.id);
            await this.store.removeItem(mut.entityId);
            await this.store.upsertItem(res.item);
          } else if (mut.kind === 'update_item') {
            if (!targetId.startsWith('local-')) {
              const updated = await apiClient.updateItem(targetId, mut.payload as unknown as UpdateItemInput);
              await this.store.upsertItem(updated);
            }
          } else if (mut.kind === 'delete_item') {
            if (!targetId.startsWith('local-')) {
              await apiClient.deleteItem(targetId);
            }
          } else if (mut.kind === 'submit_review') {
            if (!targetId.startsWith('local-')) {
              const p = mut.payload as { quality: ReviewQuality; idempotencyKey: string };
              const updated = await apiClient.submitReview(targetId, p.quality, p.idempotencyKey);
              await this.store.upsertItem(updated);
            }
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Sync error';
          lastError = message;
          const nextAttempt = mut.attempts + 1;
          remaining.push({
            ...mut,
            entityId: targetId,
            attempts: nextAttempt,
            nextRetryAt: new Date(Date.now() + calculateBackoffMs(nextAttempt)).toISOString(),
            lastError: message,
          });
        }
      }

      await this.store.saveOutbox(remaining);
      if (remaining.length === 0) {
        await this.store.setMeta(LAST_SYNCED_KEY, new Date().toISOString());
      }
      await this.emitItems();
    } finally {
      this.flushing = false;
      await this.emitStatus(lastError);
    }
  }
}

export const syncManager = new LocalSyncManager();
