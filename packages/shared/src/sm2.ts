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

export interface Sm2Options {
  fuzz?: boolean;
  fuzzFactor?: number;
}

const MS_PER_DAY = 86_400_000;
const MIN_EASINESS = 1.3;
const MAX_INTERVAL_DAYS = 365;
const OVERDUE_THRESHOLD_DAYS = 14;

function roundTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

function applyIntervalFuzz(interval: number, fuzzFactor?: number): number {
  if (interval < 4) return interval;
  const raw = fuzzFactor !== undefined ? fuzzFactor : (Math.random() * 2 - 1) * 0.05;
  const fuzzed = Math.round(interval * (1 + raw));
  return Math.min(MAX_INTERVAL_DAYS, Math.max(1, fuzzed));
}

/**
 * Compute updated SM-2 spaced repetition state from current card metrics and recall quality.
 * Quality scale maps to RecallStack UI buttons: 1 = Forgot, 3 = Hard, 5 = Fresh.
 */
export function calculateNextReview(
  state: Sm2State,
  quality: ReviewQuality,
  now: Date = new Date(),
  options: Sm2Options = {},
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
    masteryLevel = state.masteryLevel === 'new' ? 'new' : 'relearning';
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

    interval = Math.min(MAX_INTERVAL_DAYS, interval);
    if (options.fuzz !== false) {
      interval = applyIntervalFuzz(interval, options.fuzzFactor);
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
 * Compute whole days an item is overdue past its scheduled nextReviewAt.
 */
export function daysOverdue(nextReviewAt: string, now: Date = new Date()): number {
  return daysBetween(nextReviewAt, now);
}

/**
 * Returns true if an active item's scheduled review date was missed by >= 14 days (R-01).
 * A confident item scheduled 60 days out is NOT flagged as overdue prematurely.
 */
export function isItemOverdue(
  item: Pick<RecallItem, 'nextReviewAt' | 'repetitions' | 'deletedAt'>,
  now: Date = new Date(),
): boolean {
  if (item.deletedAt) return false;
  return daysOverdue(item.nextReviewAt, now) >= OVERDUE_THRESHOLD_DAYS;
}

/** @deprecated Kept temporarily for internal callers; delegates to isItemOverdue. */
export function isItemStale(
  item: Pick<RecallItem, 'nextReviewAt' | 'repetitions' | 'deletedAt'>,
  now: Date = new Date(),
): boolean {
  return isItemOverdue(item, now);
}
