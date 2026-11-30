import { App as CapApp } from '@capacitor/app';
import { Network } from '@capacitor/network';
import type {
  CreateItemInput,
  RecallItem,
  ReviewQuality,
  SyncStatus,
  TrackerStats,
  UpdateItemInput,
} from '@recallstack/shared';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { apiClient, type AuthSessionUser } from '../lib/api-client.js';
import { isNativePlatform } from '../platform/env.js';
import { applyPrivacyScreenPreference, isPrivacyScreenPreferred } from '../platform/privacy.js';
import { buildLocalTrackerStats, syncManager } from '../storage/sync-engine.js';

export type AppPage = 'home' | 'vault' | 'search' | 'review' | 'tracker' | 'settings' | 'note';

export interface RouteState {
  page: AppPage;
  noteId?: string;
  filterTag?: string;
  initialFilter?: 'all' | 'hint' | 'note' | 'stale';
}

interface RecallContextValue {
  items: RecallItem[];
  dueItems: RecallItem[];
  trackerStats: TrackerStats;
  syncStatus: SyncStatus;
  user: AuthSessionUser | null;
  loading: boolean;
  route: RouteState;
  captureOpen: boolean;
  toastMessage: string | null;
  setCaptureOpen: (open: boolean) => void;
  navigate: (next: RouteState) => void;
  showToast: (message: string) => void;
  captureQuickHint: (rawInput: string, overrides?: Partial<CreateItemInput>) => Promise<RecallItem>;
  createDeepNote: (input: CreateItemInput) => Promise<RecallItem>;
  updateItem: (id: string, patch: UpdateItemInput) => Promise<RecallItem | null>;
  deleteItem: (id: string) => Promise<void>;
  submitReview: (id: string, quality: ReviewQuality) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  syncNow: () => Promise<void>;
}

const RecallContext = createContext<RecallContextValue | null>(null);

function parseInitialRoute(): RouteState {
  if (typeof window === 'undefined') return { page: 'home' };
  const path = window.location.pathname;
  if (path === '/vault') return { page: 'vault' };
  if (path === '/search') return { page: 'search' };
  if (path === '/review') return { page: 'review' };
  if (path === '/tracker') return { page: 'tracker' };
  if (path === '/settings') return { page: 'settings' };
  if (path === '/notes/new') return { page: 'note', noteId: 'new' };
  if (path.startsWith('/notes/')) return { page: 'note', noteId: path.slice('/notes/'.length) };
  return { page: 'home' };
}

function routeToPath(route: RouteState): string {
  switch (route.page) {
    case 'vault':
      return '/vault';
    case 'search':
      return '/search';
    case 'review':
      return '/review';
    case 'tracker':
      return '/tracker';
    case 'settings':
      return '/settings';
    case 'note':
      return route.noteId ? `/notes/${route.noteId}` : '/notes/new';
    default:
      return '/';
  }
}

export function RecallProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<RecallItem[]>([]);
  const [reviewDates, setReviewDates] = useState<string[]>([]);
  const [remoteStats, setRemoteStats] = useState<TrackerStats | null>(null);
  const [user, setUser] = useState<AuthSessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [route, setRoute] = useState<RouteState>(parseInitialRoute);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    state: 'idle',
    pendingCount: 0,
    lastSyncedAt: null,
    lastError: null,
  });

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 2400);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const navigate = useCallback((next: RouteState) => {
    setRoute(next);
    if (typeof window !== 'undefined' && !isNativePlatform()) {
      const targetPath = routeToPath(next);
      if (window.location.pathname !== targetPath) {
        window.history.pushState(next, '', targetPath);
      }
    }
  }, []);

  useEffect(() => {
    const onPopState = () => setRoute(parseInitialRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Global desktop Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCaptureOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const refreshStatsAndSnapshot = useCallback(async (activeUser: AuthSessionUser | null) => {
    const dates = await syncManager.getLocalReviewDates();
    setReviewDates(dates);
    if (!activeUser) return;
    await syncManager.flushOutbox();
    await syncManager.pullRemoteSnapshot();
    try {
      const stats = await apiClient.getTrackerStats();
      setRemoteStats(stats);
    } catch {
      // Fall back seamlessly to local stats calculation
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    const unsubItems = syncManager.onItemsChange((next) => {
      if (mounted) setItems(next);
    });
    const unsubStatus = syncManager.onStatusChange((next) => {
      if (mounted) setSyncStatus(next);
    });

    const bootstrap = async () => {
      try {
        const local = await syncManager.loadInitialItems();
        const dates = await syncManager.getLocalReviewDates();
        if (mounted) {
          setItems(local);
          setReviewDates(dates);
        }

        const sessionUser = await apiClient.getSession();
        if (mounted) {
          setUser(sessionUser);
          syncManager.setAuthenticated(Boolean(sessionUser));
        }

        if (sessionUser) {
          await refreshStatsAndSnapshot(sessionUser);
        }

        if (isNativePlatform()) {
          await applyPrivacyScreenPreference(isPrivacyScreenPreferred());
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    void bootstrap();

    const onOnline = () => {
      syncManager.setOnline(true);
      void syncManager.flushOutbox();
    };
    const onOffline = () => syncManager.setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    let netListener: { remove: () => Promise<void> } | null = null;
    let appListener: { remove: () => Promise<void> } | null = null;

    if (isNativePlatform()) {
      void Network.addListener('networkStatusChange', (state) => {
        syncManager.setOnline(state.connected);
        if (state.connected) void syncManager.flushOutbox();
      }).then((h) => {
        netListener = h;
      });
      void CapApp.addListener('resume', () => {
        void syncManager.flushOutbox();
        void syncManager.pullRemoteSnapshot();
      }).then((h) => {
        appListener = h;
      });
    }

    return () => {
      mounted = false;
      unsubItems();
      unsubStatus();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      if (netListener) void netListener.remove();
      if (appListener) void appListener.remove();
    };
  }, [refreshStatsAndSnapshot]);

  const trackerStats = useMemo(() => {
    const localStats = buildLocalTrackerStats(items, reviewDates);
    if (user && remoteStats && syncStatus.pendingCount === 0) {
      return remoteStats;
    }
    return localStats;
  }, [items, reviewDates, user, remoteStats, syncStatus.pendingCount]);

  const dueItems = useMemo(() => {
    const nowMs = Date.now();
    return items
      .filter((i) => !i.deletedAt && Date.parse(i.nextReviewAt) <= nowMs)
      .sort((a, b) => Date.parse(a.nextReviewAt) - Date.parse(b.nextReviewAt));
  }, [items]);

  const captureQuickHint = useCallback(
    async (rawInput: string, overrides?: Partial<CreateItemInput>) => {
      const created = await syncManager.captureQuickHint(rawInput, overrides);
      showToast(user ? 'Saved locally · Syncing' : 'Saved to Local Vault');
      return created;
    },
    [showToast, user],
  );

  const createDeepNote = useCallback(
    async (input: CreateItemInput) => {
      const created = await syncManager.createItem(input);
      showToast(user ? 'Note saved · Indexing in background' : 'Note saved locally');
      return created;
    },
    [showToast, user],
  );

  const updateItem = useCallback(
    async (id: string, patch: UpdateItemInput) => {
      const updated = await syncManager.updateItem(id, patch);
      if (updated) showToast('Updated');
      return updated;
    },
    [showToast],
  );

  const deleteItem = useCallback(
    async (id: string) => {
      await syncManager.deleteItem(id);
      showToast('Removed from vault');
    },
    [showToast],
  );

  const submitReview = useCallback(
    async (id: string, quality: ReviewQuality) => {
      await syncManager.submitReview(id, quality);
      const dates = await syncManager.getLocalReviewDates();
      setReviewDates(dates);
    },
    [],
  );

  const signIn = useCallback(
    async (email: string, password: string) => {
      const u = await apiClient.signInEmail(email, password);
      setUser(u);
      syncManager.setAuthenticated(true);
      await refreshStatsAndSnapshot(u);
      showToast(`Signed in as ${u.email}`);
    },
    [refreshStatsAndSnapshot, showToast],
  );

  const signUp = useCallback(
    async (name: string, email: string, password: string) => {
      const u = await apiClient.signUpEmail(name, email, password);
      setUser(u);
      syncManager.setAuthenticated(true);
      await refreshStatsAndSnapshot(u);
      showToast('Account created & synced');
    },
    [refreshStatsAndSnapshot, showToast],
  );

  const signOut = useCallback(async () => {
    await apiClient.signOut();
    setUser(null);
    setRemoteStats(null);
    syncManager.setAuthenticated(false);
    showToast('Signed out cleanly');
  }, [showToast]);

  const syncNow = useCallback(async () => {
    await refreshStatsAndSnapshot(user);
    showToast('Sync complete');
  }, [refreshStatsAndSnapshot, showToast, user]);

  const value: RecallContextValue = {
    items,
    dueItems,
    trackerStats,
    syncStatus,
    user,
    loading,
    route,
    captureOpen,
    toastMessage,
    setCaptureOpen,
    navigate,
    showToast,
    captureQuickHint,
    createDeepNote,
    updateItem,
    deleteItem,
    submitReview,
    signIn,
    signUp,
    signOut,
    syncNow,
  };

  return <RecallContext.Provider value={value}>{children}</RecallContext.Provider>;
}

export function useRecall(): RecallContextValue {
  const ctx = useContext(RecallContext);
  if (!ctx) throw new Error('useRecall must be used inside RecallProvider');
  return ctx;
}
