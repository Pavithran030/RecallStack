import { describe, expect, it } from 'vitest';
import { previewNextIntervals, scheduleReview } from '../src/scheduler.js';

describe('unified SM-2 + FSRS scheduler (R-04)', () => {
  const now = new Date('2026-12-01T10:00:00.000Z');
  const baseItem = {
    easinessFactor: 2.5,
    interval: 6,
    repetitions: 2,
    masteryLevel: 'practicing' as const,
    lastReviewedAt: '2026-11-25T10:00:00.000Z',
    nextReviewAt: '2026-12-01T10:00:00.000Z',
    createdAt: '2026-11-01T10:00:00.000Z',
  };

  it('schedules reviews via both sm2 and fsrs and clamps max interval to 365 days', () => {
    const sm2Res = scheduleReview(baseItem, 5, 'sm2', now, { fuzz: false });
    const fsrsRes = scheduleReview(baseItem, 5, 'fsrs', now);

    expect(sm2Res.interval).toBeGreaterThanOrEqual(6);
    expect(sm2Res.interval).toBeLessThanOrEqual(365);
    expect(fsrsRes.interval).toBeGreaterThanOrEqual(1);
    expect(fsrsRes.interval).toBeLessThanOrEqual(365);
  });

  it('previews intervals cleanly for Forgot / Hard / Fresh buttons', () => {
    const sm2Preview = previewNextIntervals(baseItem, 'sm2', now);
    const fsrsPreview = previewNextIntervals(baseItem, 'fsrs', now);

    expect(sm2Preview[1]).toBe('1 d');
    expect(sm2Preview[5]).toMatch(/\d+ d/);
    expect(fsrsPreview[1]).toMatch(/\d+ d/);
  });
});
