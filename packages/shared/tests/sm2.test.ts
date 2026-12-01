import { describe, expect, it } from 'vitest';
import { calculateNextReview, daysOverdue, isItemOverdue } from '../src/sm2.js';

describe('calculateNextReview (SM-2 v2)', () => {
  const now = new Date('2026-12-01T10:00:00.000Z');

  it('graduates first Fresh review from new -> practicing with interval 1', () => {
    const res = calculateNextReview(
      { easinessFactor: 2.5, interval: 0, repetitions: 0, masteryLevel: 'new' },
      5,
      now,
      { fuzz: false },
    );

    expect(res.repetitions).toBe(1);
    expect(res.interval).toBe(1);
    expect(res.masteryLevel).toBe('practicing');
    expect(res.easinessFactor).toBeCloseTo(2.6, 2);
  });

  it('graduates to confident after 3 Fresh reviews and caps interval at 365 days (R-03)', () => {
    const third = calculateNextReview(
      { easinessFactor: 2.6, interval: 6, repetitions: 2, masteryLevel: 'practicing' },
      5,
      now,
      { fuzz: false },
    );
    expect(third.repetitions).toBe(3);
    expect(third.masteryLevel).toBe('confident');

    const capped = calculateNextReview(
      { easinessFactor: 2.8, interval: 300, repetitions: 6, masteryLevel: 'confident' },
      5,
      now,
      { fuzz: false },
    );
    expect(capped.interval).toBe(365);
  });

  it('moves forgotten practicing/confident items into relearning rather than new (R-03)', () => {
    const res = calculateNextReview(
      { easinessFactor: 2.5, interval: 15, repetitions: 4, masteryLevel: 'confident' },
      1,
      now,
      { fuzz: false },
    );
    expect(res.repetitions).toBe(0);
    expect(res.interval).toBe(1);
    expect(res.masteryLevel).toBe('relearning');
  });

  it('keeps never-practiced new items at new when forgotten', () => {
    const res = calculateNextReview(
      { easinessFactor: 2.5, interval: 0, repetitions: 0, masteryLevel: 'new' },
      1,
      now,
      { fuzz: false },
    );
    expect(res.masteryLevel).toBe('new');
  });
});

describe('isItemOverdue (R-01)', () => {
  const now = new Date('2026-12-01T10:00:00.000Z');

  it('does NOT mark a confident item with future 60-day interval as overdue even if created months ago', () => {
    expect(
      isItemOverdue(
        {
          nextReviewAt: '2027-01-15T10:00:00.000Z',
          repetitions: 4,
          deletedAt: null,
        },
        now,
      ),
    ).toBe(false);
  });

  it('flags items whose nextReviewAt is >= 14 days in the past', () => {
    expect(
      isItemOverdue(
        {
          nextReviewAt: '2026-11-16T09:00:00.000Z',
          repetitions: 2,
          deletedAt: null,
        },
        now,
      ),
    ).toBe(true);
    expect(daysOverdue('2026-11-16T09:00:00.000Z', now)).toBe(15);
  });

  it('excludes soft-deleted items from overdue tracking', () => {
    expect(
      isItemOverdue(
        {
          nextReviewAt: '2026-10-01T00:00:00.000Z',
          repetitions: 1,
          deletedAt: '2026-11-30T00:00:00.000Z',
        },
        now,
      ),
    ).toBe(false);
  });
});
