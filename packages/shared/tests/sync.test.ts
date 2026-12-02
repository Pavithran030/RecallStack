import { describe, expect, it } from 'vitest';
import {
  autoMergeMutation,
  calculateBackoffMs,
  coalesceOutboxMutation,
} from '../src/sync.js';
import type { OutboxMutation, RecallItem } from '../src/types.js';

function sampleItem(overrides?: Partial<RecallItem>): RecallItem {
  return {
    id: '01937f5a-0000-7000-8000-000000000001',
    userId: 'u1',
    type: 'note',
    title: 'Original title',
    content: 'Original body',
    codeSnippet: null,
    language: null,
    tags: ['git'],
    pinned: false,
    collection: null,
    template: null,
    private: false,
    masteryLevel: 'new',
    easinessFactor: 2.5,
    interval: 0,
    repetitions: 0,
    nextReviewAt: '2026-12-01T00:00:00.000Z',
    lastReviewedAt: null,
    embeddingStatus: 'pending',
    embeddingError: null,
    embeddingModel: null,
    version: 2,
    deletedAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('Sync v2 coalescing and 3-way conflict auto-merge (S-03)', () => {
  const baseTime = '2026-12-01T00:00:00.000Z';

  it('preserves first baseVersion and merges baseFields when coalescing consecutive updates', () => {
    const firstUpdate: OutboxMutation = {
      id: 'm1',
      entityId: 'id-1',
      kind: 'update',
      baseVersion: 2,
      baseFields: { title: 'Original title' },
      payload: { title: 'Edited title' },
      attempts: 0,
      createdAt: baseTime,
      nextRetryAt: baseTime,
    };

    const secondUpdate: OutboxMutation = {
      id: 'm2',
      entityId: 'id-1',
      kind: 'update',
      baseVersion: 3,
      baseFields: { content: 'Original body', title: 'Edited title' },
      payload: { content: 'Edited body' },
      attempts: 0,
      createdAt: '2026-12-01T00:00:05.000Z',
      nextRetryAt: baseTime,
    };

    const next = coalesceOutboxMutation([firstUpdate], secondUpdate);
    expect(next).toHaveLength(1);
    expect(next[0]?.baseVersion).toBe(2);
    expect(next[0]?.baseFields).toEqual({ title: 'Original title', content: 'Original body' });
    expect(next[0]?.payload).toEqual({ title: 'Edited title', content: 'Edited body' });
  });

  it('cancels create + delete for never-pushed client items', () => {
    const createMut: OutboxMutation = {
      id: 'm1',
      entityId: 'id-1',
      kind: 'create',
      payload: { id: 'id-1', type: 'hint', title: 'Temp', content: 'Temp', tags: [] },
      attempts: 0,
      createdAt: baseTime,
      nextRetryAt: baseTime,
    };
    const deleteMut: OutboxMutation = {
      id: 'm2',
      entityId: 'id-1',
      kind: 'delete',
      baseVersion: 1,
      payload: { expectedVersion: 1 },
      attempts: 0,
      createdAt: baseTime,
      nextRetryAt: baseTime,
    };

    expect(coalesceOutboxMutation([createMut], deleteMut)).toEqual([]);
  });

  it('auto-merges non-overlapping edits and tags set-union cleanly without UI conflict', () => {
    const server = sampleItem({
      title: 'Server updated title',
      content: 'Original body',
      tags: ['git', 'rebase'],
      version: 3,
    });

    const merged = autoMergeMutation(
      {
        id: 'm1',
        entityId: server.id,
        kind: 'update',
        baseVersion: 2,
        baseFields: { title: 'Original title', content: 'Original body', tags: ['git'] },
        payload: { content: 'Local updated body', tags: ['git', 'cli'] },
        attempts: 0,
        createdAt: baseTime,
        nextRetryAt: baseTime,
      },
      server,
    );

    expect(merged.clash).toEqual([]);
    expect(merged.keep).toEqual({
      content: 'Local updated body',
      tags: ['cli', 'git', 'rebase'],
    });
  });

  it('detects true field clashes when both sides edited the same field differently', () => {
    const server = sampleItem({ title: 'Server title', version: 3 });
    const merged = autoMergeMutation(
      {
        id: 'm1',
        entityId: server.id,
        kind: 'update',
        baseVersion: 2,
        baseFields: { title: 'Original title' },
        payload: { title: 'Local conflicting title' },
        attempts: 0,
        createdAt: baseTime,
        nextRetryAt: baseTime,
      },
      server,
    );

    expect(merged.clash).toEqual(['title']);
  });

  it('computes bounded backoff ms', () => {
    expect(calculateBackoffMs(0)).toBe(1000);
    expect(calculateBackoffMs(10)).toBe(60_000);
  });
});
