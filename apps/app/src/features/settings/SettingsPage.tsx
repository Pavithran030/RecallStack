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
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useColorScheme } from '@mui/material/styles';
import DownloadIcon from '@mui/icons-material/Download';
import SyncIcon from '@mui/icons-material/Sync';
import type { SchedulerKind } from '@recallstack/shared';
import { useRecall } from '../../app/RecallProvider.js';
import { checkLatestGithubRelease } from '../../data/sync/engine.js';
import { usePlatform } from '../../platform/index.js';

export function SettingsPage() {
  const {
    user,
    syncStatus,
    conflicts,
    schedulerKind,
    lastBackupAt,
    setSchedulerKind,
    signIn,
    signUp,
    requestSignOut,
    syncNow,
    setConflictDialogOpen,
    exportVault,
    resetLocalCache,
    deleteAccount,
    showToast,
  } = useRecall();

  const platform = usePlatform();
  const { mode, setMode } = useColorScheme();

  const [authTab, setAuthTab] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioEnabled, setBioEnabled] = useState(false);
  const [privacyEnabled, setPrivacyEnabled] = useState(true);
  const [releaseInfo, setReleaseInfo] = useState<{ tagName: string; htmlUrl: string } | null>(null);

  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deletePhrase, setDeletePhrase] = useState('');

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

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      if (authTab === 'signin') {
        await signIn(email.trim(), password);
      } else {
        await signUp(name.trim() || 'Reader', email.trim(), password, inviteCode.trim() || undefined);
      }
      setPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <Stack spacing={3}>
      <Box sx={{ pb: 1.25, borderBottom: '1px solid', borderColor: 'divider' }}>
        <Typography variant="h1">Settings</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Cloud sync account, paper appearance, spaced repetition engine, and backups.
        </Typography>
      </Box>

      {/* Account & Sync */}
      <Paper sx={{ p: { xs: 2.5, sm: 3 } }}>
        <Stack spacing={2}>
          <Typography variant="h2">Account &amp; Sync</Typography>

          {user ? (
            <Stack spacing={2}>
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
                <Chip color="primary" label={user.email} />
                <Chip
                  size="small"
                  variant="outlined"
                  label={`${syncStatus.pendingCount} pending`}
                />
                {syncStatus.lastSyncedAt ? (
                  <Typography variant="caption" color="text.secondary">
                    Last synced {new Date(syncStatus.lastSyncedAt).toLocaleString()}
                  </Typography>
                ) : null}
              </Stack>

              {conflicts.length > 0 ? (
                <Alert
                  severity="warning"
                  action={
                    <Button color="inherit" size="small" onClick={() => setConflictDialogOpen(true)}>
                      Resolve ({conflicts.length})
                    </Button>
                  }
                >
                  {conflicts.length} sync conflict{conflicts.length === 1 ? '' : 's'} need attention.
                </Alert>
              ) : null}

              {syncStatus.lastError ? (
                <Alert severity="error" variant="outlined">
                  {syncStatus.lastError}
                </Alert>
              ) : null}

              <Stack direction="row" spacing={1.5} sx={{ flexWrap: 'wrap' }}>
                <Button
                  variant="contained"
                  startIcon={<SyncIcon />}
                  disabled={syncStatus.state === 'syncing'}
                  onClick={() => void syncNow(true)}
                >
                  {syncStatus.state === 'syncing' ? 'Syncing...' : 'Sync Now'}
                </Button>
                <Button variant="outlined" onClick={() => void requestSignOut()}>
                  Sign Out
                </Button>
              </Stack>
            </Stack>
          ) : (
            <Box component="form" onSubmit={handleAuthSubmit}>
              <Stack spacing={2}>
                <Tabs
                  value={authTab}
                  onChange={(_, val: 'signin' | 'signup') => {
                    setAuthTab(val);
                    setAuthError(null);
                  }}
                >
                  <Tab value="signin" label="Sign In" />
                  <Tab value="signup" label="Create Account" />
                </Tabs>

                {authError ? <Alert severity="error">{authError}</Alert> : null}

                {authTab === 'signup' ? (
                  <TextField
                    label="Display Name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    size="small"
                  />
                ) : null}

                <TextField
                  label="Email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  size="small"
                />

                <TextField
                  label="Password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  size="small"
                />

                {authTab === 'signup' ? (
                  <TextField
                    label="Invite Code (if required by server)"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    size="small"
                  />
                ) : null}

                <Button type="submit" variant="contained" disabled={authBusy} sx={{ alignSelf: 'flex-start' }}>
                  {authBusy
                    ? 'Connecting...'
                    : authTab === 'signin'
                      ? 'Sign In & Sync'
                      : 'Create Account & Sync'}
                </Button>
              </Stack>
            </Box>
          )}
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
            Pick between classic SM-2 intervals or adaptive FSRS-6 memory stability.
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

      {/* Backups & Export */}
      <Paper sx={{ p: { xs: 2.5, sm: 3 } }}>
        <Stack spacing={2}>
          <Typography variant="h2">Backup &amp; Export</Typography>
          {backupStale ? (
            <Alert severity="info" variant="outlined">
              {lastBackupAt
                ? 'It has been over 30 days since your last local backup export.'
                : 'Export a local Markdown or JSON backup anytime for safekeeping.'}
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

      {/* Native Android Security & App Updates (rendered only when native capabilities exist) */}
      {(platform.biometrics || platform.privacyScreen || platform.isNative) ? (
        <Paper sx={{ p: { xs: 2.5, sm: 3 } }}>
          <Stack spacing={1.5}>
            <Typography variant="h2">Device Security &amp; Updates</Typography>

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
                label="Hide vault contents in Android task switcher"
              />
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
                Check for APK Update (v{platform.appVersion})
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
          <Stack direction="row" spacing={1.5} sx={{ flexWrap: 'wrap' }}>
            <Button
              color="error"
              variant="outlined"
              onClick={() => setResetConfirmOpen(true)}
            >
              Reset Local Cache
            </Button>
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

      <Dialog open={resetConfirmOpen} onClose={() => setResetConfirmOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Reset Local Cache?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            Clears IndexedDB / local SQLite tables on this device. Signed-in cloud items re-download on next sync.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setResetConfirmOpen(false)}>Cancel</Button>
          <Button
            color="error"
            variant="contained"
            onClick={async () => {
              setResetConfirmOpen(false);
              await resetLocalCache();
            }}
          >
            Reset Cache
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={deleteConfirmOpen} onClose={() => setDeleteConfirmOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Delete Account Permanently</DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            <Typography variant="body2" color="text.secondary">
              This permanently erases your account and all vault items from Postgres and this device. Type <strong>DELETE</strong> to confirm.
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
