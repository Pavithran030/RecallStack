import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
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
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import SaveIcon from '@mui/icons-material/Save';
import type { ItemType } from '@recallstack/shared';
import { useRecall } from '../../app/RecallProvider.js';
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
  const { items, updateItem, deleteItem, setConflictDialogOpen, showToast } = useRecall();
  const item = items.find((i) => i.id === itemId && !i.deletedAt) ?? null;

  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [type, setType] = useState<ItemType>('hint');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [codeSnippet, setCodeSnippet] = useState('');
  const [language, setLanguage] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);

  useEffect(() => {
    setEditing(false);
    setConfirmDelete(false);
    if (item) {
      setType(item.type);
      setTitle(item.title);
      setContent(item.content);
      setCodeSnippet(item.codeSnippet ?? '');
      setLanguage(item.language ?? '');
      setTagsRaw(item.tags.map((t) => `#${t}`).join(' '));
      setIsPrivate(item.private);
    }
  }, [item?.id, item?.version]);

  if (!item) {
    return (
      <Paper sx={{ p: 4 }}>
        <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
          <Typography variant="h2">Item Not Found</Typography>
          <Typography color="text.secondary">
            This item may have been deleted or not yet synced to this device.
          </Typography>
          <Button startIcon={<ArrowBackIcon />} variant="outlined" onClick={() => onNavigate('/vault')}>
            Back to Vault
          </Button>
        </Stack>
      </Paper>
    );
  }

  const handleSave = async () => {
    if (!title.trim() || !content.trim()) {
      showToast({ message: 'Title and content are required.', severity: 'warning' });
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
      title: title.trim(),
      content: content.trim(),
      codeSnippet: codeSnippet.trim() ? codeSnippet : null,
      language: language.trim() ? language.trim().toLowerCase() : null,
      tags,
      private: isPrivate,
    });
    setEditing(false);
    showToast({ message: 'Item updated.', severity: 'success' });
  };

  const handleDelete = async () => {
    await deleteItem(item.id);
    setConfirmDelete(false);
    showToast({ message: 'Item moved to deleted tombstones.', severity: 'info' });
    onNavigate('/vault');
  };

  return (
    <Stack spacing={2.5}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
        <Button startIcon={<ArrowBackIcon />} onClick={() => onNavigate('/vault')}>
          Vault
        </Button>

        <Stack direction="row" spacing={1}>
          {!editing ? (
            <>
              <Button
                variant="outlined"
                startIcon={<PlayArrowIcon />}
                onClick={() => onNavigate('/review')}
              >
                Review
              </Button>
              <Button
                variant="outlined"
                startIcon={<EditOutlinedIcon />}
                onClick={() => setEditing(true)}
              >
                Edit
              </Button>
              <Button
                color="error"
                variant="outlined"
                startIcon={<DeleteOutlinedIcon />}
                onClick={() => setConfirmDelete(true)}
              >
                Delete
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
          This item has a sync conflict with the server.
        </Alert>
      ) : null}

      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: 8 }}>
          <Paper sx={{ p: { xs: 2.5, sm: 3 } }}>
            {!editing ? (
              <Stack spacing={2}>
                <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
                  <Chip
                    size="small"
                    color="primary"
                    variant="outlined"
                    label={item.type === 'hint' ? 'Hint' : 'Note'}
                  />
                  <Chip size="small" label={item.masteryLevel} />
                  {item.private ? (
                    <Chip size="small" icon={<LockOutlinedIcon />} label="Private (local-only AI)" />
                  ) : null}
                  {item.syncState === 'pending' ? (
                    <Chip size="small" color="warning" variant="outlined" label="Pending sync" />
                  ) : null}
                </Stack>

                <Typography variant="h1">{item.title}</Typography>

                {item.embeddingStatus === 'failed' && item.embeddingError ? (
                  <Alert severity="info" variant="outlined">
                    {item.embeddingError}
                  </Alert>
                ) : null}

                <Divider />

                <MarkdownView content={item.content} />

                {item.codeSnippet ? (
                  <CodeBlock code={item.codeSnippet} language={item.language} />
                ) : null}

                {item.tags.length > 0 ? (
                  <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap' }}>
                    {item.tags.map((tag) => (
                      <Chip key={tag} size="small" label={`#${tag}`} />
                    ))}
                  </Stack>
                ) : null}

                <Divider />

                <Typography variant="caption" color="text.secondary">
                  Next review: {new Date(item.nextReviewAt).toLocaleDateString()} &middot; Interval:{' '}
                  {item.interval}d &middot; Version {item.version}
                </Typography>
              </Stack>
            ) : (
              <Stack spacing={2}>
                <FormControl size="small" sx={{ maxWidth: 200 }}>
                  <InputLabel id="edit-item-type-label">Type</InputLabel>
                  <Select
                    labelId="edit-item-type-label"
                    label="Type"
                    value={type}
                    onChange={(e) => setType(e.target.value as ItemType)}
                  >
                    <MenuItem value="hint">Hint</MenuItem>
                    <MenuItem value="note">Note</MenuItem>
                  </Select>
                </FormControl>

                <TextField
                  label="Title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  fullWidth
                />

                <TextField
                  label="Content (Markdown)"
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  multiline
                  minRows={5}
                  fullWidth
                />

                <TextField
                  label="Code Snippet (optional)"
                  value={codeSnippet}
                  onChange={(e) => setCodeSnippet(e.target.value)}
                  multiline
                  minRows={3}
                  fullWidth
                  slotProps={{ htmlInput: { className: 'font-mono' } }}
                />

                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                  <TextField
                    label="Language"
                    placeholder="bash, sql, ts..."
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    size="small"
                    sx={{ minWidth: 160 }}
                  />
                  <TextField
                    label="Tags (space or comma separated)"
                    placeholder="#git #postgres"
                    value={tagsRaw}
                    onChange={(e) => setTagsRaw(e.target.value)}
                    size="small"
                    fullWidth
                  />
                </Stack>

                <FormControlLabel
                  control={
                    <Switch checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} />
                  }
                  label="Private item (exclude from Gemini embeddings)"
                />
              </Stack>
            )}
          </Paper>
        </Grid>

        <Grid size={{ xs: 12, md: 4 }}>
          <RelatedSidebar item={item} onSelect={(id) => onNavigate(`/item/${id}`)} />
        </Grid>
      </Grid>

      <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Delete Item?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            This permanently deletes &ldquo;{item.title}&rdquo; across all synced devices.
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
