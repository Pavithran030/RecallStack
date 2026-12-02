import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
import Container from '@mui/material/Container';
import Divider from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useColorScheme } from '@mui/material/styles';
import CloudDoneOutlinedIcon from '@mui/icons-material/CloudDoneOutlined';
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import RefreshIcon from '@mui/icons-material/Refresh';
import SecurityOutlinedIcon from '@mui/icons-material/SecurityOutlined';
import { useRecall } from '../../app/RecallProvider.js';
import { usePlatform } from '../../platform/index.js';
import { DISPLAY_FONT } from '../../theme/theme.js';

export function AuthPage() {
  const {
    onlineStatus,
    connectionError,
    signIn,
    signUp,
    testConnection,
    configureServerUrl,
    openLegalDocs,
  } = useRecall();
  const platform = usePlatform();
  const { mode, systemMode, setMode } = useColorScheme();
  const resolvedDark = (mode === 'system' ? systemMode : mode) === 'dark';

  const [tab, setTab] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [showInviteInput, setShowInviteInput] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [serverEditorOpen, setServerEditorOpen] = useState(
    () => platform.isNative && !onlineStatus.serverUrl,
  );
  const [serverDraft, setServerDraft] = useState(onlineStatus.serverUrl);
  const [serverBusy, setServerBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const normalizedEmail = email.trim();
    if (!normalizedEmail) {
      setError('Enter your email address.');
      return;
    }

    if (tab === 'signup' && !termsAccepted) {
      setError('Please read and accept the Terms of Service and Privacy Policy to continue.');
      return;
    }

    setBusy(true);
    try {
      if (tab === 'signin') {
        await signIn(normalizedEmail, password);
      } else {
        await signUp(
          name.trim() || normalizedEmail.split('@')[0] || 'Reader',
          normalizedEmail,
          password,
          true,
          inviteCode.trim() || undefined,
        );
      }
      setPassword('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      setError(msg);
      if (msg.toLowerCase().includes('invite')) {
        setShowInviteInput(true);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveServerUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setServerBusy(true);
    try {
      await configureServerUrl(serverDraft);
      setServerEditorOpen(false);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Could not reach server URL.');
    } finally {
      setServerBusy(false);
    }
  };

  const onlineHealthy = onlineStatus.state === 'online' || onlineStatus.state === 'syncing';

  return (
    <Box
      sx={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        bgcolor: 'background.default',
        py: { xs: 3, sm: 6 },
      }}
    >
      <Container maxWidth="sm">
        <Stack spacing={2.5}>
          {/* Editorial masthead + Live DB & Theme strip */}
          <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1.5 }}>
            <Box>
              <Typography variant="h1" sx={{ fontFamily: DISPLAY_FONT }}>
                RecallStack
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Live cloud notes, checklists, notebooks &amp; spaced recall
              </Typography>
            </Box>

            <Tooltip title={resolvedDark ? 'Switch to light theme' : 'Switch to dark theme'}>
              <IconButton
                aria-label="Toggle color theme"
                onClick={() => setMode(resolvedDark ? 'light' : 'dark')}
              >
                {resolvedDark ? <LightModeOutlinedIcon /> : <DarkModeOutlinedIcon />}
              </IconButton>
            </Tooltip>
          </Stack>

          <Paper sx={{ p: { xs: 2.5, sm: 4 } }}>
            <Stack spacing={2.5}>
              {/* Live Online DB Connection Status */}
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                sx={{
                  justifyContent: 'space-between',
                  alignItems: { xs: 'flex-start', sm: 'center' },
                  gap: 1,
                }}
              >
                <Chip
                  size="small"
                  color={onlineHealthy ? 'success' : onlineStatus.state === 'connecting' ? 'default' : 'warning'}
                  icon={onlineHealthy ? <CloudDoneOutlinedIcon /> : <SecurityOutlinedIcon />}
                  label={
                    onlineHealthy
                      ? `Live Online DB Connected${onlineStatus.dbLatencyMs !== null ? ` (${onlineStatus.dbLatencyMs} ms)` : ''}`
                      : onlineStatus.state === 'connecting'
                        ? 'Connecting to live database...'
                        : 'Online database unreachable'
                  }
                />

                <Stack direction="row" spacing={1}>
                  <Button
                    size="small"
                    startIcon={<RefreshIcon />}
                    onClick={() => void testConnection()}
                  >
                    Retry
                  </Button>
                  {platform.isNative ? (
                    <Button size="small" onClick={() => setServerEditorOpen((prev) => !prev)}>
                      Server URL
                    </Button>
                  ) : null}
                </Stack>
              </Stack>

              {platform.webViewWarning ? (
                <Alert severity="warning">{platform.webViewWarning}</Alert>
              ) : null}

              {connectionError ? (
                <Alert severity="warning" variant="outlined">
                  {connectionError}
                </Alert>
              ) : null}

              <Collapse in={serverEditorOpen}>
                <Box
                  component="form"
                  onSubmit={handleSaveServerUrl}
                  sx={{
                    p: 2,
                    borderRadius: 1,
                    border: '1px solid',
                    borderColor: 'divider',
                    bgcolor: 'background.default',
                  }}
                >
                  <Stack spacing={1.5}>
                    <Typography variant="subtitle2">Live HTTPS Backend Endpoint</Typography>
                    <Typography variant="caption" color="text.secondary">
                      All notes stay on your live Postgres backend over HTTPS (no device-local database).
                    </Typography>
                    {serverError ? <Alert severity="error">{serverError}</Alert> : null}
                    <TextField
                      size="small"
                      label="Backend URL (HTTPS)"
                      placeholder="https://your-project.vercel.app"
                      value={serverDraft}
                      onChange={(e) => setServerDraft(e.target.value)}
                      required
                      fullWidth
                    />
                    <Stack direction="row" spacing={1}>
                      <Button type="submit" size="small" variant="contained" disabled={serverBusy}>
                        {serverBusy ? 'Verifying...' : 'Save & Verify HTTPS'}
                      </Button>
                      <Button size="small" onClick={() => setServerEditorOpen(false)}>
                        Cancel
                      </Button>
                    </Stack>
                  </Stack>
                </Box>
              </Collapse>

              <Tabs
                value={tab}
                onChange={(_, val: 'signin' | 'signup') => {
                  setTab(val);
                  setError(null);
                }}
                aria-label="Email authentication tabs"
              >
                <Tab value="signin" label="Sign In" />
                <Tab value="signup" label="Create Account" />
              </Tabs>

              <Box component="form" onSubmit={handleSubmit}>
                <Stack spacing={2}>
                  {error ? <Alert severity="error">{error}</Alert> : null}

                  {tab === 'signup' ? (
                    <TextField
                      label="Full Name"
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      fullWidth
                    />
                  ) : null}

                  <TextField
                    label="Email Address"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    fullWidth
                  />

                  <TextField
                    label="Password"
                    type="password"
                    autoComplete={tab === 'signin' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    helperText={tab === 'signup' ? 'Minimum 8 characters.' : undefined}
                    required
                    fullWidth
                  />

                  {tab === 'signup' && showInviteInput ? (
                    <TextField
                      label="Invite Code"
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value)}
                      helperText="Required only when public registration is invite-restricted."
                      fullWidth
                    />
                  ) : null}

                  {tab === 'signup' ? (
                    <Box>
                      <FormControlLabel
                        sx={{ alignItems: 'flex-start', m: 0 }}
                        control={
                          <Checkbox
                            checked={termsAccepted}
                            onChange={(e) => setTermsAccepted(e.target.checked)}
                            slotProps={{
                              input: { 'aria-label': 'Accept Terms of Service and Privacy Policy' },
                            }}
                          />
                        }
                        label={
                          <Typography variant="body2" color="text.secondary" sx={{ pt: 0.75 }}>
                            I agree to the{' '}
                            <Button
                              size="small"
                              variant="text"
                              onClick={() => openLegalDocs('terms')}
                              sx={{ minWidth: 0, p: 0, verticalAlign: 'baseline', textTransform: 'none' }}
                            >
                              Terms of Service
                            </Button>{' '}
                            and{' '}
                            <Button
                              size="small"
                              variant="text"
                              onClick={() => openLegalDocs('privacy')}
                              sx={{ minWidth: 0, p: 0, verticalAlign: 'baseline', textTransform: 'none' }}
                            >
                              Privacy Policy
                            </Button>
                            , including live online cloud storage and my full export &amp; deletion rights.
                          </Typography>
                        }
                      />
                    </Box>
                  ) : null}

                  <Button
                    type="submit"
                    size="large"
                    variant="contained"
                    disabled={busy}
                    fullWidth
                    sx={{ minHeight: 46 }}
                  >
                    {busy
                      ? 'Authenticating...'
                      : tab === 'signin'
                        ? 'Sign In with Email'
                        : 'Create Account with Email'}
                  </Button>
                </Stack>
              </Box>

              <Alert severity="info" variant="outlined">
                No device-local database is used. Signing in with the same email on the web app and verified Android APK always loads that exact live account, while any new email starts clean.
              </Alert>

              <Divider />

              <Stack
                direction="row"
                sx={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}
              >
                <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>
                  <Button size="small" variant="text" onClick={() => openLegalDocs('terms')}>
                    Terms
                  </Button>
                  <Button size="small" variant="text" onClick={() => openLegalDocs('privacy')}>
                    Privacy
                  </Button>
                  <Button size="small" variant="text" onClick={() => openLegalDocs('verification')}>
                    APK Trust &amp; Security
                  </Button>
                </Stack>

                <Typography variant="caption" color="text.secondary">
                  v{platform.appVersion} &middot; {platform.isNative ? 'Verified Android Build' : 'Web App'}
                </Typography>
              </Stack>
            </Stack>
          </Paper>
        </Stack>
      </Container>
    </Box>
  );
}
