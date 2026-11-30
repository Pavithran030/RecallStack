import { AlertTriangle, ArrowRight, Flame, Layers, Plus, Terminal } from 'lucide-react';
import { useRef, useState } from 'react';
import { ItemCard } from '../components/ItemCard.js';
import { useRecall } from '../context/RecallContext.js';
import { gsap, useGSAP } from '../lib/motion.js';

/**
 * Primary operational dashboard prioritizing the 3-second Quick Hint capture,
 * 5-minute Daily Review queue, and Stale Topic alerts.
 */
export function HomePage() {
  const { items, dueItems, trackerStats, navigate, captureQuickHint } = useRecall();
  const [quickInput, setQuickInput] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      gsap.from('.dash-block', {
        opacity: 0,
        y: 8,
        duration: 0.14,
        stagger: 0.03,
        ease: 'power2.out',
      });
    },
    { scope: containerRef },
  );

  const recentHints = items.slice(0, 6);
  const masteryPct =
    trackerStats.mastery.total > 0
      ? Math.round((trackerStats.mastery.confident / trackerStats.mastery.total) * 100)
      : 0;

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = quickInput.trim();
    if (!clean) return;
    await captureQuickHint(clean);
    setQuickInput('');
  };

  return (
    <div ref={containerRef} className="space-y-6">
      <div className="dash-block flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-ink-muted">
            Personal Recall Vault
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">
            Capture fast. Retain permanently.
          </h1>
        </div>
        <button
          type="button"
          onClick={() => navigate({ page: 'note', noteId: 'new' })}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:border-ink-muted hover:bg-elevated"
        >
          <Plus className="h-3.5 w-3.5 text-tech" />
          <span>New Deep Note</span>
        </button>
      </div>

      {/* Zero-friction 3-second inline Quick Hint capture bar */}
      <form
        onSubmit={(e) => void handleQuickSubmit(e)}
        className="dash-block flex items-center gap-2 rounded-md border border-hairline bg-surface px-3.5 py-2.5 focus-within:border-accent"
      >
        <Terminal className="h-4 w-4 shrink-0 text-accent" />
        <input
          type="text"
          value={quickInput}
          onChange={(e) => setQuickInput(e.target.value)}
          placeholder="> hint git: undo commit keep staged -> git reset --soft HEAD~1"
          aria-label="Inline quick hint capture"
          className="w-full bg-transparent font-mono text-sm text-ink placeholder:text-ink-muted focus:outline-hidden"
        />
        <button
          type="submit"
          className="min-h-8 shrink-0 rounded bg-accent px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover"
        >
          Save
        </button>
      </form>

      {/* Metrics & Today's 5-Minute Review CTA */}
      <div className="dash-block grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="flex flex-col justify-between rounded-md border border-hairline bg-surface p-4 sm:col-span-2">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-ink-secondary">
                <Layers className="h-4 w-4 text-accent" />
                <span>5-Minute Daily Refresh</span>
              </div>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">
                {dueItems.length} {dueItems.length === 1 ? 'card' : 'cards'} due today
              </p>
              <p className="mt-1 text-xs text-ink-secondary">
                SM-2 spaced repetition prioritizes fading memories first.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate({ page: 'review' })}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-md bg-accent px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-accent-hover"
            >
              <span>{dueItems.length > 0 ? 'Start Refresh' : 'Open Deck'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-4 space-y-1.5">
            <div className="flex justify-between text-[11px] text-ink-muted">
              <span>Vault Mastery ({trackerStats.mastery.confident} confident)</span>
              <span className="font-mono tabular-nums text-ink">{masteryPct}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-elevated">
              <div
                className="h-full bg-confident transition-all"
                style={{ width: `${masteryPct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-md border border-hairline bg-surface p-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-ink-secondary">
              <span className="flex items-center gap-1.5">
                <Flame className="h-4 w-4 text-accent" />
                Active Streak
              </span>
              <span className="font-mono text-lg font-semibold tabular-nums text-ink">
                {trackerStats.currentStreak}d
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-ink-secondary">
              <span className="flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-practicing" />
                Stale 30+ Days
              </span>
              <span className="font-mono text-lg font-semibold tabular-nums text-forgot">
                {trackerStats.staleItems.length}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate({ page: 'tracker' })}
            className="mt-4 inline-flex min-h-9 w-full items-center justify-center rounded border border-hairline bg-elevated text-xs text-ink-secondary transition-colors hover:text-ink"
          >
            View 365-Day Curve
          </button>
        </div>
      </div>

      {/* Stale Topic Alert Banner if any exist */}
      {trackerStats.staleItems.length > 0 && (
        <div className="dash-block flex flex-wrap items-center justify-between gap-3 rounded-md border border-forgot/35 bg-forgot/10 px-4 py-3">
          <div className="flex items-center gap-2.5 text-xs text-ink">
            <AlertTriangle className="h-4 w-4 shrink-0 text-forgot" />
            <span>
              <strong>
                {trackerStats.staleItems.length} dormant{' '}
                {trackerStats.staleItems.length === 1 ? 'topic' : 'topics'}
              </strong>{' '}
              inactive for 30+ days (e.g.{' '}
              <span className="font-mono text-ink-secondary">
                {trackerStats.staleItems[0]?.title}
              </span>
              ).
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigate({ page: 'vault', initialFilter: 'stale' })}
            className="rounded border border-forgot/40 bg-canvas px-2.5 py-1 font-mono text-[11px] text-forgot hover:bg-surface"
          >
            Inspect Stale
          </button>
        </div>
      )}

      {/* Recent Captures */}
      <section className="dash-block space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink">Recent Hints &amp; Notes</h2>
          <button
            type="button"
            onClick={() => navigate({ page: 'vault' })}
            className="text-xs text-tech hover:underline"
          >
            View all ({items.length})
          </button>
        </div>

        {recentHints.length === 0 ? (
          <div className="rounded-md border border-hairline bg-surface p-8 text-center">
            <p className="font-mono text-xs text-ink-muted">
              Vault is empty. Type `&gt; hint tag: command` above to save your first item.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {recentHints.map((item) => (
              <ItemCard
                key={item.id}
                item={item}
                onOpen={(entry) => navigate({ page: 'note', noteId: entry.id })}
                onTagClick={(tag) => navigate({ page: 'vault', filterTag: tag })}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
