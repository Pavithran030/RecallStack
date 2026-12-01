# ADR 005 — Dual SM-2 & Optional FSRS-6 Scheduler

- **Status**: Accepted
- **Date**: 2026-12-01

## Context

RecallStack launched with deterministic SM-2 intervals stored in Postgres (`submit_review_tx`), while modern spaced-repetition workflows benefit from FSRS memory stability modeling (`ts-fsrs`).

## Decision

Kept SM-2 (`sm2.ts` + server `submit_review_tx`) as the safe baseline default while integrating `ts-fsrs@6.0.1` cleanly behind `SchedulerKind` (`'sm2' | 'fsrs'`) in `packages/shared/src/scheduler.ts`, selectable in Settings and surfaced dynamically on review rating buttons (`previewNextIntervals`).

## Consequences

- Zero database schema breakage across existing SM-2 items; interval and mastery state sync compatibly across server and offline queues.
- Users can toggle SM-2 vs FSRS-6 locally without re-migrating vault cards.
