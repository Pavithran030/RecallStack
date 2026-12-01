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
import DownloadIcon from '@mui/icons-material/Download';
import RefreshIcon from '@mui/icons-material/Refresh';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import type { LocalConflictRecord } from '@recallstack/shared';
import type { ConflictResolutionChoice } from '../data/sync/engine.js';
import type { PlatformCapabilities } from '../platform/types.js';

export function UpgradeRequiredScreen({
  platform,
  minProtocol,
  onExportRescue,
}: {
  platform: PlatformCapabilities;
  minProtocol: number;
  onExportRescue: () => Promise<void>;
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
            The RecallStack server requires Sync Protocol v{minProtocol} (this app runs v{platform.syncProtocol}). Your local vault data remains safe on this device.
          </Typography>
          <Stack direction="row" spacing={1.5} sx={{ flexWrap: 'wrap' }}>
            {platform.isNative ? (
              <Button
                variant="contained"
                href="https://github.com/Pavithran030/RecallStack/releases/latest"
                target="_blank"
                rel="noopener noreferrer"
              >
                Download Latest APK
              </Button>
            ) : (
              <Button
                variant="contained"
                startIcon={<RefreshIcon />}
                onClick={() => window.location.reload()}
              >
                Refresh App
              </Button>
            )}
            <Button variant="outlined" startIcon={<DownloadIcon />} onClick={() => void onExportRescue()}>
              Export Local Backup
            </Button>
          </Stack>
        </Stack>
      </Paper>
    </Container>
  );
}

export function LocalRecoveryScreen({
  message,
  onExportRescue,
  onResetCache,
}: {
  message: string;
  onExportRescue?: () => Promise<void>;
  onResetCache: () => Promise<void>;
}) {
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <Container maxWidth="sm" sx={{ py: 8 }}>
      <Paper sx={{ p: 4 }}>
        <Stack spacing={2.5}>
          <Typography variant="h1">Local Vault Needs Attention</Typography>
          <Alert severity="warning">{message}</Alert>
          <Stack direction="row" spacing={1.5} sx={{ flexWrap: 'wrap' }}>
            <Button variant="contained" startIcon={<RefreshIcon />} onClick={() => window.location.reload()}>
              Reload Page
            </Button>
            {onExportRescue ? (
              <Button variant="outlined" startIcon={<DownloadIcon />} onClick={() => void onExportRescue()}>
                Download JSON Backup
              </Button>
            ) : null}
            {!confirmReset ? (
              <Button color="error" variant="text" onClick={() => setConfirmReset(true)}>
                Reset Local Cache
              </Button>
            ) : (
              <Button color="error" variant="contained" onClick={() => void onResetCache()}>
                Confirm Wipe Local Cache
              </Button>
            )}
          </Stack>
        </Stack>
      </Paper>
    </Container>
  );
}

export function ConfirmPendingSignOutDialog({
  open,
  pendingCount,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  pendingCount: number;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}) {
  return (
    <Dialog open={open} onClose={onCancel} maxWidth="xs" fullWidth>
      <DialogTitle>Unsynced Changes Remaining</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary">
          You have {pendingCount} offline change{pendingCount === 1 ? '' : 's'} not yet uploaded to the cloud. Signing out now will erase local data on this device.
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel}>Keep Working</Button>
        <Button color="error" variant="contained" onClick={() => void onConfirm()}>
          Sign Out &amp; Discard
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function ConflictResolverDialog({
  open,
  conflicts,
  onClose,
  onResolve,
}: {
  open: boolean;
  conflicts: readonly LocalConflictRecord[];
  onClose: () => void;
  onResolve: (itemId: string, choice: ConflictResolutionChoice) => Promise<void>;
}) {
  const active = conflicts[0];
  const [customTitle, setCustomTitle] = useState('');
  const [customContent, setCustomContent] = useState('');
  const [editingCustom, setEditingCustom] = useState(false);

  if (!active) {
    return null;
  }

  const mineTitle = String(active.mine.title ?? active.server.title);
  const mineContent = String(active.mine.content ?? active.server.content);

  const startCustomEdit = () => {
    setCustomTitle(mineTitle);
    setCustomContent(mineContent);
    setEditingCustom(true);
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>Resolve Sync Conflict ({conflicts.length} remaining)</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2.5}>
          {active.serverDeleted ? (
            <Alert severity="warning">
              This item was deleted on another device while you edited it offline.
            </Alert>
          ) : (
            <Typography variant="body2" color="text.secondary">
              Both this device and the cloud updated the same fields while offline. Choose which version to keep or merge manually.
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
                <Chip label="This Device (Mine)" color="primary" size="small" sx={{ alignSelf: 'flex-start' }} />
                <Typography variant="h3">{mineTitle || '(Deleted on this device)'}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'pre-wrap' }}>
                  {mineContent}
                </Typography>
              </Stack>
            </Paper>

            <Paper sx={{ p: 2 }}>
              <Stack spacing={1}>
                <Chip label={`Cloud (v${active.server.version})`} size="small" sx={{ alignSelf: 'flex-start' }} />
                <Typography variant="h3">
                  {active.serverDeleted ? '(Deleted in Cloud)' : active.server.title}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'pre-wrap' }}>
                  {active.serverDeleted ? 'Item has a server deletion tombstone.' : active.server.content}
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
        <Button onClick={onClose}>Decide Later</Button>
        {!editingCustom ? (
          <Button onClick={startCustomEdit}>Merge Manually</Button>
        ) : (
          <Button
            variant="contained"
            onClick={async () => {
              await onResolve(active.itemId, {
                action: 'merge',
                patch: { title: customTitle, content: customContent },
              });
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
            await onResolve(active.itemId, { action: 'keep_server' });
          }}
        >
          Keep Cloud
        </Button>
        <Button
          variant="contained"
          onClick={async () => {
            setEditingCustom(false);
            await onResolve(active.itemId, { action: 'keep_mine' });
          }}
        >
          {active.serverDeleted ? 'Restore My Edit' : 'Keep Mine'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
