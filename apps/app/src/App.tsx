import { AppShell } from './components/AppShell.js';
import { CommandPalette } from './components/CommandPalette.js';
import { RecallProvider, useRecall } from './context/RecallContext.js';
import { HomePage } from './pages/HomePage.js';
import { NoteDetailPage } from './pages/NoteDetailPage.js';
import { ReviewPage } from './pages/ReviewPage.js';
import { SearchPage } from './pages/SearchPage.js';
import { SettingsPage } from './pages/SettingsPage.js';
import { TrackerPage } from './pages/TrackerPage.js';
import { VaultPage } from './pages/VaultPage.js';

function RouteViewport() {
  const { route, loading } = useRecall();

  if (loading) {
    return (
      <div className="space-y-4 py-8">
        <div className="h-7 w-48 animate-pulse rounded bg-surface" />
        <div className="h-12 w-full animate-pulse rounded bg-surface" />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="h-32 animate-pulse rounded bg-surface" />
          <div className="h-32 animate-pulse rounded bg-surface" />
        </div>
      </div>
    );
  }

  switch (route.page) {
    case 'vault':
      return <VaultPage />;
    case 'search':
      return <SearchPage />;
    case 'review':
      return <ReviewPage />;
    case 'tracker':
      return <TrackerPage />;
    case 'settings':
      return <SettingsPage />;
    case 'note':
      return <NoteDetailPage />;
    default:
      return <HomePage />;
  }
}

/**
 * Unified single-codebase root shell serving both Web SPA/PWA and Capacitor Android.
 */
export function App() {
  return (
    <RecallProvider>
      <AppShell>
        <RouteViewport />
      </AppShell>
      <CommandPalette />
    </RecallProvider>
  );
}

export default App;
