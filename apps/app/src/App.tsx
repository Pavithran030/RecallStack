import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import CssBaseline from '@mui/material/CssBaseline';
import Snackbar from '@mui/material/Snackbar';
import { ThemeProvider } from '@mui/material/styles';
import { AppShell } from './app/AppShell.js';
import { RecallProvider, useRecall } from './app/RecallProvider.js';
import { UpgradeRequiredScreen } from './app/SystemScreens.js';
import type { ApiClient } from './data/api-client.js';
import type { VaultFilter } from './data/item-query.js';
import { AuthPage } from './features/auth/AuthPage.js';
import { QuickCaptureDialog } from './features/capture/QuickCaptureDialog.js';
import { ItemPage } from './features/item/ItemPage.js';
import { LegalDialog } from './features/legal/LegalDialog.js';
import { ProgressPage } from './features/progress/ProgressPage.js';
import { ReviewPage } from './features/review/ReviewPage.js';
import { SettingsPage } from './features/settings/SettingsPage.js';
import { TodayPage } from './features/today/TodayPage.js';
import { VaultPage } from './features/vault/VaultPage.js';
import { PlatformContext, type PlatformCapabilities } from './platform/index.js';
import { appTheme } from './theme/theme.js';

function RouteView({
  locationUrl,
  onNavigate,
  onOpenCapture,
}: {
  locationUrl: string;
  onNavigate: (path: string) => void;
  onOpenCapture: () => void;
}) {
  const [pathname, search = ''] = locationUrl.split('?');
  const params = new URLSearchParams(search);

  if (pathname === '/review') {
    return <ReviewPage onNavigate={onNavigate} />;
  }
  if (pathname === '/progress') {
    return <ProgressPage onNavigate={onNavigate} />;
  }
  if (pathname === '/settings') {
    return <SettingsPage />;
  }
  if (pathname === '/vault') {
    const rawFilter = params.get('filter');
    const filter: VaultFilter =
      rawFilter === 'pinned' ||
      rawFilter === 'hint' ||
      rawFilter === 'note' ||
      rawFilter === 'checklist' ||
      rawFilter === 'overdue'
        ? rawFilter
        : 'all';
    const initialCollection = params.get('collection');
    return (
      <VaultPage
        initialFilter={filter}
        initialCollection={initialCollection}
        onNavigate={onNavigate}
        onOpenCapture={onOpenCapture}
      />
    );
  }
  if (pathname?.startsWith('/item/')) {
    const itemId = pathname.slice('/item/'.length);
    return <ItemPage itemId={itemId} onNavigate={onNavigate} />;
  }

  return <TodayPage onNavigate={onNavigate} />;
}

function AppRouterContent({
  platform,
  locationUrl,
  captureOpen,
  setCaptureOpen,
  onNavigate,
}: {
  platform: PlatformCapabilities;
  locationUrl: string;
  captureOpen: boolean;
  setCaptureOpen: (open: boolean) => void;
  onNavigate: (path: string) => void;
}) {
  const {
    ready,
    user,
    upgradeMinProtocol,
    legalDialogOpen,
    legalTab,
    closeLegalDocs,
    toast,
    dismissToast,
    api,
  } = useRecall();

  if (upgradeMinProtocol !== null) {
    return <UpgradeRequiredScreen platform={platform} minProtocol={upgradeMinProtocol} />;
  }

  if (!ready) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100dvh' }}>
        <CircularProgress aria-label="Connecting to live RecallStack database" />
      </Box>
    );
  }

  return (
    <>
      {!user ? (
        <AuthPage />
      ) : (
        <>
          <AppShell
            locationUrl={locationUrl}
            onNavigate={onNavigate}
            onOpenCapture={() => setCaptureOpen(true)}
          >
            <RouteView
              locationUrl={locationUrl}
              onNavigate={onNavigate}
              onOpenCapture={() => setCaptureOpen(true)}
            />
          </AppShell>
          <QuickCaptureDialog open={captureOpen} onClose={() => setCaptureOpen(false)} />
        </>
      )}

      <LegalDialog
        open={legalDialogOpen}
        initialTab={legalTab}
        api={api}
        onClose={closeLegalDocs}
      />

      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={toast?.actionLabel ? null : 4000}
        onClose={dismissToast}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{ bottom: { xs: 78, md: 24 } }}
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
    </>
  );
}

export function App({
  platform,
  initialPath,
  initialApi,
}: {
  platform: PlatformCapabilities;
  initialPath?: string;
  initialApi?: ApiClient;
}) {
  const [locationUrl, setLocationUrl] = useState(
    () =>
      initialPath ??
      (typeof window !== 'undefined'
        ? `${window.location.pathname}${window.location.search}`
        : '/'),
  );
  const [captureOpen, setCaptureOpen] = useState(false);

  const navigate = useCallback((nextPath: string) => {
    setLocationUrl(nextPath);
    if (typeof window !== 'undefined') {
      const current = `${window.location.pathname}${window.location.search}`;
      if (current !== nextPath) {
        window.history.pushState(null, '', nextPath);
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      setLocationUrl(`${window.location.pathname}${window.location.search}`);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleSignedOut = useCallback(() => {
    setCaptureOpen(false);
    navigate('/');
  }, [navigate]);

  return (
    <PlatformContext.Provider value={platform}>
      <ThemeProvider theme={appTheme} defaultMode="system">
        <CssBaseline enableColorScheme />
        <RecallProvider initialApi={initialApi} onSignedOut={handleSignedOut}>
          <AppRouterContent
            platform={platform}
            locationUrl={locationUrl}
            captureOpen={captureOpen}
            setCaptureOpen={setCaptureOpen}
            onNavigate={navigate}
          />
        </RecallProvider>
      </ThemeProvider>
    </PlatformContext.Provider>
  );
}
