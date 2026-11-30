import { describe, expect, it } from 'vitest';
import { calculateNextReview, daysBetween, isItemStale } from '../src/sm2.js';

describe('calculateNextReview (SM-2)', () => {
  const now = new Date('2026-11-30T10:00:00.000Z');

  it('graduates first Fresh review from new -> practicing with interval 1', () => {
    const res = calculateNextReview(
      {
        easinessFactor: 2.5,
        interval: 0,
        repetitions: 0,
        masteryLevel: 'new',
      },
      5,
      now,
    );

    expect(res.repetitions).toBe(1);
    expect(res.interval).toBe(1);
    expect(res.masteryLevel).toBe('practicing');
    expect(res.easinessFactor).toBeCloseTo(2.6, 2);
    expect(res.nextReviewAt).toBe('2026-12-01T10:00:00.000Z');
  });

  it('reaches confident mastery after 3 consecutive Fresh reviews and interval >= 6', () => {
    const second = calculateNextReview(
      {
        easinessFactor: 2.6,
        interval: 1,
        repetitions: 1,
        masteryLevel: 'practicing',
      },
      5,
      now,
    );
    expect(second.interval).toBe(6);
    expect(second.repetitions).toBe(2);
    expect(second.masteryLevel).toBe('practicing');

    const third = calculateNextReview(
      {
        easinessFactor: second.easinessFactor,
        interval: second.interval,
        repetitions: second.repetitions,
        masteryLevel: second.masteryLevel,
      },
      5,
      now,
    );
    expect(third.repetitions).toBe(3);
    expect(third.interval).toBeGreaterThanOrEqual(15);
    expect(third.masteryLevel).toBe('confident');
  });

  it('keeps Hard review intervals tighter than Fresh and clamps EF floor at 1.3', () => {
    const res = calculateNextReview(
      {
        easinessFactor: 1.35,
        interval: 6,
        repetitions: 2,
        masteryLevel: 'practicing',
      },
      3,
      now,
    );

    expect(res.easinessFactor).toBe(1.3);
    expect(res.repetitions).toBe(3);
    expect(res.interval).toBeGreaterThanOrEqual(6);
    expect(res.masteryLevel).toBe('practicing');
  });

  it('resets repetitions, interval=1, and masteryLevel=new on Forgot (quality 1)', () => {
    const res = calculateNextReview(
      {
        easinessFactor: 2.5,
        interval: 15,
        repetitions: 4,
        masteryLevel: 'confident',
      },
      1,
      now,
    );

    expect(res.repetitions).toBe(0);
    expect(res.interval).toBe(1);
    expect(res.masteryLevel).toBe('new');
    expect(res.easinessFactor).toBeLessThan(2.5);
    expect(res.easinessFactor).toBeGreaterThanOrEqual(1.3);
  });
});

describe('isItemStale', () => {
  const now = new Date('2026-11-30T10:00:00.000Z');

  it('marks items dormant >= 30 days as stale when not deleted', () => {
    expect(
      isItemStale(
        {
          createdAt: '2026-10-01T10:00:00.000Z',
          lastReviewedAt: '2026-10-31T09:00:00.000Z',
          deletedAt: null,
        },
        now,
      ),
    ).toBe(true);
  });

  it('does not mark recently reviewed or soft-deleted items as stale', () => {
    expect(
      isItemStale(
        {
          createdAt: '2026-09-01T10:00:00.000Z',
          lastReviewedAt: '2026-11-10T10:00:00.000Z',
          deletedAt: null,
        },
        now,
      ),
    ).toBe(false);

    expect(
      isItemStale(
        {
          createdAt: '2026-09-01T10:00:00.000Z',
          lastReviewedAt: null,
          deletedAt: '2026-11-29T10:00:00.000Z',
        },
        now,
      ),
    ).toBe(false);
  });

  it('computes non-negative whole day difference', () => {
    expect(daysBetween('2026-11-01T00:00:00.000Z', now)).toBe(29);
  });
});
