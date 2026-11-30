import { daysBetween, isItemStale, type RecallItem } from '@recallstack/shared';
import { Check, Copy, FileText, Terminal } from 'lucide-react';
import { useState } from 'react';

interface ItemCardProps {
  item: RecallItem;
  onOpen: (item: RecallItem) => void;
  onTagClick?: (tag: string) => void;
  badgeLabel?: string;
}

const MASTERY_STYLES: Record<RecallItem['masteryLevel'], string> = {
  new: 'border-hairline text-ink-secondary bg-elevated',
  practicing: 'border-practicing/40 text-practicing bg-practicing/10',
  confident: 'border-confident/40 text-confident bg-confident/10',
};

/**
 * High-contrast vault card presenting technical hints/notes with zero drop-shadow clutter.
 */
export function ItemCard({ item, onOpen, onTagClick, badgeLabel }: ItemCardProps) {
  const [copied, setCopied] = useState(false);
  const stale = isItemStale(item);
  const daysAgo = daysBetween(item.updatedAt);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const target = item.codeSnippet ?? item.content;
    try {
      await navigator.clipboard.writeText(target);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      // Clipboard blocked in non-HTTPS test context
    }
  };

  return (
    <article
      data-flip-id={item.id}
      onClick={() => onOpen(item)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(item);
        }
      }}
      tabIndex={0}
      role="button"
      className="flip-card group flex cursor-pointer flex-col justify-between gap-3 rounded-md border border-hairline bg-surface p-4 text-left transition-colors hover:border-ink-muted focus:border-accent focus:outline-hidden"
    >
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            {item.type === 'hint' ? (
              <Terminal className="h-3.5 w-3.5 text-accent" />
            ) : (
              <FileText className="h-3.5 w-3.5 text-tech" />
            )}
            <span className="font-mono uppercase tracking-wider">{item.type}</span>
            {badgeLabel && (
              <span className="rounded border border-tech/40 bg-tech/10 px-1.5 py-0.5 font-mono text-[10px] uppercase text-tech">
                {badgeLabel}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {stale && (
              <span className="rounded border border-forgot/40 bg-forgot/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-forgot">
                STALE 30d+
              </span>
            )}
            <span
              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase ${MASTERY_STYLES[item.masteryLevel]}`}
            >
              {item.masteryLevel}
            </span>
          </div>
        </div>

        <h3 className="text-sm font-semibold leading-snug text-ink group-hover:text-white">
          {item.title}
        </h3>

        {item.codeSnippet ? (
          <div className="flex items-center justify-between gap-2 rounded border border-hairline bg-canvas px-2.5 py-1.5 font-mono text-xs text-tech">
            <code className="truncate">{item.codeSnippet.split('\n')[0]}</code>
            <button
              type="button"
              onClick={handleCopy}
              aria-label={`Copy snippet from ${item.title}`}
              className="shrink-0 rounded p-1 text-ink-muted hover:bg-elevated hover:text-ink"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-confident" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
        ) : (
          <p className="line-clamp-2 text-xs leading-relaxed text-ink-secondary">{item.content}</p>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap gap-1">
          {item.tags.slice(0, 4).map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTagClick?.(tag);
              }}
              className="rounded border border-hairline bg-elevated px-1.5 py-0.5 font-mono text-[11px] text-tech hover:border-tech/50"
            >
              #{tag}
            </button>
          ))}
        </div>
        <span className="shrink-0 font-mono text-[11px] text-ink-muted tabular-nums">
          {daysAgo === 0 ? 'today' : `${daysAgo}d ago`}
        </span>
      </div>
    </article>
  );
}
