import { useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import InputAdornment from '@mui/material/InputAdornment';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import ClearIcon from '@mui/icons-material/Clear';
import IconButton from '@mui/material/IconButton';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import SearchIcon from '@mui/icons-material/Search';
import type { SearchResultItem } from '@recallstack/shared';
import { useRecall } from '../../app/RecallProvider.js';
import { filterAndSearchItems, type VaultFilter } from '../../data/local-query.js';
import { usePlatform } from '../../platform/index.js';

export function VaultPage({
  initialFilter = 'all',
  onNavigate,
  onOpenCapture,
}: {
  initialFilter?: VaultFilter;
  onNavigate: (path: string) => void;
  onOpenCapture: () => void;
}) {
  const { items, user, api } = useRecall();
  const platform = usePlatform();

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<VaultFilter>(initialFilter);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [remoteResults, setRemoteResults] = useState<SearchResultItem[] | null>(null);
  const [searchMode, setSearchMode] = useState<'local' | 'hybrid' | 'keyword_fallback'>('local');
  const [semanticDegraded, setSemanticDegraded] = useState(false);

  useEffect(() => {
    setFilter(initialFilter);
  }, [initialFilter]);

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
    () => filterAndSearchItems(items, { query, filter, tag: selectedTag }),
    [items, query, filter, selectedTag],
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
        const filtered =
          filter === 'hint' || filter === 'note'
            ? res.items.filter((i) => i.type === filter)
            : res.items;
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
  }, [api, filter, platform, query, selectedTag, user]);

  const displayed = remoteResults ?? localResults;

  return (
    <Stack spacing={2.5}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
        <Box>
          <Typography variant="h1">Vault</Typography>
          <Typography variant="body2" color="text.secondary">
            {items.length} saved item{items.length === 1 ? '' : 's'}
          </Typography>
        </Box>
        {query.trim().length >= 2 ? (
          <Chip
            size="small"
            variant="outlined"
            label={
              searchMode === 'hybrid'
                ? 'Hybrid Semantic + FTS'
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
        placeholder="Search titles, commands, code snippets, #tags..."
        onKeyDown={(e) => {
          if (e.key === 'Escape') setQuery('');
        }}
        slotProps={{
          input: {
            'aria-label': 'Search vault',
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
          Semantic vector search is temporarily unavailable; displaying keyword &amp; fuzzy matches.
        </Alert>
      ) : null}

      <Stack spacing={1}>
        <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap' }}>
          {(['all', 'hint', 'note', 'overdue'] as const).map((kind) => (
            <Chip
              key={kind}
              label={
                kind === 'all'
                  ? 'All'
                  : kind === 'hint'
                    ? 'Hints'
                    : kind === 'note'
                      ? 'Notes'
                      : 'Overdue'
              }
              color={filter === kind ? 'primary' : 'default'}
              variant={filter === kind ? 'filled' : 'outlined'}
              onClick={() => setFilter(kind)}
            />
          ))}
        </Stack>

        {allTags.length > 0 ? (
          <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap' }}>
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
            <Typography variant="h3" gutterBottom>
              No matching items
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Try another search term, clear filters, or capture a new note.
            </Typography>
            <Stack direction="row" spacing={1.5} sx={{ justifyContent: 'center' }}>
              {(query || selectedTag || filter !== 'all') ? (
                <Button
                  variant="outlined"
                  onClick={() => {
                    setQuery('');
                    setSelectedTag(null);
                    setFilter('all');
                  }}
                >
                  Clear Filters
                </Button>
              ) : null}
              <Button variant="contained" onClick={onOpenCapture}>
                Quick Capture
              </Button>
            </Stack>
          </Box>
        ) : (
          <List disablePadding>
            {displayed.map((item, idx) => (
              <ListItem key={item.id} disablePadding divider={idx < displayed.length - 1}>
                <ListItemButton
                  onClick={() => onNavigate(`/item/${item.id}`)}
                  sx={{ px: 2.5, py: 1.75 }}
                >
                  <ListItemText
                    primary={
                      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                        <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                          {item.title}
                        </Typography>
                        <Chip
                          size="small"
                          variant="outlined"
                          label={item.type === 'hint' ? 'Hint' : 'Note'}
                        />
                        <Chip size="small" label={item.masteryLevel} />
                        {item.private ? <LockOutlinedIcon fontSize="small" color="action" /> : null}
                        {item.syncState === 'pending' ? (
                          <Chip size="small" color="warning" variant="outlined" label="Pending" />
                        ) : null}
                        {item.syncState === 'conflict' ? (
                          <Chip size="small" color="error" variant="outlined" label="Conflict" />
                        ) : null}
                      </Stack>
                    }
                    secondary={
                      <Stack spacing={0.75} sx={{ mt: 0.5 }}>
                        <Typography variant="body2" color="text.secondary" noWrap>
                          {item.codeSnippet ? `${item.codeSnippet} — ${item.content}` : item.content}
                        </Typography>
                        {item.tags.length > 0 ? (
                          <Stack direction="row" spacing={0.5} sx={{ flexWrap: 'wrap' }}>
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
            ))}
          </List>
        )}
      </Paper>
    </Stack>
  );
}
