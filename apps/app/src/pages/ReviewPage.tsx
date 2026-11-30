import type { ReviewQuality } from '@recallstack/shared';
import { CheckCircle2, Eye, Layers, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CodeBlock } from '../components/CodeBlock.js';
import { MarkdownView } from '../components/MarkdownView.js';
import { useRecall } from '../context/RecallContext.js';
import { gsap, useGSAP } from '../lib/motion.js';

/**
 * 5-Minute Daily Refresh SM-2 review deck with Space-to-reveal and 1/2/3 keyboard ratings.
 */
export function ReviewPage() {
  const { dueItems, items, submitReview, navigate } = useRecall();
  const [practiceAll, setPracticeAll] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [completedCount, setCompletedCount] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);

  const deck = practiceAll ? items : dueItems;
  const activeCard = deck[0] ?? null;

  useGSAP(
    () => {
      if (!activeCard || !cardRef.current) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      gsap.fromTo(
        cardRef.current,
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.14, ease: 'power2.out' },
      );
    },
    { dependencies: [activeCard?.id] },
  );

  const handleRate = useCallback(
    async (quality: ReviewQuality) => {
      if (!activeCard) return;
      setRevealed(false);
      setCompletedCount((c) => c + 1);
      await submitReview(activeCard.id, quality);
    },
    [activeCard, submitReview],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!activeCard) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.code === 'Space' && !revealed) {
        e.preventDefault();
        setRevealed(true);
      } else if (revealed) {
        if (e.key === '1') void handleRate(1);
        if (e.key === '2') void handleRate(3);
        if (e.key === '3') void handleRate(5);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeCard, handleRate, revealed]);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">5-Minute Daily Refresh</h1>
          <p className="font-mono text-xs text-ink-secondary tabular-nums">
            {deck.length} remaining · {completedCount} reviewed this session
          </p>
        </div>

        {dueItems.length === 0 && items.length > 0 && !practiceAll && (
          <button
            type="button"
            onClick={() => setPracticeAll(true)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded border border-hairline bg-surface px-3 py-1.5 text-xs text-ink-secondary hover:text-ink"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Practice All ({items.length})</span>
          </button>
        )}
      </div>

      {!activeCard ? (
        <div className="space-y-4 rounded-md border border-hairline bg-surface p-10 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-confident" />
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-ink">Queue Clear</h2>
            <p className="text-xs text-ink-secondary">
              You&apos;ve reviewed every item scheduled for right now.
            </p>
          </div>
          <div className="flex justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => navigate({ page: 'tracker' })}
              className="min-h-9 rounded bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
            >
              Inspect Streak Curve
            </button>
            {items.length > 0 && (
              <button
                type="button"
                onClick={() => setPracticeAll(true)}
                className="min-h-9 rounded border border-hairline bg-canvas px-4 py-2 text-xs text-ink-secondary hover:text-ink"
              >
                Cram Full Vault
              </button>
            )}
          </div>
        </div>
      ) : (
        <div ref={cardRef} className="rounded-md border border-hairline bg-surface p-6">
          <div className="flex items-center justify-between gap-2 border-b border-hairline pb-4">
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <Layers className="h-4 w-4 text-accent" />
              <span className="font-mono uppercase">{activeCard.type}</span>
              <span>·</span>
              <span className="font-mono">
                ef {activeCard.easinessFactor.toFixed(2)} · rep {activeCard.repetitions}
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              {activeCard.tags.slice(0, 3).map((t) => (
                <span
                  key={t}
                  className="rounded border border-hairline bg-elevated px-1.5 py-0.5 font-mono text-[11px] text-tech"
                >
                  #{t}
                </span>
              ))}
            </div>
          </div>

          <div className="py-6">
            <h2 className="text-lg font-semibold leading-snug text-ink">{activeCard.title}</h2>
          </div>

          {!revealed ? (
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-md border border-accent bg-accent/15 px-4 py-3 text-sm font-medium text-accent transition-colors hover:bg-accent/25"
            >
              <Eye className="h-4 w-4" />
              <span>Reveal Answer</span>
              <kbd className="ml-2 hidden rounded border border-accent/40 px-1.5 py-0.5 font-mono text-[10px] sm:inline">
                Space
              </kbd>
            </button>
          ) : (
            <div className="space-y-5 border-t border-hairline pt-5">
              <MarkdownView content={activeCard.content} />
              {activeCard.codeSnippet && (
                <CodeBlock code={activeCard.codeSnippet} language={activeCard.language} />
              )}

              <div className="grid grid-cols-3 gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => void handleRate(1)}
                  className="flex min-h-12 flex-col items-center justify-center rounded-md border border-forgot/40 bg-forgot/10 px-2 py-2 text-forgot transition-colors hover:bg-forgot/20"
                >
                  <span className="text-xs font-semibold">Forgot</span>
                  <span className="font-mono text-[10px] opacity-80">1 · Reset 1d</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleRate(3)}
                  className="flex min-h-12 flex-col items-center justify-center rounded-md border border-practicing/40 bg-practicing/10 px-2 py-2 text-practicing transition-colors hover:bg-practicing/20"
                >
                  <span className="text-xs font-semibold">Hard</span>
                  <span className="font-mono text-[10px] opacity-80">2 · Tighter</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleRate(5)}
                  className="flex min-h-12 flex-col items-center justify-center rounded-md border border-confident/40 bg-confident/10 px-2 py-2 text-confident transition-colors hover:bg-confident/20"
                >
                  <span className="text-xs font-semibold">Fresh</span>
                  <span className="font-mono text-[10px] opacity-80">3 · Advance</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
