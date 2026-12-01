import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import LocalFireDepartmentIcon from '@mui/icons-material/LocalFireDepartment';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import SaveIcon from '@mui/icons-material/Save';
import { isItemOverdue, parseQuickCapture } from '@recallstack/shared';
import { useRecall } from '../../app/RecallProvider.js';

export function TodayPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { items, dueItems, trackerStats, createItem, showToast } = useRecall();
  const [rawInput, setRawInput] = useState('');
  const [debouncedInput, setDebouncedInput] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedInput(rawInput);
    }, 80);
    return () => window.clearTimeout(timer);
  }, [rawInput]);

  const preview = debouncedInput.trim() ? parseQuickCapture(debouncedInput) : null;
  const overdueCount = items.filter((i) => !i.deletedAt && isItemOverdue(i)).length;
  const recentItems = items.filter((i) => !i.deletedAt).slice(0, 6);

  const handleSave = async () => {
    if (!rawInput.trim() || saving) return;
    setSaving(true);
    try {
      await createItem(rawInput, { private: isPrivate });
      setRawInput('');
      setDebouncedInput('');
      setIsPrivate(false);
      showToast({ message: 'Saved to your vault.', severity: 'success' });
    } catch (err) {
      showToast({
        message: err instanceof Error ? err.message : 'Failed to save item.',
        severity: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h1">Today</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Capture a command or note in seconds, then clear today&apos;s recall queue.
        </Typography>
      </Box>

      {/* Single calm Quick Capture surface */}
      <Paper sx={{ p: { xs: 2, sm: 2.5 } }}>
        <Stack spacing={1.5}>
          <TextField
            multiline
            minRows={3}
            maxRows={6}
            fullWidth
            label="Quick capture"
            placeholder="e.g. git: Reset soft -> git reset --soft HEAD~1 #git (or Markdown + ```lang fences)"
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                void handleSave();
              }
            }}
          />

          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            sx={{
              justifyContent: 'space-between',
              alignItems: { xs: 'stretch', sm: 'center' },
              gap: 1.5,
            }}
          >
            <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
              {preview ? (
                <>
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
                </>
              ) : (
                <FormControlLabel
                  control={
                    <Switch
                      size="small"
                      checked={isPrivate}
                      onChange={(e) => setIsPrivate(e.target.checked)}
                    />
                  }
                  label={
                    <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
                      <LockOutlinedIcon fontSize="inherit" color="action" />
                      <Typography variant="caption" color="text.secondary">
                        Private
                      </Typography>
                    </Stack>
                  }
                />
              )}
            </Stack>

            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'flex-end' }}>
              {preview ? (
                <FormControlLabel
                  control={
                    <Switch
                      size="small"
                      checked={isPrivate}
                      onChange={(e) => setIsPrivate(e.target.checked)}
                    />
                  }
                  label={<Typography variant="caption">Private</Typography>}
                />
              ) : null}
              <Button
                variant="contained"
                startIcon={<SaveIcon />}
                disabled={!rawInput.trim() || saving}
                onClick={() => void handleSave()}
              >
                {saving ? 'Saving...' : 'Save'}
              </Button>
            </Stack>
          </Stack>
        </Stack>
      </Paper>

      {/* Prominent Due for Review card */}
      <Paper sx={{ p: { xs: 2.5, sm: 3 } }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          sx={{
            justifyContent: 'space-between',
            alignItems: { xs: 'flex-start', sm: 'center' },
            gap: 2,
          }}
        >
          <Stack spacing={0.75}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Typography variant="h2">Due for Review</Typography>
              <Chip
                size="small"
                icon={<LocalFireDepartmentIcon />}
                label={`${trackerStats.currentStreak}d streak`}
                variant="outlined"
              />
            </Stack>
            <Typography variant="body2" color="text.secondary">
              {dueItems.length > 0
                ? `${dueItems.length} item${dueItems.length === 1 ? '' : 's'} ready for active recall.`
                : 'All caught up for today. Capture more or practice recent notes anytime.'}
            </Typography>
          </Stack>

          <Button
            variant="contained"
            size="large"
            startIcon={<PlayArrowIcon />}
            onClick={() => onNavigate('/review')}
          >
            {dueItems.length > 0 ? `Start Review (${dueItems.length})` : 'Open Review'}
          </Button>
        </Stack>
      </Paper>

      {overdueCount > 0 ? (
        <Alert
          severity="info"
          action={
            <Button color="inherit" size="small" onClick={() => onNavigate('/vault?filter=overdue')}>
              Inspect
            </Button>
          }
        >
          {overdueCount} item{overdueCount === 1 ? ' is' : 's are'} overdue by more than 14 days.
        </Alert>
      ) : null}

      {/* Recent captures */}
      <Paper sx={{ overflow: 'hidden' }}>
        <Stack
          direction="row"
          sx={{
            justifyContent: 'space-between',
            alignItems: 'center',
            px: 2.5,
            py: 1.75,
            borderBottom: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Typography variant="h3">Recent Captures</Typography>
          <Button size="small" onClick={() => onNavigate('/vault')}>
            View all ({items.length})
          </Button>
        </Stack>

        {recentItems.length === 0 ? (
          <Box sx={{ p: 3 }}>
            <Typography variant="body2" color="text.secondary">
              Your vault is empty. Save your first technical hint or command above.
            </Typography>
          </Box>
        ) : (
          <List disablePadding>
            {recentItems.map((item, idx) => (
              <ListItem key={item.id} disablePadding divider={idx < recentItems.length - 1}>
                <ListItemButton
                  onClick={() => onNavigate(`/item/${item.id}`)}
                  sx={{ px: 2.5, py: 1.5 }}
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
                        {item.private ? <LockOutlinedIcon fontSize="small" color="action" /> : null}
                        {item.syncState === 'pending' ? (
                          <Chip size="small" color="warning" variant="outlined" label="Pending" />
                        ) : null}
                      </Stack>
                    }
                    secondary={
                      <Typography
                        variant="body2"
                        color="text.secondary"
                        noWrap
                        sx={{ mt: 0.5 }}
                      >
                        {item.codeSnippet ? `${item.codeSnippet} — ${item.content}` : item.content}
                      </Typography>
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
