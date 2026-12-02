import { useEffect, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import CheckBoxOutlinedIcon from '@mui/icons-material/CheckBoxOutlined';
import LocalFireDepartmentIcon from '@mui/icons-material/LocalFireDepartment';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import PushPinIcon from '@mui/icons-material/PushPin';
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined';
import SaveIcon from '@mui/icons-material/Save';
import {
  countChecklistProgress,
  isItemOverdue,
  normalizeCollection,
  parseQuickCapture,
  type ItemTemplate,
  type ItemType,
} from '@recallstack/shared';
import { useRecall } from '../../app/RecallProvider.js';
import { FormattingToolbar } from '../editor/FormattingToolbar.js';
import { NoteMetaBadges } from '../editor/NoteMetaBadges.js';
import {
  EDITOR_COLLECTION_OPTIONS,
  EDITOR_TEMPLATES,
  resolveTemplateComposerSwitch,
  summarizeNotePreview,
} from '../editor/templates-ui.js';

export function TodayPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { items, collections, dueItems, trackerStats, createItem, togglePin, showToast } = useRecall();
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  const [template, setTemplate] = useState<ItemTemplate>('blank');
  const [explicitType, setExplicitType] = useState<ItemType | undefined>(undefined);
  const [collection, setCollection] = useState('');
  const [rawInput, setRawInput] = useState('');
  const [debouncedInput, setDebouncedInput] = useState('');
  const [pinned, setPinned] = useState(false);
  const [isPrivate, setIsPrivate] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedInput(rawInput);
    }, 80);
    return () => window.clearTimeout(timer);
  }, [rawInput]);

  const preview = debouncedInput.trim() ? parseQuickCapture(debouncedInput) : null;
  const checklist = countChecklistProgress(debouncedInput);
  const overdueCount = items.filter((i) => !i.deletedAt && isItemOverdue(i)).length;

  const activeItems = items.filter((i) => !i.deletedAt);
  const sortedNotes = [...activeItems]
    .sort((a, b) => {
      if (Number(b.pinned) !== Number(a.pinned)) return Number(b.pinned) - Number(a.pinned);
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    })
    .slice(0, 8);
  const activeChecklists = activeItems
    .map((item) => ({ item, progress: countChecklistProgress(item.content) }))
    .filter(({ progress }) => progress.total > 0)
    .slice(0, 5);
  const pinnedCount = activeItems.filter((i) => i.pinned).length;

  const collectionOptions = Array.from(
    new Set([...collections.map((c) => c.name), ...EDITOR_COLLECTION_OPTIONS]),
  );

  const handleSelectTemplate = (nextId: ItemTemplate) => {
    const res = resolveTemplateComposerSwitch(nextId, rawInput, template);
    setTemplate(res.template);
    setExplicitType(res.template === 'blank' ? undefined : res.type);
    setRawInput(res.nextText);
    if (!collection.trim() && res.suggestedCollection) {
      setCollection(res.suggestedCollection);
    }
  };

  const handleSave = async () => {
    if (!rawInput.trim() || saving) return;
    setSaving(true);
    try {
      await createItem(rawInput, {
        ...(explicitType ? { type: explicitType } : {}),
        pinned,
        collection: normalizeCollection(collection),
        template,
        private: isPrivate,
      });
      setRawInput('');
      setDebouncedInput('');
      setTemplate('blank');
      setExplicitType(undefined);
      setCollection('');
      setPinned(false);
      setIsPrivate(false);
      showToast({ message: 'Saved to your library.', severity: 'success' });
    } catch (err) {
      showToast({
        message: err instanceof Error ? err.message : 'Failed to save note.',
        severity: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack spacing={3}>
      {/* Asymmetric Headline Strip with inline recall status */}
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        sx={{
          justifyContent: 'space-between',
          alignItems: { xs: 'flex-start', sm: 'baseline' },
          gap: 1.5,
          pb: 1.5,
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Box>
          <Typography variant="h1">Today</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Capture ideas, lists, highlights, or study cards — organized quietly in one place.
          </Typography>
        </Box>

        <Typography
          variant="body2"
          color="text.secondary"
          className="tabular-nums"
          sx={{ fontWeight: 500 }}
        >
          {activeItems.length} {activeItems.length === 1 ? 'note' : 'notes'} &middot; {pinnedCount} pinned
        </Typography>
      </Stack>

      <Grid container spacing={3} sx={{ alignItems: 'flex-start' }}>
        {/* Left Main Writing & Notes Column */}
        <Grid size={{ xs: 12, md: 8 }}>
          <Stack spacing={3}>
            <Paper sx={{ p: { xs: 2, sm: 2.5 } }}>
              <Stack spacing={1.5}>
                <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75, alignItems: 'center' }}>
                  {EDITOR_TEMPLATES.map((tpl) => {
                    const active = template === tpl.id;
                    return (
                      <Chip
                        key={tpl.id}
                        size="small"
                        label={tpl.label}
                        color={active ? 'primary' : 'default'}
                        variant={active ? 'filled' : 'outlined'}
                        onClick={() => handleSelectTemplate(tpl.id)}
                      />
                    );
                  })}
                </Stack>

                <TextField
                  inputRef={composerRef}
                  multiline
                  minRows={3}
                  maxRows={9}
                  fullWidth
                  label="Quick note"
                  slotProps={{ inputLabel: { shrink: true } }}
                  placeholder={
                    EDITOR_TEMPLATES.find((t) => t.id === template)?.placeholder ??
                    EDITOR_TEMPLATES[0]!.placeholder
                  }
                  value={rawInput}
                  onChange={(e) => setRawInput(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      void handleSave();
                    }
                  }}
                />

                <FormattingToolbar value={rawInput} onChange={setRawInput} inputRef={composerRef} />

                {preview ? (
                  <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75, alignItems: 'center' }}>
                    <Chip
                      size="small"
                      color="primary"
                      variant="outlined"
                      label={(explicitType ?? preview.type) === 'hint' ? 'Study Card' : 'Note'}
                    />
                    {checklist.total > 0 ? (
                      <Chip
                        size="small"
                        variant="outlined"
                        className="tabular-nums"
                        label={`${checklist.checked}/${checklist.total} tasks`}
                      />
                    ) : null}
                    {preview.language ? (
                      <Chip size="small" variant="outlined" label={preview.language} />
                    ) : null}
                    {preview.tags.map((tag) => (
                      <Chip key={tag} size="small" label={`#${tag}`} />
                    ))}
                  </Stack>
                ) : null}

                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                  sx={{
                    justifyContent: 'space-between',
                    alignItems: { xs: 'stretch', sm: 'center' },
                    gap: 1.5,
                    pt: 0.5,
                  }}
                >
                  <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ gap: 1.25, alignItems: { sm: 'center' } }}>
                    <Autocomplete
                      freeSolo
                      size="small"
                      options={collectionOptions}
                      value={collection}
                      onInputChange={(_, val) => setCollection(val)}
                      onChange={(_, val) => setCollection(typeof val === 'string' ? val : '')}
                      sx={{ minWidth: { sm: 185 } }}
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          label="Collection"
                          placeholder="Reading, Kitchen..."
                          slotProps={{
                            ...params.slotProps,
                            inputLabel: { ...params.slotProps?.inputLabel, shrink: true },
                          }}
                        />
                      )}
                    />

                    <Stack direction="row" sx={{ gap: 1.5, alignItems: 'center' }}>
                      <FormControlLabel
                        sx={{ m: 0 }}
                        control={
                          <Switch
                            size="small"
                            checked={pinned}
                            onChange={(e) => setPinned(e.target.checked)}
                          />
                        }
                        label={
                          <Stack direction="row" sx={{ alignItems: 'center', gap: 0.4, ml: 0.5 }}>
                            <PushPinOutlinedIcon fontSize="inherit" color="action" />
                            <Typography variant="caption" color="text.secondary">
                              Pin
                            </Typography>
                          </Stack>
                        }
                      />

                      <FormControlLabel
                        sx={{ m: 0 }}
                        control={
                          <Switch
                            size="small"
                            checked={isPrivate}
                            onChange={(e) => setIsPrivate(e.target.checked)}
                          />
                        }
                        label={
                          <Stack direction="row" sx={{ alignItems: 'center', gap: 0.4, ml: 0.5 }}>
                            <LockOutlinedIcon fontSize="inherit" color="action" />
                            <Typography variant="caption" color="text.secondary">
                              Private
                            </Typography>
                          </Stack>
                        }
                      />
                    </Stack>
                  </Stack>

                  <Button
                    variant="contained"
                    startIcon={<SaveIcon />}
                    disabled={!rawInput.trim() || saving}
                    onClick={() => void handleSave()}
                  >
                    {saving ? 'Saving...' : 'Save Note'}
                  </Button>
                </Stack>
              </Stack>
            </Paper>

            {/* Open hairline-ruled Pinned & Recent Notes list */}
            <Box>
              <Stack
                direction="row"
                sx={{
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  pb: 1.25,
                  borderBottom: '1px solid',
                  borderColor: 'divider',
                }}
              >
                <Typography variant="h2">Pinned &amp; Recent Notes</Typography>
                <Button
                  size="small"
                  endIcon={<ArrowForwardIcon />}
                  onClick={() => onNavigate('/vault')}
                  className="tabular-nums"
                >
                  Open Library ({activeItems.length})
                </Button>
              </Stack>

              {sortedNotes.length === 0 ? (
                <Box sx={{ py: 4 }}>
                  <Typography variant="body2" color="text.secondary">
                    Your library is blank. Pick a template above or jot down your first note, list, or study card.
                  </Typography>
                </Box>
              ) : (
                <List disablePadding>
                  {sortedNotes.map((item) => {
                    const summary = summarizeNotePreview(
                      item.content,
                      item.codeSnippet,
                      item.title,
                    );
                    return (
                      <ListItem
                        key={item.id}
                        disablePadding
                        divider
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
                              {item.pinned ? <PushPinIcon fontSize="small" /> : <PushPinOutlinedIcon fontSize="small" />}
                            </IconButton>
                          </Tooltip>
                        }
                      >
                        <ListItemButton
                          onClick={() => onNavigate(`/item/${item.id}`)}
                          sx={{ px: 1.5, py: 1.5, pr: 6, borderRadius: 1 }}
                        >
                          <ListItemText
                            primary={
                              <Stack spacing={0.5}>
                                <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                                  {item.title}
                                </Typography>
                                <NoteMetaBadges item={item} compact showPin={false} />
                              </Stack>
                            }
                            secondary={
                              summary ? (
                                <Typography
                                  variant="body2"
                                  color="text.secondary"
                                  noWrap
                                  sx={{ mt: 0.75 }}
                                >
                                  {summary}
                                </Typography>
                              ) : null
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
            </Box>
          </Stack>
        </Grid>

        {/* Right Review Horizon & Collections Column */}
        <Grid size={{ xs: 12, md: 4 }}>
          <Stack spacing={3}>
            <Box
              sx={{
                p: 2.5,
                borderRadius: 1,
                border: '1px solid',
                borderColor: dueItems.length > 0 ? 'var(--rs-ochre-border)' : 'divider',
                bgcolor: dueItems.length > 0 ? 'var(--rs-ochre-bg)' : 'background.paper',
              }}
            >
              <Stack spacing={1.5}>
                <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
                  <Typography variant="h2">Due for Review</Typography>
                  <Stack direction="row" sx={{ alignItems: 'center', gap: 0.4, color: 'text.secondary' }}>
                    <LocalFireDepartmentIcon fontSize="small" />
                    <Typography variant="body2" className="tabular-nums" sx={{ fontWeight: 600 }}>
                      {trackerStats.currentStreak}d
                    </Typography>
                  </Stack>
                </Stack>

                <Typography variant="h1" className="tabular-nums">
                  {dueItems.length}
                </Typography>

                <Typography variant="body2" color="text.secondary">
                  {dueItems.length > 0
                    ? `card${dueItems.length === 1 ? '' : 's'} queued for active recall across your notebooks.`
                    : 'Zero cards overdue right now. Practice any recent note whenever you like.'}
                </Typography>

                <Button
                  variant="contained"
                  size="large"
                  fullWidth
                  startIcon={<PlayArrowIcon />}
                  onClick={() => onNavigate('/review')}
                >
                  {dueItems.length > 0 ? `Start Review (${dueItems.length})` : 'Open Review'}
                </Button>
              </Stack>
            </Box>

            {overdueCount > 0 ? (
              <Alert
                severity="info"
                action={
                  <Button
                    color="inherit"
                    size="small"
                    onClick={() => onNavigate('/vault?filter=overdue')}
                  >
                    Inspect
                  </Button>
                }
              >
                {overdueCount} item{overdueCount === 1 ? ' is' : 's are'} overdue by more than 14 days.
              </Alert>
            ) : null}

            <Divider />

            <Box>
              <Stack
                direction="row"
                sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 1 }}
              >
                <Typography variant="h3">Active Checklists</Typography>
                {activeChecklists.length > 0 ? (
                  <Button
                    size="small"
                    onClick={() => onNavigate('/vault?filter=checklist')}
                  >
                    All
                  </Button>
                ) : null}
              </Stack>

              {activeChecklists.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  Add `- [ ]` tasks to any note to track interactive checklist progress here.
                </Typography>
              ) : (
                <List dense disablePadding>
                  {activeChecklists.map(({ item, progress }) => (
                    <ListItem key={item.id} disablePadding divider>
                      <ListItemButton
                        onClick={() => onNavigate(`/item/${item.id}`)}
                        sx={{ px: 1, minHeight: 42, borderRadius: 1 }}
                      >
                        <CheckBoxOutlinedIcon
                          fontSize="small"
                          sx={{
                            mr: 1.25,
                            color:
                              progress.checked === progress.total
                                ? 'success.main'
                                : 'text.secondary',
                          }}
                        />
                        <ListItemText
                          primary={item.title}
                          slotProps={{ primary: { variant: 'body2', noWrap: true } }}
                        />
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          className="tabular-nums"
                          sx={{ ml: 1, fontWeight: 600 }}
                        >
                          {progress.checked}/{progress.total}
                        </Typography>
                      </ListItemButton>
                    </ListItem>
                  ))}
                </List>
              )}
            </Box>
          </Stack>
        </Grid>
      </Grid>
    </Stack>
  );
}
