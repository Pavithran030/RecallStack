import { useEffect, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import Grid from '@mui/material/Grid';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CodeIcon from '@mui/icons-material/Code';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import PushPinIcon from '@mui/icons-material/PushPin';
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined';
import SaveIcon from '@mui/icons-material/Save';
import {
  normalizeCollection,
  type ItemTemplate,
  type ItemType,
} from '@recallstack/shared';
import { useRecall } from '../../app/RecallProvider.js';
import { FormattingToolbar } from '../editor/FormattingToolbar.js';
import { NoteMetaBadges } from '../editor/NoteMetaBadges.js';
import { EDITOR_COLLECTION_OPTIONS, EDITOR_TEMPLATES } from '../editor/templates-ui.js';
import { CodeBlock } from './CodeBlock.js';
import { MarkdownView } from './MarkdownView.js';
import { RelatedSidebar } from './RelatedSidebar.js';

export function ItemPage({
  itemId,
  onNavigate,
}: {
  itemId: string;
  onNavigate: (path: string) => void;
}) {
  const {
    items,
    collections,
    updateItem,
    togglePin,
    toggleChecklistTask,
    deleteItem,
    setConflictDialogOpen,
    showToast,
  } = useRecall();

  const item = items.find((i) => i.id === itemId && !i.deletedAt) ?? null;
  const contentInputRef = useRef<HTMLTextAreaElement | null>(null);

  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [type, setType] = useState<ItemType>('note');
  const [template, setTemplate] = useState<ItemTemplate>('blank');
  const [collection, setCollection] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [codeSnippet, setCodeSnippet] = useState('');
  const [language, setLanguage] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [pinned, setPinned] = useState(false);
  const [isPrivate, setIsPrivate] = useState(false);
  const [showReferenceFields, setShowReferenceFields] = useState(false);

  useEffect(() => {
    setEditing(false);
    setConfirmDelete(false);
    if (item) {
      setType(item.type);
      setTemplate(item.template ?? 'blank');
      setCollection(item.collection ?? '');
      setTitle(item.title);
      setContent(item.content);
      setCodeSnippet(item.codeSnippet ?? '');
      setLanguage(item.language ?? '');
      setTagsRaw(item.tags.map((t) => `#${t}`).join(' '));
      setPinned(Boolean(item.pinned));
      setIsPrivate(item.private);
      setShowReferenceFields(
        Boolean(item.codeSnippet?.trim()) || item.template === 'reference',
      );
    }
  }, [item?.id, item?.version]);

  if (!item) {
    return (
      <Paper sx={{ p: 4 }}>
        <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
          <Typography variant="h2">Note Not Found</Typography>
          <Typography color="text.secondary">
            This note may have been deleted or not yet synced to this device.
          </Typography>
          <Button startIcon={<ArrowBackIcon />} variant="outlined" onClick={() => onNavigate('/vault')}>
            Back to Library
          </Button>
        </Stack>
      </Paper>
    );
  }

  const collectionOptions = Array.from(
    new Set([...collections.map((c) => c.name), ...EDITOR_COLLECTION_OPTIONS]),
  );

  const handleSave = async () => {
    if (!title.trim() || !content.trim()) {
      showToast({ message: 'Title and note body are required.', severity: 'warning' });
      return;
    }
    const tags = Array.from(
      new Set(
        tagsRaw
          .split(/[\s,]+/)
          .map((t) => t.replace(/^#/, '').trim().toLowerCase())
          .filter(Boolean),
      ),
    ).slice(0, 10);

    await updateItem(item.id, {
      type,
      template,
      collection: normalizeCollection(collection),
      pinned,
      title: title.trim(),
      content: content.trim(),
      codeSnippet: codeSnippet.trim() ? codeSnippet : null,
      language: language.trim() ? language.trim().toLowerCase() : null,
      tags,
      private: isPrivate,
    });
    setEditing(false);
    showToast({ message: 'Note updated.', severity: 'success' });
  };

  const handleDelete = async () => {
    await deleteItem(item.id);
    setConfirmDelete(false);
    showToast({ message: 'Note moved to deleted tombstones.', severity: 'info' });
    onNavigate('/vault');
  };

  return (
    <Stack spacing={2.5}>
      <Stack
        direction="row"
        sx={{
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 1,
        }}
      >
        <Button startIcon={<ArrowBackIcon />} onClick={() => onNavigate('/vault')}>
          Library
        </Button>

        <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap' }}>
          {!editing ? (
            <>
              <Button
                variant="outlined"
                startIcon={item.pinned ? <PushPinIcon /> : <PushPinOutlinedIcon />}
                onClick={() => void togglePin(item.id)}
              >
                {item.pinned ? 'Pinned' : 'Pin'}
              </Button>
              <Button
                variant="outlined"
                startIcon={<PlayArrowIcon />}
                onClick={() => onNavigate('/review')}
              >
                Review
              </Button>
              <Button
                variant="contained"
                startIcon={<EditOutlinedIcon />}
                onClick={() => setEditing(true)}
              >
                Edit
              </Button>
            </>
          ) : (
            <>
              <Button onClick={() => setEditing(false)}>Cancel</Button>
              <Button variant="contained" startIcon={<SaveIcon />} onClick={() => void handleSave()}>
                Save
              </Button>
            </>
          )}
        </Stack>
      </Stack>

      {item.syncState === 'conflict' ? (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" size="small" onClick={() => setConflictDialogOpen(true)}>
              Resolve
            </Button>
          }
        >
          This note has a sync conflict with the server.
        </Alert>
      ) : null}

      <Grid container spacing={3} sx={{ alignItems: 'flex-start' }}>
        <Grid size={{ xs: 12, md: 8 }}>
          <Paper sx={{ p: { xs: 2.5, sm: 4 } }}>
            {!editing ? (
              <Box sx={{ maxWidth: '68ch' }}>
                <Stack spacing={2.25}>
                  <NoteMetaBadges
                    item={item}
                    onSelectCollection={(col) =>
                      onNavigate(`/vault?collection=${encodeURIComponent(col)}`)
                    }
                  />

                  <Typography variant="h1">{item.title}</Typography>

                  {item.embeddingStatus === 'failed' && item.embeddingError ? (
                    <Alert severity="info" variant="outlined">
                      {item.embeddingError}
                    </Alert>
                  ) : null}

                  <Divider />

                  <MarkdownView
                    content={item.content}
                    onToggleTask={(taskIndex) => void toggleChecklistTask(item.id, taskIndex)}
                  />

                  {item.codeSnippet ? (
                    <CodeBlock code={item.codeSnippet} language={item.language} />
                  ) : null}

                  {item.tags.length > 0 ? (
                    <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
                      {item.tags.map((tag) => (
                        <Chip key={tag} size="small" label={`#${tag}`} />
                      ))}
                    </Stack>
                  ) : null}

                  <Divider />

                  <Stack
                    direction={{ xs: 'column', sm: 'row' }}
                    sx={{
                      justifyContent: 'space-between',
                      alignItems: { xs: 'flex-start', sm: 'center' },
                      gap: 1.5,
                    }}
                  >
                    <Typography variant="caption" color="text.secondary" className="tabular-nums">
                      Next review: {new Date(item.nextReviewAt).toLocaleDateString()} &middot; Interval:{' '}
                      {item.interval}d &middot; v{item.version}
                    </Typography>

                    <Button
                      size="small"
                      color="error"
                      startIcon={<DeleteOutlinedIcon />}
                      onClick={() => setConfirmDelete(true)}
                    >
                      Delete note
                    </Button>
                  </Stack>
                </Stack>
              </Box>
            ) : (
              <Stack spacing={2.25}>
                <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ gap: 1.5 }}>
                  <FormControl size="small" sx={{ minWidth: 165 }}>
                    <InputLabel id="edit-template-label">Template</InputLabel>
                    <Select
                      labelId="edit-template-label"
                      label="Template"
                      value={template}
                      onChange={(e) => setTemplate(e.target.value as ItemTemplate)}
                    >
                      {EDITOR_TEMPLATES.map((tpl) => (
                        <MenuItem key={tpl.id} value={tpl.id}>
                          {tpl.label}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>

                  <Autocomplete
                    freeSolo
                    size="small"
                    options={collectionOptions}
                    value={collection}
                    onInputChange={(_, val) => setCollection(val)}
                    onChange={(_, val) => setCollection(typeof val === 'string' ? val : '')}
                    sx={{ flexGrow: 1 }}
                    renderInput={(params) => (
                      <TextField {...params} label="Collection" placeholder="Reading, Kitchen, Work..." />
                    )}
                  />

                  <FormControl size="small" sx={{ minWidth: 150 }}>
                    <InputLabel id="edit-item-type-label">Card Role</InputLabel>
                    <Select
                      labelId="edit-item-type-label"
                      label="Card Role"
                      value={type}
                      onChange={(e) => setType(e.target.value as ItemType)}
                    >
                      <MenuItem value="note">Note</MenuItem>
                      <MenuItem value="hint">Study Card</MenuItem>
                    </Select>
                  </FormControl>
                </Stack>

                <TextField
                  label="Title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  fullWidth
                />

                <FormattingToolbar
                  value={content}
                  onChange={setContent}
                  inputRef={contentInputRef}
                />

                <TextField
                  inputRef={contentInputRef}
                  label="Content (Markdown & checklists)"
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  multiline
                  minRows={7}
                  fullWidth
                />

                {!showReferenceFields ? (
                  <Box>
                    <Button
                      size="small"
                      variant="text"
                      startIcon={<CodeIcon />}
                      onClick={() => setShowReferenceFields(true)}
                    >
                      Add formula or reference block
                    </Button>
                  </Box>
                ) : null}

                <Collapse in={showReferenceFields}>
                  <Stack spacing={1.5} sx={{ pt: 0.5 }}>
                    <TextField
                      label="Reference / Formula / Code Block (optional)"
                      value={codeSnippet}
                      onChange={(e) => setCodeSnippet(e.target.value)}
                      multiline
                      minRows={3}
                      fullWidth
                      className="code-reference"
                    />
                    <TextField
                      label="Label or Language (optional)"
                      placeholder="formula, sql, bash, quote..."
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      size="small"
                      sx={{ maxWidth: 240 }}
                    />
                  </Stack>
                </Collapse>

                <TextField
                  label="Tags (space or comma separated)"
                  placeholder="#reading #planning"
                  value={tagsRaw}
                  onChange={(e) => setTagsRaw(e.target.value)}
                  size="small"
                  fullWidth
                />

                <Stack direction="row" sx={{ gap: 2, flexWrap: 'wrap' }}>
                  <FormControlLabel
                    control={
                      <Switch checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
                    }
                    label="Pin to top of Library & Today"
                  />
                  <FormControlLabel
                    control={
                      <Switch checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} />
                    }
                    label="Private item (exclude from AI indexing)"
                  />
                </Stack>
              </Stack>
            )}
          </Paper>
        </Grid>

        <Grid size={{ xs: 12, md: 4 }}>
          <RelatedSidebar item={item} onSelect={(id) => onNavigate(`/item/${id}`)} />
        </Grid>
      </Grid>

      <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Delete Note?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            This permanently removes &ldquo;{item.title}&rdquo; across all synced devices.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmDelete(false)}>Cancel</Button>
          <Button color="error" variant="contained" onClick={() => void handleDelete()}>
            Delete Permanently
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
