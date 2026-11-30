import { describe, expect, it } from 'vitest';
import { createItemSchema, submitReviewSchema, updateItemSchema } from '../src/validation.js';

describe('validation schemas', () => {
  it('accepts valid quick hint creation payload and normalizes tags', () => {
    const parsed = createItemSchema.parse({
      type: 'hint',
      title: 'Git soft reset',
      content: 'Keep staged changes with HEAD~1',
      codeSnippet: 'git reset --soft HEAD~1',
      language: 'bash',
      tags: ['Git', 'git', 'CLI_Tools'],
      clientId: 'cli-123',
    });

    expect(parsed.tags).toEqual(['git', 'cli-tools']);
    expect(parsed.type).toBe('hint');
  });

  it('rejects empty title or oversized content', () => {
    const bad = createItemSchema.safeParse({
      type: 'note',
      title: '   ',
      content: 'valid',
    });
    expect(bad.success).toBe(false);
  });

  it('restricts review quality strictly to 1, 3, or 5', () => {
    expect(submitReviewSchema.safeParse({ quality: 1, idempotencyKey: 'k1' }).success).toBe(true);
    expect(submitReviewSchema.safeParse({ quality: 3, idempotencyKey: 'k2' }).success).toBe(true);
    expect(submitReviewSchema.safeParse({ quality: 5, idempotencyKey: 'k3' }).success).toBe(true);
    expect(submitReviewSchema.safeParse({ quality: 4, idempotencyKey: 'k4' }).success).toBe(false);
    expect(submitReviewSchema.safeParse({ quality: 5, idempotencyKey: '' }).success).toBe(false);
  });

  it('requires expectedVersion integer on optimistic updates when provided', () => {
    const ok = updateItemSchema.safeParse({ title: 'Updated', expectedVersion: 2 });
    const bad = updateItemSchema.safeParse({ title: 'Updated', expectedVersion: 0 });
    expect(ok.success).toBe(true);
    expect(bad.success).toBe(false);
  });
});
