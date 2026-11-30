import { isItemStale } from '@recallstack/shared';
import { Plus, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ItemCard } from '../components/ItemCard.js';
import { useRecall } from '../context/RecallContext.js';
import { captureFlipState, playFlipFrom, type Flip } from '../lib/motion.js';

type FilterTab = 'all' | 'hint' | 'note' | 'stale';

/**
 * Filterable Vault index with tag facets and GSAP Flip card transitions.
 */
export function VaultPage() {
  const { items, route, navigate } = useRecall();
  const [filter, setFilter] = useState<FilterTab>(route.initialFilter ?? 'all');
  const [selectedTag, setSelectedTag] = useState<string | undefined>(route.filterTag);
  const gridRef = useRef<HTMLDivElement>(null);
  const flipStateRef = useRef<Flip.FlipState | null>(null);

  useEffect(() => {
    if (route.filterTag) setSelectedTag(route.filterTag);
    if (route.initialFilter) setFilter(route.initialFilter);
  }, [route.filterTag, route.initialFilter]);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      for (const tag of item.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([tag]) => tag);
  }, [items]);

  const visibleItems = useMemo(() => {
    return items.filter((item) => {
      if (filter === 'hint' && item.type !== 'hint') return false;
      if (filter === 'note' && item.type !== 'note') return false;
      if (filter === 'stale' && !isItemStale(item)) return false;
      if (selectedTag && !item.tags.includes(selectedTag)) return false;
      return true;
    });
  }, [filter, items, selectedTag]);

  const triggerFilterChange = (nextFilter: FilterTab, nextTag?: string) => {
    if (gridRef.current) {
      flipStateRef.current = captureFlipState(gridRef.current.querySelectorAll('.flip-card'));
    }
    setFilter(nextFilter);
    setSelectedTag(nextTag);
  };

  useEffect(() => {
    if (flipStateRef.current) {
      playFlipFrom(flipStateRef.current);
      flipStateRef.current = null;
    }
  }, [filter, selectedTag, visibleItems.length]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">Knowledge Vault</h1>
          <p className="text-xs text-ink-secondary">
            {visibleItems.length} of {items.length} entries shown
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate({ page: 'note', noteId: 'new' })}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
        >
          <Plus className="h-4 w-4" />
          <span>New Deep Note</span>
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { key: 'all', label: 'All' },
            { key: 'hint', label: 'Quick Hints' },
            { key: 'note', label: 'Deep Notes' },
            { key: 'stale', label: 'Stale 30+d' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => triggerFilterChange(tab.key, selectedTag)}
            className={`min-h-9 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              filter === tab.key
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-hairline bg-surface text-ink-secondary hover:text-ink'
            }`}
          >
            {tab.label}
          </button>
        ))}

        {selectedTag && (
          <button
            type="button"
            onClick={() => triggerFilterChange(filter, undefined)}
            className="inline-flex min-h-9 items-center gap-1 rounded-md border border-tech/40 bg-tech/10 px-2.5 py-1 font-mono text-xs text-tech"
          >
            <span>#{selectedTag}</span>
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      {/* Tag Cloud */}
      {allTags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {allTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => triggerFilterChange(filter, selectedTag === tag ? undefined : tag)}
              className={`rounded border px-2 py-0.5 font-mono text-[11px] transition-colors ${
                selectedTag === tag
                  ? 'border-tech bg-tech/15 text-tech'
                  : 'border-hairline bg-surface text-ink-secondary hover:text-ink'
              }`}
            >
              #{tag}
            </button>
          ))}
        </div>
      )}

      {visibleItems.length === 0 ? (
        <div className="rounded-md border border-hairline bg-surface p-10 text-center">
          <p className="text-sm text-ink-secondary">No items match this filter.</p>
        </div>
      ) : (
        <div ref={gridRef} className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {visibleItems.map((item) => (
            <ItemCard
              key={item.id}
              item={item}
              onOpen={(entry) => navigate({ page: 'note', noteId: entry.id })}
              onTagClick={(tag) => triggerFilterChange(filter, tag)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
