import { useEffect, useState, type ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import AppBar from '@mui/material/AppBar';
import BottomNavigation from '@mui/material/BottomNavigation';
import BottomNavigationAction from '@mui/material/BottomNavigationAction';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Container from '@mui/material/Container';
import Divider from '@mui/material/Divider';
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
import AutoStoriesOutlinedIcon from '@mui/icons-material/AutoStoriesOutlined';
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined';
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import TodayOutlinedIcon from '@mui/icons-material/TodayOutlined';
import { DISPLAY_FONT } from '../theme/theme.js';
import { usePlatform } from '../platform/index.js';
import { useRecall } from './RecallProvider.js';
import {
  ConfirmPendingSignOutDialog,
  ConflictResolverDialog,
  LocalRecoveryScreen,
  UpgradeRequiredScreen,
} from './SystemScreens.js';

const DRAWER_WIDTH = 248;

const NAV_ITEMS = [
  { id: 'today', label: 'Today', path: '/', icon: <TodayOutlinedIcon /> },
  { id: 'vault', label: 'Library', path: '/vault', icon: <AutoStoriesOutlinedIcon /> },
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
  locationUrl,
  onNavigate,
  onOpenCapture,
  children,
}: {
  locationUrl: string;
  onNavigate: (path: string) => void;
  onOpenCapture: () => void;
  children: ReactNode;
}) {
  const platform = usePlatform();
  const {
    items,
    collections,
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

  const [pathname = '/', search = ''] = locationUrl.split('?');
  const searchParams = new URLSearchParams(search);
  const urlFilter = searchParams.get('filter');
  const urlCollection = searchParams.get('collection');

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
  const pinnedCount = items.filter((i) => !i.deletedAt && i.pinned).length;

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

      {/* Deep Botanical Pine Left Workspace Rail */}
      <Drawer
        variant="permanent"
        sx={{
          display: { xs: 'none', md: 'block' },
          width: DRAWER_WIDTH,
          flexShrink: 0,
          '& .MuiDrawer-paper': {
            width: DRAWER_WIDTH,
            boxSizing: 'border-box',
            bgcolor: 'var(--rs-rail-bg)',
            color: 'var(--rs-rail-fg)',
            borderRight: '1px solid var(--rs-rail-border)',
            p: 2,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          },
        }}
      >
        <Stack spacing={2.25} sx={{ overflowY: 'auto', minHeight: 0 }}>
          <Typography
            variant="h2"
            component="div"
            sx={{
              px: 1,
              pt: 0.5,
              fontFamily: DISPLAY_FONT,
              color: 'var(--rs-rail-fg)',
            }}
          >
            RecallStack
          </Typography>

          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={onOpenCapture}
            fullWidth
            sx={{
              bgcolor: 'var(--rs-rail-cta-bg)',
              color: 'var(--rs-rail-cta-fg)',
              minHeight: 42,
              '&:hover': {
                bgcolor: 'var(--rs-rail-cta-bg)',
                opacity: 0.92,
              },
            }}
          >
            New Note (Ctrl+K)
          </Button>

          <Box component="nav" aria-label="Primary navigation">
            <List disablePadding>
              {NAV_ITEMS.map((item) => {
                const isSelected =
                  item.path === '/vault'
                    ? currentTab === '/vault' && !urlCollection && urlFilter !== 'pinned'
                    : currentTab === item.path;
                return (
                  <ListItem key={item.id} disablePadding sx={{ mb: 0.5 }}>
                    <ListItemButton
                      selected={isSelected}
                      onClick={() => onNavigate(item.path)}
                      sx={{
                        borderRadius: 1,
                        minHeight: 42,
                        color: 'var(--rs-rail-fg)',
                        '&:hover': { bgcolor: 'var(--rs-rail-hover)' },
                        '&.Mui-selected': {
                          bgcolor: 'var(--rs-rail-active)',
                          color: 'var(--rs-rail-fg)',
                        },
                        '&.Mui-selected:hover': { bgcolor: 'var(--rs-rail-active)' },
                      }}
                    >
                      <ListItemIcon sx={{ minWidth: 34, color: 'inherit' }}>{item.icon}</ListItemIcon>
                      <ListItemText
                        primary={item.label}
                        slotProps={{ primary: { sx: { fontWeight: isSelected ? 600 : 500 } } }}
                      />
                    </ListItemButton>
                  </ListItem>
                );
              })}
            </List>
          </Box>

          <Divider sx={{ borderColor: 'var(--rs-rail-border)' }} />

          <Box component="nav" aria-label="Collections navigation">
            <Typography
              variant="caption"
              sx={{
                px: 1.25,
                pb: 0.75,
                display: 'block',
                color: 'var(--rs-rail-muted)',
                fontWeight: 600,
              }}
            >
              Notebooks
            </Typography>
            <List dense disablePadding>
              <ListItem disablePadding sx={{ mb: 0.25 }}>
                <ListItemButton
                  selected={pathname === '/vault' && urlFilter === 'pinned'}
                  onClick={() => onNavigate('/vault?filter=pinned')}
                  sx={{
                    borderRadius: 1,
                    minHeight: 38,
                    color: 'var(--rs-rail-fg)',
                    '&:hover': { bgcolor: 'var(--rs-rail-hover)' },
                    '&.Mui-selected': { bgcolor: 'var(--rs-rail-active)' },
                  }}
                >
                  <ListItemIcon sx={{ minWidth: 30, color: 'var(--rs-rail-muted)' }}>
                    <PushPinOutlinedIcon fontSize="small" />
                  </ListItemIcon>
                  <ListItemText
                    primary="Pinned"
                    slotProps={{ primary: { variant: 'body2' } }}
                  />
                  <Typography
                    variant="caption"
                    className="tabular-nums"
                    sx={{ color: 'var(--rs-rail-muted)' }}
                  >
                    {pinnedCount}
                  </Typography>
                </ListItemButton>
              </ListItem>

              {collections.map((col) => {
                const selectedCol = pathname === '/vault' && urlCollection === col.name;
                return (
                  <ListItem key={col.name} disablePadding sx={{ mb: 0.25 }}>
                    <ListItemButton
                      selected={selectedCol}
                      onClick={() =>
                        onNavigate(`/vault?collection=${encodeURIComponent(col.name)}`)
                      }
                      sx={{
                        borderRadius: 1,
                        minHeight: 38,
                        color: 'var(--rs-rail-fg)',
                        '&:hover': { bgcolor: 'var(--rs-rail-hover)' },
                        '&.Mui-selected': { bgcolor: 'var(--rs-rail-active)' },
                      }}
                    >
                      <ListItemIcon sx={{ minWidth: 30, color: 'var(--rs-rail-muted)' }}>
                        <FolderOutlinedIcon fontSize="small" />
                      </ListItemIcon>
                      <ListItemText
                        primary={col.name}
                        slotProps={{ primary: { variant: 'body2', noWrap: true } }}
                      />
                      <Typography
                        variant="caption"
                        className="tabular-nums"
                        sx={{ color: 'var(--rs-rail-muted)' }}
                      >
                        {col.count}
                      </Typography>
                    </ListItemButton>
                  </ListItem>
                );
              })}
            </List>
          </Box>
        </Stack>

        <Stack spacing={1} sx={{ px: 1, pt: 1.5, borderTop: '1px solid var(--rs-rail-border)' }}>
          {showSyncChip ? (
            <Chip
              size="small"
              color={syncChipColor}
              label={syncChipLabel}
              onClick={
                syncStatus.conflictCount > 0 ? () => setConflictDialogOpen(true) : undefined
              }
              sx={{ alignSelf: 'flex-start' }}
            />
          ) : null}
          <Typography variant="caption" noWrap sx={{ color: 'var(--rs-rail-muted)' }}>
            {user ? user.email : 'Offline Library Mode'}
          </Typography>
        </Stack>
      </Drawer>

      {/* Main Sunlit Workspace */}
      <Box sx={{ flexGrow: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {/* Compact Pine Mobile AppBar */}
        <AppBar
          position="sticky"
          elevation={0}
          className="safe-top"
          sx={{
            display: { xs: 'flex', md: 'none' },
            bgcolor: 'var(--rs-rail-bg)',
            color: 'var(--rs-rail-fg)',
            borderBottom: '1px solid var(--rs-rail-border)',
          }}
        >
          <Toolbar sx={{ justifyContent: 'space-between', minHeight: 56 }}>
            <Typography
              variant="h2"
              component="div"
              sx={{ fontFamily: DISPLAY_FONT, color: 'var(--rs-rail-fg)' }}
            >
              RecallStack
            </Typography>
            {showSyncChip ? (
              <Chip
                size="small"
                color={syncChipColor}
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
          maxWidth="lg"
          sx={{
            flexGrow: 1,
            py: { xs: 2.5, md: 4 },
            pb: { xs: 12, md: 6 },
          }}
        >
          {children}
        </Container>
      </Box>

      {/* Mobile Floating New Note Button (hidden on Today where inline composer sits, and during Review) */}
      {pathname !== '/review' && pathname !== '/' ? (
        <Fab
          color="primary"
          aria-label="New note"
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
