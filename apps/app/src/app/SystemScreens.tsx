import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Container from '@mui/material/Container';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import RefreshIcon from '@mui/icons-material/Refresh';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import type { UpdateItemInput } from '@recallstack/shared';
import type { PlatformCapabilities } from '../platform/types.js';
import type { OnlineConflictChoice, OnlineConflictState } from './RecallProvider.js';

export function UpgradeRequiredScreen({
  platform,
  minProtocol,
}: {
  platform: PlatformCapabilities;
  minProtocol: number;
}) {
  return (
    <Container maxWidth="sm" sx={{ py: 8 }}>
      <Paper sx={{ p: 4 }}>
        <Stack spacing={2.5}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
            <WarningAmberIcon color="warning" />
            <Typography variant="h1">App Update Required</Typography>
          </Stack>
          <Typography color="text.secondary">
            The RecallStack backend requires API Protocol v{minProtocol} (this app runs v{platform.syncProtocol}). Your cloud notes remain safely stored in your online account.
          </Typography>
          <Stack direction="row" spacing={1.5} sx={{ flexWrap: 'wrap' }}>
            {platform.isNative ? (
              <Button
                variant="contained"
                href="https://github.com/Pavithran030/RecallStack/releases/latest"
                target="_blank"
                rel="noopener noreferrer"
              >
                Download Latest Verified APK
              </Button>
            ) : (
              <Button
                variant="contained"
                startIcon={<RefreshIcon />}
                onClick={() => window.location.reload()}
              >
                Refresh Web App
              </Button>
            )}
          </Stack>
        </Stack>
      </Paper>
    </Container>
  );
}

export function ConflictResolverDialog({
  open,
  conflict,
  onClose,
  onResolve,
}: {
  open: boolean;
  conflict: OnlineConflictState | null;
  onClose: () => void;
  onResolve: (choice: OnlineConflictChoice) => Promise<void>;
}) {
  const [customTitle, setCustomTitle] = useState('');
  const [customContent, setCustomContent] = useState('');
  const [editingCustom, setEditingCustom] = useState(false);

  if (!conflict) {
    return null;
  }

  const mineTitle = String(conflict.minePatch.title ?? conflict.server.title);
  const mineContent = String(conflict.minePatch.content ?? conflict.server.content);

  const startCustomEdit = () => {
    setCustomTitle(mineTitle);
    setCustomContent(mineContent);
    setEditingCustom(true);
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>Resolve Concurrent Edit Conflict</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2.5}>
          {conflict.server.deletedAt ? (
            <Alert severity="warning">
              This note was deleted on another active session while you were editing it.
            </Alert>
          ) : (
            <Typography variant="body2" color="text.secondary">
              Another browser or Android session saved a newer revision (v{conflict.server.version}) while you edited this note. Choose which version to keep in the live database.
            </Typography>
          )}

          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
              gap: 2,
            }}
          >
            <Paper sx={{ p: 2 }}>
              <Stack spacing={1}>
                <Chip label="Your Current Edit" color="primary" size="small" sx={{ alignSelf: 'flex-start' }} />
                <Typography variant="h3">{mineTitle}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'pre-wrap' }}>
                  {mineContent}
                </Typography>
              </Stack>
            </Paper>

            <Paper sx={{ p: 2 }}>
              <Stack spacing={1}>
                <Chip label={`Latest Server (v${conflict.server.version})`} size="small" sx={{ alignSelf: 'flex-start' }} />
                <Typography variant="h3">
                  {conflict.server.deletedAt ? '(Deleted on Server)' : conflict.server.title}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'pre-wrap' }}>
                  {conflict.server.deletedAt ? 'This note was removed in another session.' : conflict.server.content}
                </Typography>
              </Stack>
            </Paper>
          </Box>

          {editingCustom ? (
            <>
              <Divider />
              <Stack spacing={1.5}>
                <Typography variant="h3">Manual Merge</Typography>
                <TextField
                  label="Merged Title"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  fullWidth
                  size="small"
                />
                <TextField
                  label="Merged Content"
                  value={customContent}
                  onChange={(e) => setCustomContent(e.target.value)}
                  multiline
                  minRows={3}
                  fullWidth
                />
              </Stack>
            </>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', gap: 1, p: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        {!editingCustom ? (
          <Button onClick={startCustomEdit}>Merge Manually</Button>
        ) : (
          <Button
            variant="contained"
            onClick={async () => {
              const patch: Partial<Omit<UpdateItemInput, 'expectedVersion'>> = {
                ...conflict.minePatch,
                title: customTitle,
                content: customContent,
              };
              await onResolve({ action: 'merge', patch });
              setEditingCustom(false);
            }}
          >
            Save Manual Merge
          </Button>
        )}
        <Button
          variant="outlined"
          onClick={async () => {
            setEditingCustom(false);
            await onResolve({ action: 'keep_server' });
          }}
        >
          Use Latest Cloud Version
        </Button>
        {!conflict.server.deletedAt ? (
          <Button
            variant="contained"
            onClick={async () => {
              setEditingCustom(false);
              await onResolve({ action: 'keep_mine' });
            }}
          >
            Overwrite with My Edit
          </Button>
        ) : null}
      </DialogActions>
    </Dialog>
  );
}
