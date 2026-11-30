import { describe, expect, it } from 'vitest';
import { calculateBackoffMs, coalesceOutboxMutation } from '../src/sync.js';
import type { OutboxMutation } from '../src/types.js';

describe('outbox sync helpers', () => {
  const baseTime = '2026-11-30T12:00:00.000Z';

  it('coalesces create followed by update into a single create with latest payload', () => {
    const createMut: OutboxMutation = {
      id: 'm1',
      entityId: 'item-1',
      kind: 'create_item',
      payload: { type: 'hint', title: 'Old', content: 'Old text', tags: ['git'] },
      attempts: 0,
      createdAt: baseTime,
      nextRetryAt: baseTime,
    };

    const updateMut: OutboxMutation = {
      id: 'm2',
      entityId: 'item-1',
      kind: 'update_item',
      payload: { title: 'New', tags: ['git', 'cli'] },
      attempts: 0,
      createdAt: '2026-11-30T12:00:05.000Z',
      nextRetryAt: baseTime,
    };

    const result = coalesceOutboxMutation([createMut], updateMut);
    expect(result).toHaveLength(1);
    expect(result[0]?.kind).toBe('create_item');
    expect(result[0]?.payload).toMatchObject({
      type: 'hint',
      title: 'New',
      content: 'Old text',
      tags: ['git', 'cli'],
    });
  });

  it('cancels out offline create + offline delete without hitting server', () => {
    const createMut: OutboxMutation = {
      id: 'm1',
      entityId: 'item-1',
      kind: 'create_item',
      payload: { type: 'hint', title: 'Temp', content: 'Temp', tags: [] },
      attempts: 0,
      createdAt: baseTime,
      nextRetryAt: baseTime,
    };

    const deleteMut: OutboxMutation = {
      id: 'm2',
      entityId: 'item-1',
      kind: 'delete_item',
      payload: { expectedVersion: 1 },
      attempts: 0,
      createdAt: '2026-11-30T12:00:05.000Z',
      nextRetryAt: baseTime,
    };

    const result = coalesceOutboxMutation([createMut], deleteMut);
    expect(result).toHaveLength(0);
  });

  it('computes bounded exponential backoff in ms', () => {
    expect(calculateBackoffMs(0)).toBe(1000);
    expect(calculateBackoffMs(1)).toBe(2000);
    expect(calculateBackoffMs(3)).toBe(8000);
    expect(calculateBackoffMs(10)).toBe(60000);
  });
});
