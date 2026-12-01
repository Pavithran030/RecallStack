import { createEmptyCard, fsrs, Rating, State, type Card, type Grade } from 'ts-fsrs';
import { calculateNextReview, type Sm2Result } from './sm2.js';
import type { MasteryLevel, RecallItem, ReviewQuality, SchedulerKind } from './types.js';

const fsrsEngine = fsrs({ maximum_interval: 365, enable_fuzz: false });

function qualityToFsrsGrade(quality: ReviewQuality): Grade {
  if (quality === 1) return Rating.Again;
  if (quality === 3) return Rating.Hard;
  return Rating.Good;
}

function itemToFsrsCard(item: Pick<RecallItem, 'easinessFactor' | 'interval' | 'repetitions' | 'masteryLevel' | 'lastReviewedAt' | 'nextReviewAt' | 'createdAt'>): Card {
  const base = createEmptyCard(new Date(item.createdAt));
  if (item.repetitions <= 0 && item.masteryLevel === 'new') {
    return base;
  }

  // Approximate FSRS stability & difficulty cleanly from SM-2 history for migration parity (R-04)
  const inferredDifficulty = Math.min(10, Math.max(1, 11 - (item.easinessFactor || 2.5) * 2.5));
  const inferredStability = Math.max(0.5, item.interval || 1);
  const state =
    item.masteryLevel === 'relearning'
      ? State.Relearning
      : item.masteryLevel === 'confident' || item.masteryLevel === 'practicing'
        ? State.Review
        : State.Learning;

  return {
    ...base,
    due: new Date(item.nextReviewAt),
    stability: inferredStability,
    difficulty: inferredDifficulty,
    scheduled_days: item.interval,
    reps: item.repetitions,
    lapses: item.masteryLevel === 'relearning' ? 1 : 0,
    state,
    last_review: item.lastReviewedAt ? new Date(item.lastReviewedAt) : undefined,
  };
}

function fsrsStateToMastery(state: State, reps: number, scheduledDays: number): MasteryLevel {
  if (state === State.Relearning) return 'relearning';
  if (state === State.New) return 'new';
  if (state === State.Review && reps >= 3 && scheduledDays >= 6) return 'confident';
  return 'practicing';
}

/**
 * Unified spaced-repetition scheduler supporting fixed SM-2 or FSRS (via ts-fsrs, R-04).
 */
export function scheduleReview(
  item: Pick<
    RecallItem,
    'easinessFactor' | 'interval' | 'repetitions' | 'masteryLevel' | 'lastReviewedAt' | 'nextReviewAt' | 'createdAt'
  >,
  quality: ReviewQuality,
  scheduler: SchedulerKind = 'sm2',
  now: Date = new Date(),
  options: { fuzz?: boolean } = {},
): Sm2Result {
  if (scheduler === 'sm2') {
    return calculateNextReview(item, quality, now, options);
  }

  const card = itemToFsrsCard(item);
  const { card: nextCard } = fsrsEngine.next(card, now, qualityToFsrsGrade(quality));
  const intervalDays = Math.max(1, Math.min(365, Math.round(nextCard.scheduled_days || 1)));
  const inferredEf = Math.min(
    3.0,
    Math.max(1.3, Math.round(((11 - nextCard.difficulty) / 2.5) * 100) / 100),
  );

  return {
    easinessFactor: inferredEf,
    interval: intervalDays,
    repetitions: nextCard.reps,
    masteryLevel: fsrsStateToMastery(nextCard.state, nextCard.reps, intervalDays),
    nextReviewAt: nextCard.due.toISOString(),
    lastReviewedAt: now.toISOString(),
  };
}

/**
 * Compute human-readable next intervals for Forgot / Hard / Fresh review buttons (§5.5 / §10.7).
 */
export function previewNextIntervals(
  item: Pick<
    RecallItem,
    'easinessFactor' | 'interval' | 'repetitions' | 'masteryLevel' | 'lastReviewedAt' | 'nextReviewAt' | 'createdAt'
  >,
  scheduler: SchedulerKind = 'sm2',
  now: Date = new Date(),
): Record<ReviewQuality, string> {
  const formatDays = (days: number) => (days >= 30 ? `${Math.round(days / 30)} mo` : `${days} d`);
  return {
    1: formatDays(scheduleReview(item, 1, scheduler, now, { fuzz: false }).interval),
    3: formatDays(scheduleReview(item, 3, scheduler, now, { fuzz: false }).interval),
    5: formatDays(scheduleReview(item, 5, scheduler, now, { fuzz: false }).interval),
  };
}
