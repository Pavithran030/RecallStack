import { useEffect, useRef, useState } from 'react';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import CloseIcon from '@mui/icons-material/Close';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined';
import {
  countChecklistProgress,
  normalizeCollection,
  parseQuickCapture,
  type ItemTemplate,
  type ItemType,
} from '@recallstack/shared';
import { useRecall } from '../../app/RecallProvider.js';
import { FormattingToolbar } from '../editor/FormattingToolbar.js';
import {
  EDITOR_COLLECTION_OPTIONS,
  EDITOR_TEMPLATES,
  resolveTemplateComposerSwitch,
} from '../editor/templates-ui.js';

export function QuickCaptureDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { collections, createItem, showToast } = useRecall();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const [template, setTemplate] = useState<ItemTemplate>('blank');
  const [itemType, setItemType] = useState<ItemType | undefined>(undefined);
  const [collection, setCollection] = useState<string>('');
  const [rawInput, setRawInput] = useState('');
  const [debouncedInput, setDebouncedInput] = useState('');
  const [pinned, setPinned] = useState(false);
  const [isPrivate, setIsPrivate] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) {
      setTemplate('blank');
      setItemType(undefined);
      setCollection('');
      setRawInput('');
      setDebouncedInput('');
      setPinned(false);
      setIsPrivate(false);
      return;
    }
  }, [open]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedInput(rawInput);
    }, 80);
    return () => window.clearTimeout(timer);
  }, [rawInput]);

  const preview = debouncedInput.trim() ? parseQuickCapture(debouncedInput) : null;
  const checklist = countChecklistProgress(debouncedInput);
  const collectionSuggestions = Array.from(
    new Set([...collections.map((c) => c.name), ...EDITOR_COLLECTION_OPTIONS]),
  );

  const handleSelectTemplate = (nextId: ItemTemplate) => {
    const res = resolveTemplateComposerSwitch(nextId, rawInput, template);
    setTemplate(res.template);
    setItemType(res.template === 'blank' ? undefined : res.type);
    setRawInput(res.nextText);
    if (!collection.trim() && res.suggestedCollection) {
      setCollection(res.suggestedCollection);
    }
  };

  const handleSave = async () => {
    const trimmed = rawInput.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      await createItem(trimmed, {
        ...(itemType ? { type: itemType } : {}),
        pinned,
        collection: normalizeCollection(collection),
        template,
        private: isPrivate,
      });
      showToast({ message: 'Saved to your library.', severity: 'success' });
      onClose();
    } catch (err) {
      showToast({
        message: err instanceof Error ? err.message : 'Could not save note.',
        severity: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullScreen={fullScreen}
      maxWidth="sm"
      fullWidth
      aria-labelledby="quick-capture-title"
    >
      <DialogTitle
        id="quick-capture-title"
        sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
      >
        <Typography variant="h2" component="span">
          New Note
        </Typography>
        <IconButton aria-label="Close new note dialog" onClick={onClose} edge="end">
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers>
        <Stack spacing={2}>
          <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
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
            autoFocus
            inputRef={inputRef}
            multiline
            minRows={5}
            maxRows={11}
            fullWidth
            label="Note content"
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

          <FormattingToolbar value={rawInput} onChange={setRawInput} inputRef={inputRef} compact />

          {preview ? (
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, alignItems: 'center' }}>
              <Chip
                size="small"
                color="primary"
                variant="outlined"
                label={(itemType ?? preview.type) === 'hint' ? 'Study Card' : 'Note'}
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
            </Box>
          ) : null}

          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            sx={{ gap: 1.5, alignItems: { xs: 'stretch', sm: 'center' }, justifyContent: 'space-between' }}
          >
            <Autocomplete
              freeSolo
              size="small"
              options={collectionSuggestions}
              value={collection}
              onInputChange={(_, val) => setCollection(val)}
              onChange={(_, val) => setCollection(typeof val === 'string' ? val : '')}
              sx={{ minWidth: { sm: 210 } }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Collection"
                  placeholder="Reading, Kitchen, Work..."
                  slotProps={{
                    ...params.slotProps,
                    inputLabel: { ...params.slotProps?.inputLabel, shrink: true },
                  }}
                />
              )}
            />

            <Stack direction="row" sx={{ gap: 1.5, alignItems: 'center', flexWrap: 'wrap' }}>
              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={pinned}
                    onChange={(e) => setPinned(e.target.checked)}
                    slotProps={{ input: { 'aria-label': 'Pin note to top' } }}
                  />
                }
                label={
                  <Stack direction="row" sx={{ alignItems: 'center', gap: 0.4 }}>
                    <PushPinOutlinedIcon fontSize="inherit" color="action" />
                    <Typography variant="body2">Pin</Typography>
                  </Stack>
                }
              />

              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={isPrivate}
                    onChange={(e) => setIsPrivate(e.target.checked)}
                    slotProps={{ input: { 'aria-label': 'Private note (exclude from AI indexing)' } }}
                  />
                }
                label={
                  <Stack direction="row" sx={{ alignItems: 'center', gap: 0.4 }}>
                    <LockOutlinedIcon fontSize="inherit" color="action" />
                    <Typography variant="body2">Private</Typography>
                  </Stack>
                }
              />
            </Stack>
          </Stack>
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={!rawInput.trim() || saving}
          onClick={() => void handleSave()}
        >
          {saving ? 'Saving...' : 'Save Note'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
