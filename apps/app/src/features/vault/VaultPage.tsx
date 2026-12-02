import { useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import ClearIcon from '@mui/icons-material/Clear';
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined';
import PushPinIcon from '@mui/icons-material/PushPin';
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined';
import SearchIcon from '@mui/icons-material/Search';
import { countChecklistProgress, type SearchResultItem } from '@recallstack/shared';
import { useRecall } from '../../app/RecallProvider.js';
import { filterAndSearchItems, type VaultFilter } from '../../data/local-query.js';
import { usePlatform } from '../../platform/index.js';
import { NoteMetaBadges } from '../editor/NoteMetaBadges.js';
import { summarizeNotePreview } from '../editor/templates-ui.js';

const FILTER_OPTIONS: ReadonlyArray<{ value: VaultFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'pinned', label: 'Pinned' },
  { value: 'note', label: 'Notes' },
  { value: 'hint', label: 'Study Cards' },
  { value: 'checklist', label: 'Checklists' },
  { value: 'overdue', label: 'Overdue' },
];

export function VaultPage({
  initialFilter = 'all',
  initialCollection = null,
  onNavigate,
  onOpenCapture,
}: {
  initialFilter?: VaultFilter;
  initialCollection?: string | null;
  onNavigate: (path: string) => void;
  onOpenCapture: () => void;
}) {
  const { items, collections, user, api, togglePin } = useRecall();
  const platform = usePlatform();

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<VaultFilter>(initialFilter);
  const [selectedCollection, setSelectedCollection] = useState<string | null>(initialCollection);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [remoteResults, setRemoteResults] = useState<SearchResultItem[] | null>(null);
  const [searchMode, setSearchMode] = useState<'local' | 'hybrid' | 'keyword_fallback'>('local');
  const [semanticDegraded, setSemanticDegraded] = useState(false);

  useEffect(() => {
    setFilter(initialFilter);
  }, [initialFilter]);

  useEffect(() => {
    setSelectedCollection(initialCollection ?? null);
  }, [initialCollection]);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      if (item.deletedAt) continue;
      for (const tag of item.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 14)
      .map(([tag]) => tag);
  }, [items]);

  const localResults = useMemo(
    () =>
      filterAndSearchItems(items, {
        query,
        filter,
        tag: selectedTag,
        collection: selectedCollection,
      }),
    [items, query, filter, selectedTag, selectedCollection],
  );

  // Async server hybrid RRF enhancement when online & signed in
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2 || !user || filter === 'overdue') {
      setRemoteResults(null);
      setSearchMode('local');
      setSemanticDegraded(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (!(await platform.network.isOnline())) return;
      try {
        const res = await api.search(trimmed, selectedTag, 25);
        if (cancelled) return;
        const filtered = res.items.filter((i) => {
          if (filter === 'pinned' && !i.pinned) return false;
          if ((filter === 'hint' || filter === 'note') && i.type !== filter) return false;
          if (filter === 'checklist') {
            const p = countChecklistProgress(i.content);
            if (p.total === 0 && i.template !== 'checklist') return false;
          }
          if (
            selectedCollection &&
            (i.collection ?? '').trim().toLowerCase() !== selectedCollection.trim().toLowerCase()
          ) {
            return false;
          }
          return true;
        });
        setRemoteResults(filtered);
        setSearchMode(res.mode === 'hybrid' ? 'hybrid' : 'keyword_fallback');
        setSemanticDegraded(res.semanticDegraded);
      } catch {
        if (!cancelled) {
          setRemoteResults(null);
          setSearchMode('local');
        }
      }
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [api, filter, platform, query, selectedCollection, selectedTag, user]);

  const displayed = remoteResults ?? localResults;
  const activeCount = items.filter((i) => !i.deletedAt).length;
  const hasActiveFilters = Boolean(
    query.trim() || selectedTag || selectedCollection || filter !== 'all',
  );

  return (
    <Stack spacing={2.5}>
      <Stack
        direction="row"
        sx={{
          justifyContent: 'space-between',
          alignItems: 'baseline',
          gap: 2,
          flexWrap: 'wrap',
          pb: 1.25,
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Box>
          <Typography variant="h1">
            {selectedCollection ? selectedCollection : 'Library'}
          </Typography>
          <Typography variant="body2" color="text.secondary" className="tabular-nums">
            {activeCount} saved note{activeCount === 1 ? '' : 's'}
          </Typography>
        </Box>

        {query.trim().length >= 2 ? (
          <Chip
            size="small"
            variant="outlined"
            label={
              searchMode === 'hybrid'
                ? 'Smart + Keyword Match'
                : searchMode === 'keyword_fallback'
                  ? 'Server Keyword Match'
                  : 'Instant Local Search'
            }
          />
        ) : null}
      </Stack>

      <TextField
        fullWidth
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search titles, notes, checklists, collections, or #tags..."
        onKeyDown={(e) => {
          if (e.key === 'Escape') setQuery('');
        }}
        slotProps={{
          input: {
            'aria-label': 'Search library',
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon color="action" />
              </InputAdornment>
            ),
            endAdornment: query ? (
              <InputAdornment position="end">
                <IconButton aria-label="Clear search" size="small" onClick={() => setQuery('')}>
                  <ClearIcon fontSize="small" />
                </IconButton>
              </InputAdornment>
            ) : undefined,
          },
        }}
      />

      {semanticDegraded ? (
        <Alert severity="info" variant="outlined">
          Semantic matching is temporarily unavailable; showing instant keyword matches.
        </Alert>
      ) : null}

      <Stack spacing={1.25}>
        <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
          {FILTER_OPTIONS.map((opt) => (
            <Chip
              key={opt.value}
              label={opt.label}
              color={filter === opt.value ? 'primary' : 'default'}
              variant={filter === opt.value ? 'filled' : 'outlined'}
              onClick={() => setFilter(opt.value)}
            />
          ))}
        </Stack>

        {collections.length > 0 ? (
          <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75, alignItems: 'center' }}>
            <Chip
              size="small"
              icon={<FolderOutlinedIcon />}
              label="All notebooks"
              color={selectedCollection === null ? 'primary' : 'default'}
              variant={selectedCollection === null ? 'filled' : 'outlined'}
              onClick={() => setSelectedCollection(null)}
            />
            {collections.map((col) => {
              const active = selectedCollection === col.name;
              return (
                <Chip
                  key={col.name}
                  size="small"
                  label={`${col.name} (${col.count})`}
                  className="tabular-nums"
                  color={active ? 'primary' : 'default'}
                  variant={active ? 'filled' : 'outlined'}
                  onClick={() => setSelectedCollection(active ? null : col.name)}
                />
              );
            })}
          </Stack>
        ) : null}

        {allTags.length > 0 ? (
          <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.6 }}>
            {allTags.map((tag) => {
              const active = selectedTag === tag;
              return (
                <Chip
                  key={tag}
                  size="small"
                  label={`#${tag}`}
                  color={active ? 'primary' : 'default'}
                  variant={active ? 'filled' : 'outlined'}
                  onClick={() => setSelectedTag(active ? null : tag)}
                />
              );
            })}
          </Stack>
        ) : null}
      </Stack>

      <Paper sx={{ overflow: 'hidden' }}>
        {displayed.length === 0 ? (
          <Box sx={{ p: 4, textAlign: 'center' }}>
            <Typography variant="h2" gutterBottom>
              No matching notes
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Try another phrase, switch filters, or start a fresh note.
            </Typography>
            <Stack direction="row" sx={{ gap: 1.5, justifyContent: 'center', flexWrap: 'wrap' }}>
              {hasActiveFilters ? (
                <Button
                  variant="outlined"
                  onClick={() => {
                    setQuery('');
                    setSelectedTag(null);
                    setSelectedCollection(null);
                    setFilter('all');
                  }}
                >
                  Clear Filters
                </Button>
              ) : null}
              <Button variant="contained" onClick={onOpenCapture}>
                New Note
              </Button>
            </Stack>
          </Box>
        ) : (
          <List disablePadding>
            {displayed.map((item, idx) => {
              const summary = summarizeNotePreview(item.content, item.codeSnippet, item.title);
              return (
                <ListItem
                  key={item.id}
                  disablePadding
                  divider={idx < displayed.length - 1}
                  secondaryAction={
                    <Tooltip title={item.pinned ? 'Unpin note' : 'Pin note'}>
                      <IconButton
                        edge="end"
                        size="small"
                        aria-label={item.pinned ? `Unpin ${item.title}` : `Pin ${item.title}`}
                        onClick={() => void togglePin(item.id)}
                        sx={{
                          color: item.pinned ? 'var(--rs-ochre-ink)' : 'text.secondary',
                        }}
                      >
                        {item.pinned ? (
                          <PushPinIcon fontSize="small" />
                        ) : (
                          <PushPinOutlinedIcon fontSize="small" />
                        )}
                      </IconButton>
                    </Tooltip>
                  }
                >
                  <ListItemButton
                    onClick={() => onNavigate(`/item/${item.id}`)}
                    sx={{ px: 2.5, py: 1.75, pr: 6 }}
                  >
                    <ListItemText
                      primary={
                        <Stack spacing={0.5}>
                          <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                            {item.title}
                          </Typography>
                          <NoteMetaBadges item={item} showPin={false} />
                        </Stack>
                      }
                      secondary={
                        <Stack spacing={0.75} sx={{ mt: 0.75 }}>
                          {summary ? (
                            <Typography variant="body2" color="text.secondary" noWrap>
                              {summary}
                            </Typography>
                          ) : null}
                          {item.tags.length > 0 ? (
                            <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.5 }}>
                              {item.tags.slice(0, 5).map((tag) => (
                                <Chip key={tag} size="small" label={`#${tag}`} />
                              ))}
                            </Stack>
                          ) : null}
                        </Stack>
                      }
                      slotProps={{
                        primary: { component: 'div' },
                        secondary: { component: 'div' },
                      }}
                    />
                  </ListItemButton>
                </ListItem>
              );
            })}
          </List>
        )}
      </Paper>
    </Stack>
  );
}
