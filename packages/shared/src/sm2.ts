import type { MasteryLevel, RecallItem, ReviewQuality } from './types.js';

export interface Sm2State {
  easinessFactor: number;
  interval: number;
  repetitions: number;
  masteryLevel: MasteryLevel;
}

export interface Sm2Result extends Sm2State {
  nextReviewAt: string;
  lastReviewedAt: string;
}

const MS_PER_DAY = 86_400_000;
const MIN_EASINESS = 1.3;
const STALE_THRESHOLD_DAYS = 30;

function roundTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Compute updated SM-2 spaced repetition state from the current card metrics and recall quality.
 * Quality scale maps to RecallStack UI buttons: 1 = Forgot, 3 = Hard, 5 = Fresh.
 */
export function calculateNextReview(
  state: Sm2State,
  quality: ReviewQuality,
  now: Date = new Date(),
): Sm2Result {
  const prevEf = Number.isFinite(state.easinessFactor) ? state.easinessFactor : 2.5;
  const qualityDelta = 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02);
  const nextEf = roundTwoDecimals(Math.max(MIN_EASINESS, prevEf + qualityDelta));

  let repetitions: number;
  let interval: number;
  let masteryLevel: MasteryLevel;

  if (quality === 1) {
    repetitions = 0;
    interval = 1;
    masteryLevel = 'new';
  } else {
    repetitions = state.repetitions + 1;

    if (repetitions === 1) {
      interval = 1;
    } else if (repetitions === 2) {
      interval = quality === 3 ? 3 : 6;
    } else {
      const multiplier = quality === 3 ? Math.max(MIN_EASINESS, nextEf - 0.15) : nextEf;
      interval = Math.max(1, Math.round(state.interval * multiplier));
    }

    const canGraduateToConfident =
      quality === 5
        ? repetitions >= 3 && interval >= 6
        : repetitions >= 4 && interval >= 14;
    masteryLevel = canGraduateToConfident ? 'confident' : 'practicing';
  }

  const nextReviewAt = new Date(now.getTime() + interval * MS_PER_DAY).toISOString();

  return {
    easinessFactor: nextEf,
    interval,
    repetitions,
    masteryLevel,
    nextReviewAt,
    lastReviewedAt: now.toISOString(),
  };
}

/**
 * Compute non-negative whole days elapsed between an ISO timestamp and a reference date.
 */
export function daysBetween(isoTimestamp: string, now: Date = new Date()): number {
  const thenMs = Date.parse(isoTimestamp);
  if (Number.isNaN(thenMs)) return 0;
  return Math.max(0, Math.floor((now.getTime() - thenMs) / MS_PER_DAY));
}

/**
 * Returns true if an active item has not been touched or reviewed within the last 30 days.
 */
export function isItemStale(
  item: Pick<RecallItem, 'createdAt' | 'lastReviewedAt' | 'deletedAt'>,
  now: Date = new Date(),
): boolean {
  if (item.deletedAt) return false;
  const anchor = item.lastReviewedAt ?? item.createdAt;
  return daysBetween(anchor, now) >= STALE_THRESHOLD_DAYS;
}
