import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useColorScheme } from '@mui/material/styles';
import DownloadIcon from '@mui/icons-material/Download';
import GavelOutlinedIcon from '@mui/icons-material/GavelOutlined';
import RefreshIcon from '@mui/icons-material/Refresh';
import SyncIcon from '@mui/icons-material/Sync';
import type { SchedulerKind } from '@recallstack/shared';
import { useRecall } from '../../app/RecallProvider.js';
import { checkLatestGithubRelease } from '../../data/api-client.js';
import { usePlatform } from '../../platform/index.js';

export function SettingsPage() {
  const {
    user,
    onlineStatus,
    onlineConflict,
    schedulerKind,
    lastBackupAt,
    setSchedulerKind,
    requestSignOut,
    syncNow,
    testConnection,
    configureServerUrl,
    setConflictDialogOpen,
    openLegalDocs,
    exportVault,
    deleteAccount,
    showToast,
  } = useRecall();

  const platform = usePlatform();
  const { mode, setMode } = useColorScheme();

  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioEnabled, setBioEnabled] = useState(false);
  const [privacyEnabled, setPrivacyEnabled] = useState(true);
  const [releaseInfo, setReleaseInfo] = useState<{ tagName: string; htmlUrl: string } | null>(null);
  const [serverUrlDraft, setServerUrlDraft] = useState(onlineStatus.serverUrl);
  const [serverBusy, setServerBusy] = useState(false);

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deletePhrase, setDeletePhrase] = useState('');

  useEffect(() => {
    setServerUrlDraft(onlineStatus.serverUrl);
  }, [onlineStatus.serverUrl]);

  useEffect(() => {
    let active = true;
    if (platform.biometrics) {
      void Promise.all([
        platform.biometrics.isAvailable(),
        platform.biometrics.isEnabled(),
      ]).then(([avail, enabled]) => {
        if (active) {
          setBioAvailable(avail);
          setBioEnabled(enabled);
        }
      });
    }
    if (platform.privacyScreen) {
      void platform.privacyScreen.isEnabled().then((enabled) => {
        if (active) setPrivacyEnabled(enabled);
      });
    }
    return () => {
      active = false;
    };
  }, [platform]);

  const backupStale =
    !lastBackupAt || Date.now() - Date.parse(lastBackupAt) > 30 * 86_400_000;

  return (
    <Stack spacing={3}>
      <Box sx={{ pb: 1.25, borderBottom: '1px solid', borderColor: 'divider' }}>
        <Typography variant="h1">Settings</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Email account, live online Postgres database connection, legal rights, and exports.
        </Typography>
      </Box>

      {/* Account & Live Online Database */}
      <Paper sx={{ p: { xs: 2.5, sm: 3 } }}>
        <Stack spacing={2}>
          <Typography variant="h2">Email Account &amp; Live Database</Typography>

          {user ? (
            <Stack spacing={2}>
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
                <Chip color="primary" label={user.email} />
                <Chip
                  size="small"
                  color={onlineStatus.state === 'error' ? 'warning' : 'success'}
                  variant="outlined"
                  label={
                    onlineStatus.state === 'error'
                      ? 'Connection attention needed'
                      : `Live Online DB${onlineStatus.dbLatencyMs !== null ? ` (${onlineStatus.dbLatencyMs} ms)` : ''}`
                  }
                />
                {user.emailVerified ? (
                  <Chip size="small" color="success" variant="outlined" label="Verified email" />
                ) : null}
                {onlineStatus.lastSyncedAt ? (
                  <Typography variant="caption" color="text.secondary">
                    Refreshed {new Date(onlineStatus.lastSyncedAt).toLocaleString()}
                  </Typography>
                ) : null}
              </Stack>

              <Typography variant="body2" color="text.secondary">
                All notes stay strictly on the live cloud Postgres database (zero device-local database). Signing in with{' '}
                <strong>{user.email}</strong> on either Web or Android APK shares this exact library.
              </Typography>

              {onlineConflict ? (
                <Alert
                  severity="warning"
                  action={
                    <Button color="inherit" size="small" onClick={() => setConflictDialogOpen(true)}>
                      Resolve Conflict
                    </Button>
                  }
                >
                  Another session modified a note you edited. Review and save your choice.
                </Alert>
              ) : null}

              {onlineStatus.lastError ? (
                <Alert severity="error" variant="outlined">
                  {onlineStatus.lastError}
                </Alert>
              ) : null}

              <Stack direction="row" spacing={1.5} sx={{ flexWrap: 'wrap' }}>
                <Button
                  variant="contained"
                  startIcon={<SyncIcon />}
                  disabled={onlineStatus.state === 'syncing'}
                  onClick={() => void syncNow(true)}
                >
                  {onlineStatus.state === 'syncing' ? 'Refreshing...' : 'Refresh Cloud Library'}
                </Button>
                <Button
                  variant="outlined"
                  startIcon={<RefreshIcon />}
                  onClick={() => void testConnection()}
                >
                  Verify DB Health
                </Button>
                <Button variant="outlined" onClick={() => void requestSignOut()}>
                  Sign Out
                </Button>
              </Stack>
            </Stack>
          ) : null}
        </Stack>
      </Paper>

      {/* Appearance */}
      <Paper sx={{ p: { xs: 2.5, sm: 3 } }}>
        <Stack spacing={1.5}>
          <Typography variant="h2">Appearance</Typography>
          <Typography variant="body2" color="text.secondary">
            Choose light, dark, or match your operating system automatically.
          </Typography>
          <ToggleButtonGroup
            exclusive
            value={mode ?? 'system'}
            onChange={(_, val: 'system' | 'light' | 'dark' | null) => {
              if (val) setMode(val);
            }}
            aria-label="Theme appearance"
            size="small"
          >
            <ToggleButton value="system">System</ToggleButton>
            <ToggleButton value="light">Light</ToggleButton>
            <ToggleButton value="dark">Dark</ToggleButton>
          </ToggleButtonGroup>
        </Stack>
      </Paper>

      {/* Spaced Repetition Scheduler */}
      <Paper sx={{ p: { xs: 2.5, sm: 3 } }}>
        <Stack spacing={1.5}>
          <Typography variant="h2">Spaced Repetition Engine</Typography>
          <Typography variant="body2" color="text.secondary">
            Pick between classic SM-2 intervals or adaptive FSRS-6 memory stability for cloud review scheduling.
          </Typography>
          <ToggleButtonGroup
            exclusive
            value={schedulerKind}
            onChange={(_, val: SchedulerKind | null) => {
              if (val) void setSchedulerKind(val);
            }}
            aria-label="Spaced repetition scheduler"
            size="small"
          >
            <ToggleButton value="sm2">SM-2 (Classic)</ToggleButton>
            <ToggleButton value="fsrs">FSRS-6 (Adaptive)</ToggleButton>
          </ToggleButtonGroup>
        </Stack>
      </Paper>

      {/* Legal Access & Data Rights */}
      <Paper sx={{ p: { xs: 2.5, sm: 3 } }}>
        <Stack spacing={2}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <GavelOutlinedIcon color="primary" />
            <Typography variant="h2">Legal Access &amp; Data Rights</Typography>
          </Stack>
          <Typography variant="body2" color="text.secondary">
            Review the binding Terms of Service, Privacy Policy (including Private note AI exclusion), and verified Android APK integrity disclosures, or export/erase your account data below.
          </Typography>
          <Stack direction="row" spacing={1.5} sx={{ flexWrap: 'wrap' }}>
            <Button variant="outlined" onClick={() => openLegalDocs('terms')}>
              Terms of Service
            </Button>
            <Button variant="outlined" onClick={() => openLegalDocs('privacy')}>
              Privacy Policy
            </Button>
            <Button variant="outlined" onClick={() => openLegalDocs('verification')}>
              APK Trust &amp; Verification
            </Button>
          </Stack>
        </Stack>
      </Paper>

      {/* Portable Exports */}
      <Paper sx={{ p: { xs: 2.5, sm: 3 } }}>
        <Stack spacing={2}>
          <Typography variant="h2">Data Portability &amp; Export</Typography>
          {backupStale ? (
            <Alert severity="info" variant="outlined">
              {lastBackupAt
                ? 'Download an updated portable copy of your cloud library anytime.'
                : 'Export a Markdown or JSON archive of your online account anytime.'}
            </Alert>
          ) : null}
          <Stack direction="row" spacing={1.5} sx={{ flexWrap: 'wrap' }}>
            <Button
              variant="outlined"
              startIcon={<DownloadIcon />}
              onClick={() => void exportVault('markdown')}
            >
              Export Markdown (.md)
            </Button>
            <Button
              variant="outlined"
              startIcon={<DownloadIcon />}
              onClick={() => void exportVault('json')}
            >
              Export JSON (.json)
            </Button>
          </Stack>
        </Stack>
      </Paper>

      {/* Native Android Security & App Updates */}
      {platform.biometrics || platform.privacyScreen || platform.isNative ? (
        <Paper sx={{ p: { xs: 2.5, sm: 3 } }}>
          <Stack spacing={1.5}>
            <Typography variant="h2">Verified Android Security &amp; Backend</Typography>

            {platform.biometrics ? (
              <FormControlLabel
                control={
                  <Switch
                    checked={bioEnabled}
                    disabled={!bioAvailable}
                    onChange={async (e) => {
                      const next = e.target.checked;
                      await platform.biometrics?.setEnabled(next);
                      setBioEnabled(next);
                      showToast({
                        message: next
                          ? 'Biometric lock enabled for next launch.'
                          : 'Biometric lock disabled.',
                        severity: 'info',
                      });
                    }}
                  />
                }
                label={
                  bioAvailable
                    ? 'Require biometric unlock on app start'
                    : 'Biometric hardware not enrolled on this device'
                }
              />
            ) : null}

            {platform.privacyScreen ? (
              <FormControlLabel
                control={
                  <Switch
                    checked={privacyEnabled}
                    onChange={async (e) => {
                      const next = e.target.checked;
                      const ok = await platform.privacyScreen?.setEnabled(next);
                      setPrivacyEnabled(next);
                      if (ok) {
                        showToast({
                          message: next
                            ? 'App switcher preview hidden (FLAG_SECURE enabled).'
                            : 'App switcher preview visible.',
                          severity: 'info',
                        });
                      }
                    }}
                  />
                }
                label="Hide screen contents in Android task switcher"
              />
            ) : null}

            {platform.isNative ? (
              <Stack
                component="form"
                direction={{ xs: 'column', sm: 'row' }}
                spacing={1.25}
                onSubmit={async (e) => {
                  e.preventDefault();
                  setServerBusy(true);
                  try {
                    await configureServerUrl(serverUrlDraft);
                    showToast({ message: 'Live HTTPS backend verified.', severity: 'success' });
                  } catch (err) {
                    showToast({
                      message: err instanceof Error ? err.message : 'Invalid server URL',
                      severity: 'error',
                    });
                  } finally {
                    setServerBusy(false);
                  }
                }}
              >
                <TextField
                  size="small"
                  label="Live HTTPS Backend URL"
                  value={serverUrlDraft}
                  onChange={(e) => setServerUrlDraft(e.target.value)}
                  fullWidth
                />
                <Button type="submit" variant="outlined" disabled={serverBusy}>
                  {serverBusy ? 'Checking...' : 'Update URL'}
                </Button>
              </Stack>
            ) : null}

            <Divider />

            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <Button
                variant="outlined"
                onClick={async () => {
                  const latest = await checkLatestGithubRelease();
                  if (!latest) {
                    showToast({ message: 'No GitHub releases found yet.', severity: 'info' });
                  } else {
                    setReleaseInfo(latest);
                  }
                }}
              >
                Check for Verified APK Update (v{platform.appVersion})
              </Button>
              {releaseInfo ? (
                <Button
                  size="small"
                  href={releaseInfo.htmlUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Latest: {releaseInfo.tagName}
                </Button>
              ) : null}
            </Stack>
          </Stack>
        </Paper>
      ) : null}

      {/* Danger Zone */}
      <Paper sx={{ p: { xs: 2.5, sm: 3 }, borderColor: 'error.main' }}>
        <Stack spacing={2}>
          <Typography variant="h2" color="error">
            Danger Zone
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Exercise your right to erasure by permanently deleting your account and every cascading note record from the live Postgres database.
          </Typography>
          <Stack direction="row" spacing={1.5} sx={{ flexWrap: 'wrap' }}>
            {user ? (
              <Button
                color="error"
                variant="contained"
                onClick={() => {
                  setDeletePhrase('');
                  setDeleteConfirmOpen(true);
                }}
              >
                Delete Account Permanently
              </Button>
            ) : null}
          </Stack>
        </Stack>
      </Paper>

      <Dialog open={deleteConfirmOpen} onClose={() => setDeleteConfirmOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Delete Account Permanently</DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            <Typography variant="body2" color="text.secondary">
              This permanently erases your email account and all notes from Postgres across every device. Type{' '}
              <strong>DELETE</strong> to confirm.
            </Typography>
            <TextField
              size="small"
              label="Confirmation"
              placeholder="Type DELETE"
              value={deletePhrase}
              onChange={(e) => setDeletePhrase(e.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteConfirmOpen(false)}>Cancel</Button>
          <Button
            color="error"
            variant="contained"
            disabled={deletePhrase.trim() !== 'DELETE'}
            onClick={async () => {
              setDeleteConfirmOpen(false);
              await deleteAccount();
            }}
          >
            Delete Everything
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
