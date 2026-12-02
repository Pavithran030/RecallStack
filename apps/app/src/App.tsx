import { useCallback, useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider } from '@mui/material/styles';
import { AppShell } from './app/AppShell.js';
import { RecallProvider, useRecall } from './app/RecallProvider.js';
import type { ApiClient } from './data/api-client.js';
import type { VaultFilter } from './data/local-query.js';
import type { LocalStore } from './data/local-store/types.js';
import { QuickCaptureDialog } from './features/capture/QuickCaptureDialog.js';
import { ItemPage } from './features/item/ItemPage.js';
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
  const { ready } = useRecall();

  if (!ready) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}>
        <CircularProgress aria-label="Loading vault" />
      </Box>
    );
  }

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

export function App({
  platform,
  initialPath,
  initialStore,
  initialApi,
}: {
  platform: PlatformCapabilities;
  initialPath?: string;
  initialStore?: LocalStore;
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

  const [pathnameOnly] = locationUrl.split('?');
  void pathnameOnly;

  return (
    <PlatformContext.Provider value={platform}>
      <ThemeProvider theme={appTheme} defaultMode="system">
        <CssBaseline enableColorScheme />
        <RecallProvider initialStore={initialStore} initialApi={initialApi}>
          <AppShell
            locationUrl={locationUrl}
            onNavigate={navigate}
            onOpenCapture={() => setCaptureOpen(true)}
          >
            <RouteView
              locationUrl={locationUrl}
              onNavigate={navigate}
              onOpenCapture={() => setCaptureOpen(true)}
            />
          </AppShell>
          <QuickCaptureDialog open={captureOpen} onClose={() => setCaptureOpen(false)} />
        </RecallProvider>
      </ThemeProvider>
    </PlatformContext.Provider>
  );
}
