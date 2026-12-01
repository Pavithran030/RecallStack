import { useEffect, useState, type ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import AppBar from '@mui/material/AppBar';
import BottomNavigation from '@mui/material/BottomNavigation';
import BottomNavigationAction from '@mui/material/BottomNavigationAction';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Container from '@mui/material/Container';
import Drawer from '@mui/material/Drawer';
import Fab from '@mui/material/Fab';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import AssessmentOutlinedIcon from '@mui/icons-material/AssessmentOutlined';
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import TodayOutlinedIcon from '@mui/icons-material/TodayOutlined';
import { usePlatform } from '../platform/index.js';
import { useRecall } from './RecallProvider.js';
import {
  ConfirmPendingSignOutDialog,
  ConflictResolverDialog,
  LocalRecoveryScreen,
  UpgradeRequiredScreen,
} from './SystemScreens.js';

const DRAWER_WIDTH = 220;

const NAV_ITEMS = [
  { id: 'today', label: 'Today', path: '/', icon: <TodayOutlinedIcon /> },
  { id: 'vault', label: 'Vault', path: '/vault', icon: <FolderOutlinedIcon /> },
  { id: 'progress', label: 'Progress', path: '/progress', icon: <AssessmentOutlinedIcon /> },
  { id: 'settings', label: 'Settings', path: '/settings', icon: <SettingsOutlinedIcon /> },
] as const;

function activeNavPath(pathname: string): string {
  if (pathname.startsWith('/vault') || pathname.startsWith('/item')) return '/vault';
  if (pathname.startsWith('/progress')) return '/progress';
  if (pathname.startsWith('/settings')) return '/settings';
  return '/';
}

export function AppShell({
  pathname,
  onNavigate,
  onOpenCapture,
  children,
}: {
  pathname: string;
  onNavigate: (path: string) => void;
  onOpenCapture: () => void;
  children: ReactNode;
}) {
  const platform = usePlatform();
  const {
    syncStatus,
    conflicts,
    user,
    upgradeMinProtocol,
    recoveryError,
    pendingSignOutConfirm,
    conflictDialogOpen,
    setConflictDialogOpen,
    toast,
    dismissToast,
    showToast,
    resolveConflict,
    confirmDiscardSignOut,
    cancelSignOut,
    exportRescueBackup,
    resetLocalCache,
  } = useRecall();

  const [dismissedWebViewWarn, setDismissedWebViewWarn] = useState(false);

  // Android hardware back button handling (A-04)
  useEffect(() => {
    if (!platform.registerBackButton) return;
    return platform.registerBackButton(
      () => {
        if (conflictDialogOpen) {
          setConflictDialogOpen(false);
          return true;
        }
        if (pathname !== '/') {
          onNavigate('/');
          return true;
        }
        return false;
      },
      () => {
        showToast({ message: 'Press back again to exit RecallStack', severity: 'info' });
      },
    );
  }, [conflictDialogOpen, onNavigate, pathname, platform, setConflictDialogOpen, showToast]);

  // Global Ctrl+K / Cmd+K Quick Capture shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenCapture();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onOpenCapture]);

  if (upgradeMinProtocol !== null) {
    return (
      <UpgradeRequiredScreen
        platform={platform}
        minProtocol={upgradeMinProtocol}
        onExportRescue={exportRescueBackup}
      />
    );
  }

  if (recoveryError) {
    return (
      <LocalRecoveryScreen
        message={recoveryError}
        onExportRescue={exportRescueBackup}
        onResetCache={resetLocalCache}
      />
    );
  }

  const currentTab = activeNavPath(pathname);
  const showSyncChip =
    syncStatus.state === 'offline' ||
    syncStatus.state === 'syncing' ||
    syncStatus.state === 'error' ||
    syncStatus.conflictCount > 0 ||
    syncStatus.pendingCount > 0;

  const syncChipLabel =
    syncStatus.conflictCount > 0
      ? `${syncStatus.conflictCount} conflict`
      : syncStatus.state === 'offline'
        ? 'Offline'
        : syncStatus.state === 'error'
          ? 'Sync error'
          : syncStatus.state === 'syncing'
            ? 'Syncing...'
            : `${syncStatus.pendingCount} pending`;

  const syncChipColor =
    syncStatus.conflictCount > 0 || syncStatus.state === 'error'
      ? 'warning'
      : syncStatus.state === 'offline'
        ? 'default'
        : 'primary';

  return (
    <Box sx={{ display: 'flex', minHeight: '100dvh', bgcolor: 'background.default' }}>
      {/* Keyboard skip link */}
      <Box
        component="a"
        href="#main-content"
        sx={{
          position: 'absolute',
          left: -9999,
          top: 8,
          zIndex: 1400,
          bgcolor: 'primary.main',
          color: 'primary.contrastText',
          px: 2,
          py: 1,
          borderRadius: 1,
          textDecoration: 'none',
          '&:focus': { left: 8 },
        }}
      >
        Skip to content
      </Box>

      {/* Permanent Desktop Sidebar */}
      <Drawer
        variant="permanent"
        sx={{
          display: { xs: 'none', md: 'block' },
          width: DRAWER_WIDTH,
          flexShrink: 0,
          '& .MuiDrawer-paper': {
            width: DRAWER_WIDTH,
            boxSizing: 'border-box',
            bgcolor: 'background.paper',
            borderRight: '1px solid',
            borderColor: 'divider',
            p: 2,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          },
        }}
      >
        <Stack spacing={2}>
          <Typography variant="h3" sx={{ px: 1 }}>
            RecallStack
          </Typography>

          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={onOpenCapture}
            fullWidth
          >
            Capture (Ctrl+K)
          </Button>

          <Box component="nav" aria-label="Primary navigation">
            <List disablePadding>
              {NAV_ITEMS.map((item) => (
                <ListItem key={item.id} disablePadding sx={{ mb: 0.5 }}>
                  <ListItemButton
                    selected={currentTab === item.path}
                    onClick={() => onNavigate(item.path)}
                    sx={{ borderRadius: 1.5 }}
                  >
                    <ListItemIcon sx={{ minWidth: 36 }}>{item.icon}</ListItemIcon>
                    <ListItemText primary={item.label} />
                  </ListItemButton>
                </ListItem>
              ))}
            </List>
          </Box>
        </Stack>

        <Stack spacing={1} sx={{ px: 1 }}>
          {showSyncChip ? (
            <Chip
              size="small"
              color={syncChipColor}
              variant="outlined"
              label={syncChipLabel}
              onClick={
                syncStatus.conflictCount > 0 ? () => setConflictDialogOpen(true) : undefined
              }
            />
          ) : null}
          <Typography variant="caption" color="text.secondary" noWrap>
            {user ? user.email : 'Local Vault Mode'}
          </Typography>
        </Stack>
      </Drawer>

      {/* Main Content Area */}
      <Box sx={{ flexGrow: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {/* Compact Mobile AppBar */}
        <AppBar
          position="sticky"
          color="inherit"
          elevation={0}
          className="safe-top"
          sx={{
            display: { xs: 'flex', md: 'none' },
            bgcolor: 'background.paper',
            borderBottom: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Toolbar sx={{ justifyContent: 'space-between', minHeight: 56 }}>
            <Typography variant="h3">RecallStack</Typography>
            {showSyncChip ? (
              <Chip
                size="small"
                color={syncChipColor}
                variant="outlined"
                label={syncChipLabel}
                onClick={
                  syncStatus.conflictCount > 0 ? () => setConflictDialogOpen(true) : undefined
                }
              />
            ) : null}
          </Toolbar>
        </AppBar>

        {platform.webViewWarning && !dismissedWebViewWarn ? (
          <Alert severity="warning" onClose={() => setDismissedWebViewWarn(true)}>
            {platform.webViewWarning}
          </Alert>
        ) : null}

        <Container
          id="main-content"
          component="main"
          maxWidth="md"
          sx={{
            flexGrow: 1,
            py: { xs: 2.5, md: 4 },
            pb: { xs: 12, md: 6 },
          }}
        >
          {children}
        </Container>
      </Box>

      {/* Mobile Floating Quick Capture Button (hidden during focused Review) */}
      {pathname !== '/review' ? (
        <Fab
          color="primary"
          aria-label="Quick capture"
          onClick={onOpenCapture}
          sx={{
            display: { xs: 'flex', md: 'none' },
            position: 'fixed',
            right: 16,
            bottom: 'calc(72px + env(safe-area-inset-bottom, 0px))',
            zIndex: 1100,
          }}
        >
          <AddIcon />
        </Fab>
      ) : null}

      {/* Mobile Fixed 4-Tab Bottom Navigation */}
      <Paper
        component="nav"
        aria-label="Mobile navigation"
        className="safe-bottom"
        sx={{
          display: { xs: 'block', md: 'none' },
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: 1100,
          borderRadius: 0,
          borderLeft: 'none',
          borderRight: 'none',
          borderBottom: 'none',
        }}
      >
        <BottomNavigation
          showLabels
          value={currentTab}
          onChange={(_, val: string) => onNavigate(val)}
        >
          {NAV_ITEMS.map((item) => (
            <BottomNavigationAction
              key={item.id}
              value={item.path}
              label={item.label}
              icon={item.icon}
            />
          ))}
        </BottomNavigation>
      </Paper>

      <ConfirmPendingSignOutDialog
        open={pendingSignOutConfirm}
        pendingCount={syncStatus.pendingCount}
        onCancel={cancelSignOut}
        onConfirm={confirmDiscardSignOut}
      />

      <ConflictResolverDialog
        open={conflictDialogOpen}
        conflicts={conflicts}
        onClose={() => setConflictDialogOpen(false)}
        onResolve={resolveConflict}
      />

      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={toast?.actionLabel ? null : 4000}
        onClose={dismissToast}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        {toast ? (
          <Alert
            severity={toast.severity ?? 'info'}
            onClose={dismissToast}
            action={
              toast.actionLabel && toast.onAction ? (
                <Button
                  color="inherit"
                  size="small"
                  onClick={() => {
                    toast.onAction?.();
                    dismissToast();
                  }}
                >
                  {toast.actionLabel}
                </Button>
              ) : undefined
            }
          >
            {toast.message}
          </Alert>
        ) : undefined}
      </Snackbar>
    </Box>
  );
}
