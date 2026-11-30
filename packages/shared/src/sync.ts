import type { OutboxMutation } from './types.js';

const BASE_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 60_000;

/**
 * Compute bounded exponential backoff delay (1s, 2s, 4s, ..., capped at 60s).
 */
export function calculateBackoffMs(attempts: number): number {
  const safeAttempts = Math.max(0, Math.floor(attempts));
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** safeAttempts);
}

/**
 * Coalesce a newly enqueued offline mutation against existing pending mutations
 * for the same entity so offline edits and deletes don't create redundant network calls.
 */
export function coalesceOutboxMutation(
  queue: readonly OutboxMutation[],
  incoming: OutboxMutation,
): OutboxMutation[] {
  const existingCreateIdx = queue.findIndex(
    (m) => m.entityId === incoming.entityId && m.kind === 'create_item',
  );

  if (existingCreateIdx !== -1 && incoming.kind === 'update_item') {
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

  if (existingCreateIdx !== -1 && incoming.kind === 'delete_item') {
    return queue.filter((m) => m.entityId !== incoming.entityId);
  }

  if (incoming.kind === 'update_item') {
    const existingUpdateIdx = queue.findIndex(
      (m) => m.entityId === incoming.entityId && m.kind === 'update_item',
    );
    if (existingUpdateIdx !== -1) {
      const next = [...queue];
      const existingUpdate = next[existingUpdateIdx]!;
      next[existingUpdateIdx] = {
        ...existingUpdate,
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
