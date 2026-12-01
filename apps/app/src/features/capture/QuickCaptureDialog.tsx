import { useEffect, useState } from 'react';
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
import { parseQuickCapture } from '@recallstack/shared';
import { useRecall } from '../../app/RecallProvider.js';

export function QuickCaptureDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { createItem, showToast } = useRecall();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));

  const [rawInput, setRawInput] = useState('');
  const [debouncedInput, setDebouncedInput] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) {
      setRawInput('');
      setDebouncedInput('');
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

  const handleSave = async () => {
    const trimmed = rawInput.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      await createItem(trimmed, { private: isPrivate });
      showToast({ message: 'Saved to vault.', severity: 'success' });
      onClose();
    } catch (err) {
      showToast({
        message: err instanceof Error ? err.message : 'Could not save capture.',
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
      <DialogTitle id="quick-capture-title" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Typography variant="h3" component="span">
          Quick Capture
        </Typography>
        <IconButton aria-label="Close capture dialog" onClick={onClose} edge="end">
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <TextField
            autoFocus
            multiline
            minRows={4}
            maxRows={10}
            fullWidth
            label="Command, hint, or markdown note"
            placeholder="e.g. git: Undo last commit -> git reset --soft HEAD~1 #git #cli"
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                void handleSave();
              }
            }}
          />

          {preview ? (
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, alignItems: 'center' }}>
              <Chip
                size="small"
                color="primary"
                variant="outlined"
                label={preview.type === 'hint' ? 'Hint' : 'Note'}
              />
              {preview.language ? (
                <Chip size="small" variant="outlined" label={preview.language} />
              ) : null}
              {preview.tags.map((tag) => (
                <Chip key={tag} size="small" label={`#${tag}`} />
              ))}
            </Box>
          ) : (
            <Typography variant="caption" color="text.secondary">
              Tip: Prefix with `topic:`, separate code with `-&gt;`, end with `#tags`, or Ctrl+Enter to save.
            </Typography>
          )}

          <FormControlLabel
            control={
              <Switch
                checked={isPrivate}
                onChange={(e) => setIsPrivate(e.target.checked)}
                slotProps={{ input: { 'aria-label': 'Private item (exclude from AI indexing)' } }}
              />
            }
            label={
              <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
                <LockOutlinedIcon fontSize="small" color="action" />
                <Typography variant="body2">Private item (skip AI embeddings)</Typography>
              </Stack>
            }
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={!rawInput.trim() || saving}
          onClick={() => void handleSave()}
        >
          {saving ? 'Saving...' : 'Save Capture'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
