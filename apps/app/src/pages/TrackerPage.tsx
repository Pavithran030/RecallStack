import { daysBetween } from '@recallstack/shared';
import { AlertTriangle, Award, Flame, Layers } from 'lucide-react';
import { HeatmapSvg } from '../components/HeatmapSvg.js';
import { useRecall } from '../context/RecallContext.js';

/**
 * 365-Day Learning Curve Tracker with streaks, mastery distribution, and Stale Topics queue.
 */
export function TrackerPage() {
  const { trackerStats, navigate } = useRecall();
  const { mastery, heatmap, staleItems, currentStreak, longestStreak, totalReviews, dueTodayCount } =
    trackerStats;

  const total = Math.max(1, mastery.total);
  const confidentPct = Math.round((mastery.confident / total) * 100);
  const practicingPct = Math.round((mastery.practicing / total) * 100);
  const newPct = Math.max(0, 100 - confidentPct - practicingPct);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink">Learning-Curve Tracker</h1>
        <p className="text-xs text-ink-secondary">
          Daily consistency heatmap, SM-2 mastery progression, and fading-topic recovery.
        </p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-md border border-hairline bg-surface p-4">
          <div className="flex items-center gap-1.5 text-xs text-ink-secondary">
            <Flame className="h-3.5 w-3.5 text-accent" />
            <span>Current Streak</span>
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-ink">
            {currentStreak}d
          </p>
        </div>

        <div className="rounded-md border border-hairline bg-surface p-4">
          <div className="flex items-center gap-1.5 text-xs text-ink-secondary">
            <Award className="h-3.5 w-3.5 text-tech" />
            <span>Longest Streak</span>
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-ink">
            {longestStreak}d
          </p>
        </div>

        <div className="rounded-md border border-hairline bg-surface p-4">
          <div className="flex items-center gap-1.5 text-xs text-ink-secondary">
            <Layers className="h-3.5 w-3.5 text-confident" />
            <span>365d Events</span>
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-ink">
            {totalReviews}
          </p>
        </div>

        <div className="rounded-md border border-hairline bg-surface p-4">
          <div className="flex items-center gap-1.5 text-xs text-ink-secondary">
            <AlertTriangle className="h-3.5 w-3.5 text-practicing" />
            <span>Due Now</span>
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-accent">
            {dueTodayCount}
          </p>
        </div>
      </div>

      {/* 365-Day Heatmap */}
      <section className="rounded-md border border-hairline bg-surface p-5">
        <HeatmapSvg days={heatmap} />
      </section>

      {/* Mastery distribution */}
      <section className="space-y-3 rounded-md border border-hairline bg-surface p-5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-ink">Mastery Breakdown</span>
          <span className="font-mono text-ink-muted tabular-nums">{mastery.total} items total</span>
        </div>

        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-canvas">
          <div className="bg-confident" style={{ width: `${confidentPct}%` }} />
          <div className="bg-practicing" style={{ width: `${practicingPct}%` }} />
          <div className="bg-ink-muted/40" style={{ width: `${newPct}%` }} />
        </div>

        <div className="flex flex-wrap gap-5 pt-1 text-xs">
          <span className="flex items-center gap-2 text-ink-secondary">
            <span className="h-2.5 w-2.5 rounded-xs bg-confident" />
            Confident: <strong className="font-mono text-ink">{mastery.confident}</strong>
          </span>
          <span className="flex items-center gap-2 text-ink-secondary">
            <span className="h-2.5 w-2.5 rounded-xs bg-practicing" />
            Practicing: <strong className="font-mono text-ink">{mastery.practicing}</strong>
          </span>
          <span className="flex items-center gap-2 text-ink-secondary">
            <span className="h-2.5 w-2.5 rounded-xs bg-ink-muted/60" />
            New / Reset: <strong className="font-mono text-ink">{mastery.new}</strong>
          </span>
        </div>
      </section>

      {/* Stale 30+ Days Topics */}
      <section className="space-y-3 rounded-md border border-hairline bg-surface p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-forgot" />
            <h2 className="text-sm font-semibold text-ink">Stale Topics (30+ Days Dormant)</h2>
          </div>
          {staleItems.length > 0 && (
            <button
              type="button"
              onClick={() => navigate({ page: 'review' })}
              className="rounded bg-accent px-2.5 py-1 text-xs font-medium text-white hover:bg-accent-hover"
            >
              Refresh Queue
            </button>
          )}
        </div>

        {staleItems.length === 0 ? (
          <p className="text-xs text-ink-secondary">No stale topics detected. Great retention cadence.</p>
        ) : (
          <div className="divide-y divide-hairline rounded border border-hairline bg-canvas">
            {staleItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate({ page: 'note', noteId: item.id })}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-elevated"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-ink">{item.title}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-tech">
                    {item.tags.map((t) => `#${t}`).join(' ') || item.type}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-xs text-forgot tabular-nums">
                  {daysBetween(item.lastReviewedAt ?? item.createdAt)}d idle
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
