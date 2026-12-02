import {
  countChecklistProgress,
  formatRecallItemsMarkdown,
  isItemOverdue,
  type HeatmapDay,
  type RecallItem,
  type SearchResultItem,
  type TrackerStats,
} from '@recallstack/shared';

export type VaultFilter = 'all' | 'pinned' | 'note' | 'hint' | 'checklist' | 'overdue';

export interface CollectionSummary {
  name: string;
  count: number;
}

export function getCollectionSummaries(items: readonly RecallItem[]): CollectionSummary[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (item.deletedAt) continue;
    const name = item.collection?.trim();
    if (!name) continue;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function filterAndSearchItems(
  items: readonly RecallItem[],
  opts: {
    query?: string;
    filter?: VaultFilter;
    tag?: string | null;
    collection?: string | null;
  } = {},
): SearchResultItem[] {
  const q = opts.query?.trim().toLowerCase() ?? '';
  const filter = opts.filter ?? 'all';
  const tag = opts.tag?.trim().toLowerCase() || null;
  const collection = opts.collection?.trim().toLowerCase() || null;
  const now = new Date();

  const results: SearchResultItem[] = [];

  for (const item of items) {
    if (item.deletedAt) continue;
    if (filter === 'pinned' && !item.pinned) continue;
    if (filter === 'hint' && item.type !== 'hint') continue;
    if (filter === 'note' && item.type !== 'note') continue;
    if (filter === 'checklist') {
      const progress = countChecklistProgress(item.content);
      if (progress.total === 0 && item.template !== 'checklist') continue;
    }
    if (filter === 'overdue' && !isItemOverdue(item, now)) continue;
    if (tag && !item.tags.some((t) => t.toLowerCase() === tag)) continue;
    if (collection && (item.collection ?? '').trim().toLowerCase() !== collection) continue;

    if (!q) {
      results.push({ ...item, score: 1, matchReason: 'local' });
      continue;
    }

    const title = item.title.toLowerCase();
    const content = item.content.toLowerCase();
    const code = (item.codeSnippet ?? '').toLowerCase();
    const tags = item.tags.join(' ').toLowerCase();
    const col = (item.collection ?? '').toLowerCase();

    let score = 0;
    if (title.includes(q)) score += 6;
    if (col.includes(q) || tags.includes(q)) score += 4;
    if (code.includes(q)) score += 3;
    if (content.includes(q)) score += 2;

    if (score === 0) {
      const tokens = q.split(/\s+/).filter(Boolean);
      const haystack = `${title} ${col} ${tags} ${code} ${content}`;
      const matched = tokens.filter((tok) => haystack.includes(tok));
      if (matched.length > 0) {
        score = matched.length / tokens.length;
      }
    }

    if (score > 0) {
      results.push({
        ...item,
        score,
        matchReason: tags.includes(q) || col.includes(q) ? 'tag' : 'local',
      });
    }
  }

  return results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (!q && Number(b.pinned) !== Number(a.pinned)) {
      return Number(b.pinned) - Number(a.pinned);
    }
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });
}

export function getLocalRelatedItems(
  items: readonly RecallItem[],
  targetId: string,
  limit: number = 5,
): RecallItem[] {
  const target = items.find((i) => i.id === targetId && !i.deletedAt);
  if (!target) return [];

  const targetTags = new Set(target.tags.map((t) => t.toLowerCase()));
  const words = new Set(
    `${target.title} ${target.content}`
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length >= 4),
  );

  return items
    .filter((i) => i.id !== targetId && !i.deletedAt)
    .map((candidate) => {
      let overlap = 0;
      for (const tag of candidate.tags) {
        if (targetTags.has(tag.toLowerCase())) overlap += 3;
      }
      const candWords = `${candidate.title} ${candidate.content}`.toLowerCase();
      for (const word of words) {
        if (candWords.includes(word)) overlap += 1;
      }
      return { candidate, overlap };
    })
    .filter((x) => x.overlap > 0)
    .sort((a, b) => b.overlap - a.overlap)
    .slice(0, limit)
    .map((x) => x.candidate);
}

/**
 * Compute offline/instant Progress statistics strictly from local items and recent review dates.
 */
export function computeLocalTrackerStats(
  items: readonly RecallItem[],
  reviewTimestamps: readonly string[] = [],
  now: Date = new Date(),
): TrackerStats {
  const active = items.filter((i) => !i.deletedAt);
  const nowMs = now.getTime();
  let dueTodayCount = 0;
  const overdueItems: RecallItem[] = [];

  const mastery = {
    new: 0,
    practicing: 0,
    relearning: 0,
    confident: 0,
    total: active.length,
  };

  for (const item of active) {
    mastery[item.masteryLevel] += 1;
    if (Date.parse(item.nextReviewAt) <= nowMs) {
      dueTodayCount += 1;
    }
    if (isItemOverdue(item, now)) {
      overdueItems.push(item);
    }
  }

  overdueItems.sort((a, b) => Date.parse(a.nextReviewAt) - Date.parse(b.nextReviewAt));

  // Build 84-day (12-week) heatmap anchored in local date keys
  const dayCounts = new Map<string, number>();
  const addReviewDate = (iso: string | null | undefined) => {
    if (!iso) return;
    const ms = Date.parse(iso);
    if (Number.isNaN(ms)) return;
    const key = new Date(ms).toISOString().slice(0, 10);
    dayCounts.set(key, (dayCounts.get(key) ?? 0) + 1);
  };

  if (reviewTimestamps.length > 0) {
    for (const ts of reviewTimestamps) addReviewDate(ts);
  } else {
    for (const item of active) addReviewDate(item.lastReviewedAt);
  }

  const heatmap: HeatmapDay[] = [];
  for (let i = 83; i >= 0; i -= 1) {
    const d = new Date(nowMs - i * 86_400_000).toISOString().slice(0, 10);
    heatmap.push({ date: d, count: dayCounts.get(d) ?? 0 });
  }

  let currentStreak = 0;
  for (let i = heatmap.length - 1; i >= 0; i -= 1) {
    const day = heatmap[i];
    if (!day) continue;
    if (i === heatmap.length - 1 && day.count === 0) continue;
    if (day.count > 0) currentStreak += 1;
    else break;
  }

  let longestStreak = 0;
  let run = 0;
  let totalReviews = 0;
  for (const day of heatmap) {
    totalReviews += day.count;
    if (day.count > 0) {
      run += 1;
      if (run > longestStreak) longestStreak = run;
    } else {
      run = 0;
    }
  }

  return {
    currentStreak,
    longestStreak: Math.max(longestStreak, currentStreak),
    dueTodayCount,
    totalReviews,
    mastery,
    heatmap,
    overdueItems: overdueItems.slice(0, 25),
  };
}

export function formatLocalMarkdownExport(items: readonly RecallItem[]): string {
  return formatRecallItemsMarkdown(items);
}
