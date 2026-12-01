import type { OutboxMutation, RecallItem } from './types.js';

const BASE_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 60_000;

/**
 * Compute bounded exponential backoff delay (1s, 2s, 4s, ..., capped at 60s).
 */
export function calculateBackoffMs(attempts: number): number {
  const safeAttempts = Math.max(0, Math.floor(attempts));
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** safeAttempts);
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, idx) => deepEqual(item, b[idx]));
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    return keysA.every((k) =>
      deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
    );
  }
  return false;
}

function mergeTagSets(
  baseTags: readonly string[] = [],
  mineTags: readonly string[] = [],
  serverTags: readonly string[] = [],
): string[] {
  const base = new Set(baseTags);
  const mine = new Set(mineTags);
  const result = new Set(serverTags);

  for (const t of mine) {
    if (!base.has(t)) result.add(t);
  }
  for (const t of base) {
    if (!mine.has(t)) result.delete(t);
  }
  return Array.from(result).sort();
}

/**
 * Coalesce a newly enqueued offline mutation against existing pending mutations
 * for the same entity, preserving the first baseVersion and first baseFields snapshot (S-03).
 */
export function coalesceOutboxMutation(
  queue: readonly OutboxMutation[],
  incoming: OutboxMutation,
): OutboxMutation[] {
  const existingCreateIdx = queue.findIndex(
    (m) => m.entityId === incoming.entityId && m.kind === 'create',
  );

  if (existingCreateIdx !== -1 && incoming.kind === 'update') {
    const next = [...queue];
    const existingCreate = next[existingCreateIdx]!;
    next[existingCreateIdx] = {
      ...existingCreate,
      payload: {
        ...existingCreate.payload,
        ...incoming.payload,
      },
      nextRetryAt: incoming.nextRetryAt,
    };
    return next;
  }

  if (existingCreateIdx !== -1 && incoming.kind === 'delete') {
    return queue.filter((m) => m.entityId !== incoming.entityId);
  }

  if (incoming.kind === 'update') {
    const existingUpdateIdx = queue.findIndex(
      (m) => m.entityId === incoming.entityId && m.kind === 'update',
    );
    if (existingUpdateIdx !== -1) {
      const next = [...queue];
      const existingUpdate = next[existingUpdateIdx]!;
      const mergedBaseFields = { ...(existingUpdate.baseFields ?? {}) };
      if (incoming.baseFields) {
        for (const [key, val] of Object.entries(incoming.baseFields)) {
          if (!(key in mergedBaseFields)) {
            (mergedBaseFields as Record<string, unknown>)[key] = val;
          }
        }
      }
      next[existingUpdateIdx] = {
        ...existingUpdate,
        baseVersion: existingUpdate.baseVersion ?? incoming.baseVersion,
        baseFields: mergedBaseFields,
        payload: {
          ...existingUpdate.payload,
          ...incoming.payload,
        },
        nextRetryAt: incoming.nextRetryAt,
      };
      return next;
    }
  }

  return [...queue, incoming];
}

export interface AutoMergeResult {
  keep: Partial<RecallItem>;
  clash: Array<keyof RecallItem>;
}

/**
 * 3-way merge an offline update against an authoritative server copy after a 409 VERSION_CONFLICT.
 * Cleanly auto-merges untouched fields and performs set-union merge on tags (§6.7.3).
 */
export function autoMergeMutation(mutation: OutboxMutation, server: RecallItem): AutoMergeResult {
  const keep: Partial<RecallItem> = {};
  const clash: Array<keyof RecallItem> = [];
  const baseFields = mutation.baseFields ?? {};

  for (const field of Object.keys(mutation.payload) as Array<keyof RecallItem>) {
    if (field === 'version') continue;
    const mineVal = mutation.payload[field];
    const baseVal = baseFields[field];
    const serverVal = server[field];
    const serverChanged = !deepEqual(serverVal, baseVal);

    if (!serverChanged) {
      (keep as Record<string, unknown>)[field] = mineVal;
    } else if (deepEqual(serverVal, mineVal)) {
      continue;
    } else if (field === 'tags') {
      keep.tags = mergeTagSets(
        baseVal as string[] | undefined,
        mineVal as string[] | undefined,
        server.tags,
      );
    } else {
      clash.push(field);
    }
  }

  return { keep, clash };
}
