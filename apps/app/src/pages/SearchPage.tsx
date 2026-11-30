import type { SearchResultItem } from '@recallstack/shared';
import { Search as SearchIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ItemCard } from '../components/ItemCard.js';
import { useRecall } from '../context/RecallContext.js';
import { apiClient } from '../lib/api-client.js';
import { searchLocalItems } from '../storage/sync-engine.js';

/**
 * Instant Hybrid Search combining <10ms local SQLite/IndexedDB matching with Neon FTS + pgvector RRF.
 */
export function SearchPage() {
  const { items, user, navigate } = useRecall();
  const [query, setQuery] = useState('');
  const [remoteResults, setRemoteResults] = useState<SearchResultItem[] | null>(null);
  const [modeLabel, setModeLabel] = useState<'local' | 'hybrid' | 'keyword_fallback'>('local');
  const [searchingRemote, setSearchingRemote] = useState(false);

  const localResults = useMemo(() => searchLocalItems(items, query), [items, query]);

  useEffect(() => {
    const clean = query.trim();
    if (!user || clean.length < 2) {
      setRemoteResults(null);
      setModeLabel('local');
      return;
    }

    let cancelled = false;
    setSearchingRemote(true);
    const timer = window.setTimeout(() => {
      void apiClient
        .search(clean)
        .then((res) => {
          if (cancelled) return;
          setRemoteResults(res.items);
          setModeLabel(res.mode === 'hybrid' ? 'hybrid' : 'keyword_fallback');
        })
        .catch(() => {
          if (!cancelled) {
            setRemoteResults(null);
            setModeLabel('local');
          }
        })
        .finally(() => {
          if (!cancelled) setSearchingRemote(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, user]);

  const displayResults = useMemo(() => {
    if (!remoteResults) return localResults;
    // Merge unsynced local-only entries cleanly on top of remote RRF matches
    const seen = new Set(remoteResults.map((r) => r.id));
    const localOnly = localResults.filter((l) => l.id.startsWith('local-') && !seen.has(l.id));
    return [...localOnly, ...remoteResults];
  }, [localResults, remoteResults]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink">Hybrid Search</h1>
        <p className="text-xs text-ink-secondary">
          Instant local match + Postgres full-text &amp; 768d pgvector RRF ranking.
        </p>
      </div>

      <div className="flex items-center gap-2.5 rounded-md border border-hairline bg-surface px-4 py-3 focus-within:border-accent">
        <SearchIcon className="h-4 w-4 shrink-0 text-ink-muted" />
        <input
          type="search"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search commands, flags (--soft), tags, or concepts..."
          aria-label="Search vault"
          className="w-full bg-transparent font-mono text-sm text-ink placeholder:text-ink-muted focus:outline-hidden"
        />
        <span className="shrink-0 rounded border border-hairline bg-canvas px-2 py-0.5 font-mono text-[10px] uppercase text-tech">
          {searchingRemote
            ? 'Searching...'
            : modeLabel === 'hybrid'
              ? 'Hybrid RRF'
              : modeLabel === 'keyword_fallback'
                ? 'FTS Fallback'
                : 'Local Instant'}
        </span>
      </div>

      {displayResults.length === 0 ? (
        <div className="rounded-md border border-hairline bg-surface p-10 text-center">
          <p className="text-sm text-ink-secondary">No matches found for &ldquo;{query}&rdquo;.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {displayResults.map((entry) => (
            <ItemCard
              key={entry.id}
              item={entry}
              badgeLabel={entry.matchReason}
              onOpen={(item) => navigate({ page: 'note', noteId: item.id })}
              onTagClick={(tag) => setQuery(tag)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
