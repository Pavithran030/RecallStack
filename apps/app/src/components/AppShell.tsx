import {
  Activity,
  Archive,
  Cloud,
  CloudOff,
  Home,
  Layers,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Terminal,
} from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { useRecall, type AppPage } from '../context/RecallContext.js';
import { registerBackButtonHandler } from '../platform/env.js';

interface NavItem {
  page: AppPage;
  label: string;
  icon: typeof Home;
}

const NAV_ITEMS: NavItem[] = [
  { page: 'home', label: 'Home', icon: Home },
  { page: 'vault', label: 'Vault', icon: Archive },
  { page: 'search', label: 'Search', icon: Search },
  { page: 'review', label: 'Review', icon: Layers },
  { page: 'tracker', label: 'Tracker', icon: Activity },
  { page: 'settings', label: 'Security', icon: Shield },
];

/**
 * Responsive application chrome:
 * - Desktop: minimalist persistent obsidian sidebar + Ctrl+K bar
 * - Mobile/Android: safe-area-aware header, 5-item bottom bar, and Floating + button
 */
export function AppShell({ children }: { children: ReactNode }) {
  const {
    route,
    navigate,
    captureOpen,
    setCaptureOpen,
    syncStatus,
    user,
    dueItems,
    toastMessage,
  } = useRecall();

  useEffect(() => {
    return registerBackButtonHandler(() => {
      if (captureOpen) {
        setCaptureOpen(false);
        return true;
      }
      if (route.page !== 'home') {
        navigate({ page: 'home' });
        return true;
      }
      return false;
    });
  }, [captureOpen, navigate, route.page, setCaptureOpen]);

  const syncBadge = () => {
    if (!user) {
      return (
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-ink-muted">
          <CloudOff className="h-3 w-3" />
          Local Vault
        </span>
      );
    }
    if (syncStatus.state === 'offline') {
      return (
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-practicing">
          <CloudOff className="h-3 w-3" />
          Offline · {syncStatus.pendingCount}
        </span>
      );
    }
    if (syncStatus.state === 'syncing' || syncStatus.pendingCount > 0) {
      return (
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-tech">
          <RefreshCw className="h-3 w-3 animate-spin" />
          Syncing ({syncStatus.pendingCount})
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-confident">
        <Cloud className="h-3 w-3" />
        Neon Synced
      </span>
    );
  };

  return (
    <div className="flex min-h-dvh bg-canvas text-ink">
      {/* Desktop Left Sidebar */}
      <aside className="hidden w-56 shrink-0 flex-col justify-between border-r border-hairline bg-canvas p-4 md:flex">
        <div className="space-y-5">
          <button
            type="button"
            onClick={() => navigate({ page: 'home' })}
            className="flex w-full items-center gap-2.5 text-left"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded border border-accent/50 bg-accent/15 font-mono text-xs font-bold text-accent">
              &gt;_
            </span>
            <span className="text-sm font-semibold tracking-tight text-ink">RecallStack</span>
          </button>

          <button
            type="button"
            onClick={() => setCaptureOpen(true)}
            className="flex w-full items-center justify-between rounded-md border border-hairline bg-surface px-3 py-2 text-xs text-ink-secondary transition-colors hover:border-accent/60 hover:text-ink"
          >
            <span className="flex items-center gap-2">
              <Terminal className="h-3.5 w-3.5 text-accent" />
              <span>Quick Hint</span>
            </span>
            <kbd className="rounded border border-hairline bg-canvas px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
              Ctrl K
            </kbd>
          </button>

          <nav className="space-y-1" aria-label="Main navigation">
            {NAV_ITEMS.map(({ page, label, icon: Icon }) => {
              const active = route.page === page || (route.page === 'note' && page === 'vault');
              return (
                <button
                  key={page}
                  type="button"
                  onClick={() => navigate({ page })}
                  className={`flex min-h-10 w-full items-center justify-between rounded-md px-3 py-2 text-sm transition-colors focus:outline-hidden focus-visible:ring-1 focus-visible:ring-accent ${
                    active
                      ? 'border border-hairline border-l-2 border-l-accent bg-elevated font-medium text-ink'
                      : 'border border-transparent text-ink-secondary hover:bg-surface hover:text-ink'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className={`h-4 w-4 ${active ? 'text-accent' : 'text-ink-muted'}`} />
                    <span>{label}</span>
                  </span>
                  {page === 'review' && dueItems.length > 0 && (
                    <span className="rounded bg-accent px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white tabular-nums">
                      {dueItems.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 border-t border-hairline pt-3">
          {syncBadge()}
          <p className="truncate text-[11px] text-ink-muted">
            {user ? user.email : 'Offline workspace mode'}
          </p>
        </div>
      </aside>

      {/* Main viewport */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Header */}
        <header className="pt-safe px-safe sticky top-0 z-30 flex items-center justify-between border-b border-hairline bg-canvas px-4 py-3 md:hidden">
          <button
            type="button"
            onClick={() => navigate({ page: 'home' })}
            className="flex items-center gap-2"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded border border-accent/50 bg-accent/15 font-mono text-[11px] font-bold text-accent">
              &gt;_
            </span>
            <span className="text-sm font-semibold tracking-tight">RecallStack</span>
          </button>
          <div className="flex items-center gap-3">
            {syncBadge()}
            <button
              type="button"
              onClick={() => navigate({ page: 'settings' })}
              aria-label="Security settings"
              className="rounded border border-hairline bg-surface p-1.5 text-ink-secondary"
            >
              <Shield className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="px-safe mx-auto w-full max-w-5xl flex-1 px-4 py-5 pb-24 md:px-8 md:py-7 md:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile Floating Action Button (Quick Hint Capture) */}
      <button
        type="button"
        onClick={() => setCaptureOpen(true)}
        aria-label="Capture quick hint"
        className="fixed right-4 bottom-20 z-30 flex h-13 w-13 items-center justify-center rounded-full border border-accent-hover bg-accent text-white transition-transform active:scale-95 md:hidden"
      >
        <Plus className="h-6 w-6" />
      </button>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="pb-safe px-safe fixed inset-x-0 bottom-0 z-30 flex border-t border-hairline bg-canvas md:hidden"
      >
        {NAV_ITEMS.filter((n) => n.page !== 'settings').map(({ page, label, icon: Icon }) => {
          const active = route.page === page || (route.page === 'note' && page === 'vault');
          return (
            <button
              key={page}
              type="button"
              onClick={() => navigate({ page })}
              className={`relative flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] ${
                active ? 'text-accent' : 'text-ink-secondary'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
              {page === 'review' && dueItems.length > 0 && (
                <span className="absolute top-2 right-[28%] h-2 w-2 rounded-full bg-accent" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Minimal status toast */}
      {toastMessage && (
        <div
          role="status"
          className="fixed right-4 bottom-20 z-40 rounded-md border border-hairline bg-elevated px-3.5 py-2 font-mono text-xs text-ink md:bottom-5"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
