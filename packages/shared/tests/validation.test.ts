import { describe, expect, it } from 'vitest';
import {
  clientErrorLogSchema,
  createItemSchema,
  submitReviewSchema,
  syncPushSchema,
  updateItemSchema,
} from '../src/validation.js';
import { uuidv7 } from '../src/id.js';

describe('validation schemas (SEC-06, S-03, R-02)', () => {
  it('enforces size caps on title, content, codeSnippet, and tags (SEC-06)', () => {
    expect(
      createItemSchema.safeParse({
        type: 'note',
        title: 'a'.repeat(201),
        content: 'valid',
      }).success,
    ).toBe(false);

    expect(
      createItemSchema.safeParse({
        type: 'note',
        title: 'valid',
        content: 'x'.repeat(50_001),
      }).success,
    ).toBe(false);

    expect(
      createItemSchema.safeParse({
        type: 'note',
        title: 'valid',
        content: 'valid',
        codeSnippet: 'c'.repeat(20_001),
      }).success,
    ).toBe(false);
  });

  it('requires expectedVersion on updateItemSchema (S-03)', () => {
    expect(updateItemSchema.safeParse({ title: 'New' }).success).toBe(false);
    expect(updateItemSchema.safeParse({ title: 'New', expectedVersion: 0 }).success).toBe(false);
    expect(updateItemSchema.safeParse({ title: 'New', expectedVersion: 2 }).success).toBe(true);
  });

  it('requires quality in {1,3,5}, idempotencyKey, and optional reviewedAt ISO timestamp (R-02)', () => {
    expect(
      submitReviewSchema.safeParse({
        quality: 5,
        idempotencyKey: 'k1',
        reviewedAt: '2026-12-01T08:00:00.000Z',
      }).success,
    ).toBe(true);
    expect(submitReviewSchema.safeParse({ quality: 4, idempotencyKey: 'k2' }).success).toBe(false);
  });

  it('validates Sync v2 push batches and bounded client error logs', () => {
    const id = uuidv7();
    expect(
      syncPushSchema.safeParse({
        mutations: [
          {
            mutationId: 'm-1',
            kind: 'create',
            item: {
              id,
              type: 'hint',
              title: 'UUIDv7 note',
              content: 'Client-owned ID',
              tags: ['sync'],
              private: true,
            },
          },
        ],
      }).success,
    ).toBe(true);

    expect(
      clientErrorLogSchema.safeParse({
        route: '/vault',
        message: 'x'.repeat(2049),
      }).success,
    ).toBe(false);
  });
});
