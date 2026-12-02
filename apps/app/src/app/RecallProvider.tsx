import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useColorScheme } from '@mui/material/styles';
import {
  buildCreateItemPayload,
  toggleChecklistItemAt,
  uuidv7,
  type CreateItemInput,
  type RecallItem,
  type ReviewQuality,
  type SchedulerKind,
  type TrackerStats,
  type UpdateItemInput,
} from '@recallstack/shared';
import {
  ApiClient,
  ApiError,
  getApiBaseUrl,
  saveNativeServerUrl,
  type AuthSessionUser,
} from '../data/api-client.js';
import {
  computeTrackerStatsFallback,
  formatMarkdownArchive,
  getCollectionSummaries,
  type CollectionSummary,
} from '../data/item-query.js';
import type { LegalTabId } from '../features/legal/LegalDialog.js';
import { registerWebOnlyServiceWorker, usePlatform } from '../platform/index.js';

const SCHEDULER_UI_PREF_KEY = 'recallstack.ui.scheduler';

export interface OnlineConnectionStatus {
  state: 'connecting' | 'online' | 'syncing' | 'error';
  lastSyncedAt: string | null;
  lastError: string | null;
  dbLatencyMs: number | null;
  serverUrl: string;
}

export interface OnlineConflictState {
  server: RecallItem;
  minePatch: Partial<Omit<UpdateItemInput, 'expectedVersion'>>;
}

export type OnlineConflictChoice =
  | { action: 'keep_server' }
  | { action: 'keep_mine' }
  | { action: 'merge'; patch: Partial<Omit<UpdateItemInput, 'expectedVersion'>> };

export interface ToastNotice {
  id: string;
  message: string;
  severity?: 'info' | 'success' | 'warning' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

interface RecallContextValue {
  ready: boolean;
  items: RecallItem[];
  onlineConflict: OnlineConflictState | null;
  user: AuthSessionUser | null;
  onlineStatus: OnlineConnectionStatus;
  connectionError: string | null;
  schedulerKind: SchedulerKind;
  lastBackupAt: string | null;
  dueItems: RecallItem[];
  collections: CollectionSummary[];
  trackerStats: TrackerStats;
  upgradeMinProtocol: number | null;
  conflictDialogOpen: boolean;
  setConflictDialogOpen: (open: boolean) => void;
  legalDialogOpen: boolean;
  legalTab: LegalTabId;
  openLegalDocs: (tab?: LegalTabId) => void;
  closeLegalDocs: () => void;
  toast: ToastNotice | null;
  dismissToast: () => void;
  showToast: (notice: Omit<ToastNotice, 'id'>) => void;
  setSchedulerKind: (kind: SchedulerKind) => Promise<void>;
  createItem: (rawInput: string, overrides?: Partial<Omit<CreateItemInput, 'id'>>) => Promise<RecallItem>;
  updateItem: (id: string, patch: Omit<UpdateItemInput, 'expectedVersion'>) => Promise<RecallItem | null>;
  togglePin: (id: string) => Promise<RecallItem | null>;
  toggleChecklistTask: (id: string, taskIndex: number) => Promise<RecallItem | null>;
  deleteItem: (id: string) => Promise<void>;
  submitReview: (id: string, quality: ReviewQuality, now?: Date) => Promise<RecallItem | null>;
  resolveConflict: (choice: OnlineConflictChoice) => Promise<void>;
  syncNow: (force?: boolean) => Promise<void>;
  testConnection: () => Promise<void>;
  configureServerUrl: (rawUrl: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (
    name: string,
    email: string,
    password: string,
    termsAccepted: boolean,
    inviteCode?: string,
  ) => Promise<void>;
  requestSignOut: () => Promise<void>;
  exportVault: (format: 'json' | 'markdown') => Promise<void>;
  deleteAccount: () => Promise<void>;
  api: ApiClient;
}

const RecallContext = createContext<RecallContextValue | null>(null);

function readUiScheduler(): SchedulerKind {
  if (typeof localStorage === 'undefined') return 'sm2';
  return localStorage.getItem(SCHEDULER_UI_PREF_KEY) === 'fsrs' ? 'fsrs' : 'sm2';
}

export function RecallProvider({
  children,
  initialApi,
  onSignedOut,
}: {
  children: ReactNode;
  initialApi?: ApiClient;
  onSignedOut?: () => void;
}) {
  const platform = usePlatform();
  const { mode, systemMode } = useColorScheme();
  const apiRef = useRef<ApiClient | null>(initialApi ?? null);

  if (!apiRef.current) {
    apiRef.current = new ApiClient(platform, {
      onUpgradeRequired: (minProto) => {
        setUpgradeMinProtocol(minProto);
      },
    });
  }
  const api = apiRef.current;

  const [ready, setReady] = useState(false);
  const [items, setItems] = useState<RecallItem[]>([]);
  const [onlineConflict, setOnlineConflict] = useState<OnlineConflictState | null>(null);
  const [user, setUser] = useState<AuthSessionUser | null>(null);
  const userRef = useRef<AuthSessionUser | null>(null);
  userRef.current = user;

  const [schedulerKind, setSchedulerState] = useState<SchedulerKind>(() => readUiScheduler());
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(null);
  const [upgradeMinProtocol, setUpgradeMinProtocol] = useState<number | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [conflictDialogOpen, setConflictDialogOpen] = useState(false);
  const [legalDialogOpen, setLegalDialogOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTabId>('terms');
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const [remoteStats, setRemoteStats] = useState<TrackerStats | null>(null);
  const [onlineStatus, setOnlineStatus] = useState<OnlineConnectionStatus>(() => ({
    state: 'connecting',
    lastSyncedAt: null,
    lastError: null,
    dbLatencyMs: null,
    serverUrl: getApiBaseUrl(platform.isNative),
  }));

  const showToast = useCallback((notice: Omit<ToastNotice, 'id'>) => {
    setToast({
      id: uuidv7(),
      severity: 'info',
      ...notice,
    });
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  const openLegalDocs = useCallback((tab: LegalTabId = 'terms') => {
    setLegalTab(tab);
    setLegalDialogOpen(true);
  }, []);

  const closeLegalDocs = useCallback(() => {
    setLegalDialogOpen(false);
  }, []);

  // Sync system bar theme on native & PWA meta theme-color
  useEffect(() => {
    const resolved = mode === 'system' ? (systemMode ?? 'light') : (mode ?? 'light');
    void platform.setSystemBarStyle?.(resolved === 'dark' ? 'dark' : 'light');
  }, [mode, systemMode, platform]);

  const testConnection = useCallback(async () => {
    const endpoint = api.getServerEndpoint();
    if (!api.hasReachableEndpointConfig()) {
      const msg = 'Set your live HTTPS RecallStack server URL before signing in.';
      setConnectionError(msg);
      setOnlineStatus({
        state: 'error',
        lastSyncedAt: null,
        lastError: msg,
        dbLatencyMs: null,
        serverUrl: '',
      });
      return;
    }

    setOnlineStatus((prev) => ({
      ...prev,
      state: 'connecting',
      lastError: null,
      serverUrl: endpoint,
    }));

    try {
      const health = await api.checkHealth(true);
      setConnectionError(null);
      setOnlineStatus((prev) => ({
        ...prev,
        state: 'online',
        dbLatencyMs: health.dbLatencyMs ?? null,
        lastError: null,
        serverUrl: endpoint,
      }));
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to reach live online database.';
      setConnectionError(msg);
      setOnlineStatus((prev) => ({
        ...prev,
        state: 'error',
        dbLatencyMs: null,
        lastError: msg,
        serverUrl: endpoint,
      }));
    }
  }, [api]);

  const configureServerUrl = useCallback(
    async (rawUrl: string) => {
      const saved = saveNativeServerUrl(rawUrl);
      setOnlineStatus((prev) => ({ ...prev, serverUrl: saved, lastError: null }));
      await testConnection();
    },
    [testConnection],
  );

  const refreshOnlineData = useCallback(async () => {
    const endpoint = api.getServerEndpoint();
    setOnlineStatus((prev) => ({ ...prev, state: 'syncing', lastError: null, serverUrl: endpoint }));
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const [liveItems, liveStats] = await Promise.all([
        api.listAllItems(),
        api.getTrackerStats(tz).catch(() => null),
      ]);
      setItems(liveItems.filter((i) => !i.deletedAt));
      if (liveStats) setRemoteStats(liveStats);
      setConnectionError(null);
      setOnlineStatus((prev) => ({
        ...prev,
        state: 'online',
        lastSyncedAt: new Date().toISOString(),
        lastError: null,
        serverUrl: endpoint,
      }));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setUser(null);
        setItems([]);
        setRemoteStats(null);
        setOnlineConflict(null);
        onSignedOut?.();
        return;
      }
      const msg = err instanceof Error ? err.message : 'Failed to refresh online library.';
      setConnectionError(msg);
      setOnlineStatus((prev) => ({
        ...prev,
        state: 'error',
        lastError: msg,
        serverUrl: endpoint,
      }));
      throw err;
    }
  }, [api, onSignedOut]);

  // Boot live session check & load account items strictly from Neon Postgres (no local DB!)
  useEffect(() => {
    let active = true;
    const boot = async () => {
      try {
        if (!api.hasReachableEndpointConfig()) {
          if (!active) return;
          const msg = 'Set your live HTTPS RecallStack server URL before signing in.';
          setConnectionError(msg);
          setOnlineStatus({
            state: 'error',
            lastSyncedAt: null,
            lastError: msg,
            dbLatencyMs: null,
            serverUrl: '',
          });
          setReady(true);
          return;
        }

        const [healthRes, sessionUser] = await Promise.all([
          api
            .checkHealth(true)
            .then((h) => ({ ok: true as const, latency: h.dbLatencyMs ?? null, err: null }))
            .catch((e) => ({
              ok: false as const,
              latency: null,
              err: e instanceof Error ? e.message : 'Unable to reach live online database.',
            })),
          api.getSession().catch(() => null),
        ]);

        if (!active) return;

        if (!healthRes.ok) {
          setConnectionError(healthRes.err);
          setOnlineStatus((prev) => ({
            ...prev,
            state: 'error',
            dbLatencyMs: null,
            lastError: healthRes.err,
            serverUrl: api.getServerEndpoint(),
          }));
        } else {
          setConnectionError(null);
          setOnlineStatus((prev) => ({
            ...prev,
            state: 'online',
            dbLatencyMs: healthRes.latency,
            lastError: null,
            serverUrl: api.getServerEndpoint(),
          }));
        }

        if (sessionUser) {
          setUser(sessionUser);
          await refreshOnlineData().catch(() => undefined);
        } else {
          setUser(null);
          setItems([]);
          setRemoteStats(null);
        }

        if (!active) return;
        setReady(true);

        void registerWebOnlyServiceWorker(platform, (applyUpdate) => {
          showToast({
            message: 'A new version of RecallStack is ready.',
            severity: 'info',
            actionLabel: 'Reload',
            onAction: () => void applyUpdate(),
          });
        });
      } catch (err) {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Online session check failed.';
        setConnectionError(msg);
        setOnlineStatus((prev) => ({ ...prev, state: 'error', lastError: msg }));
        setReady(true);
      }
    };

    void boot();

    const stopResume = platform.onResume(() => {
      if (userRef.current) {
        void refreshOnlineData().catch(() => undefined);
      }
    });

    const stopNetwork = platform.network.subscribe((online) => {
      if (online && userRef.current) {
        void refreshOnlineData().catch(() => undefined);
      } else if (!online) {
        setOnlineStatus((prev) => ({
          ...prev,
          state: 'error',
          lastError: 'Internet connection lost. RecallStack requires an active connection to the online database.',
        }));
      }
    });

    return () => {
      active = false;
      stopResume();
      stopNetwork();
    };
  }, [api, platform, refreshOnlineData, showToast]);

  const setSchedulerKind = useCallback(async (kind: SchedulerKind) => {
    setSchedulerState(kind);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SCHEDULER_UI_PREF_KEY, kind);
    }
  }, []);

  const refreshStatsQuietly = useCallback(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    void api
      .getTrackerStats(tz)
      .then((s) => setRemoteStats(s))
      .catch(() => undefined);
  }, [api]);

  const createItem = useCallback(
    async (rawInput: string, overrides?: Partial<Omit<CreateItemInput, 'id'>>) => {
      if (!userRef.current) {
        throw new Error('Sign in with your email account first.');
      }
      const payload = buildCreateItemPayload(rawInput, {
        id: uuidv7(),
        ...overrides,
      });
      const created = await api.createItem(payload);
      setItems((prev) => [created, ...prev.filter((i) => i.id !== created.id)]);
      setOnlineStatus((prev) => ({
        ...prev,
        state: 'online',
        lastSyncedAt: new Date().toISOString(),
        lastError: null,
      }));
      refreshStatsQuietly();
      return created;
    },
    [api, refreshStatsQuietly],
  );

  const updateItem = useCallback(
    async (id: string, patch: Omit<UpdateItemInput, 'expectedVersion'>) => {
      const existing = items.find((i) => i.id === id && !i.deletedAt);
      if (!existing) return null;

      try {
        const updated = await api.updateItem(id, {
          ...patch,
          expectedVersion: existing.version,
        });
        setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
        setOnlineStatus((prev) => ({
          ...prev,
          state: 'online',
          lastSyncedAt: new Date().toISOString(),
          lastError: null,
        }));
        refreshStatsQuietly();
        return updated;
      } catch (err) {
        if (err instanceof ApiError && err.status === 409 && err.serverItem) {
          setItems((prev) =>
            err.serverItem!.deletedAt
              ? prev.filter((i) => i.id !== id)
              : prev.map((i) => (i.id === id ? err.serverItem! : i)),
          );
          setOnlineConflict({ server: err.serverItem, minePatch: patch });
          setConflictDialogOpen(true);
          return err.serverItem;
        }
        throw err;
      }
    },
    [api, items, refreshStatsQuietly],
  );

  const deleteItem = useCallback(
    async (id: string) => {
      const existing = items.find((i) => i.id === id && !i.deletedAt);
      await api.deleteItem(id, existing?.version);
      setItems((prev) => prev.filter((i) => i.id !== id));
      setOnlineStatus((prev) => ({
        ...prev,
        state: 'online',
        lastSyncedAt: new Date().toISOString(),
        lastError: null,
      }));
      refreshStatsQuietly();
    },
    [api, items, refreshStatsQuietly],
  );

  const togglePin = useCallback(
    async (id: string) => {
      const target = items.find((i) => i.id === id && !i.deletedAt);
      if (!target) return null;
      return updateItem(id, { pinned: !target.pinned });
    },
    [items, updateItem],
  );

  const toggleChecklistTask = useCallback(
    async (id: string, taskIndex: number) => {
      const target = items.find((i) => i.id === id && !i.deletedAt);
      if (!target) return null;
      const nextContent = toggleChecklistItemAt(target.content, taskIndex);
      if (nextContent === target.content) return target;
      return updateItem(id, { content: nextContent });
    },
    [items, updateItem],
  );

  const submitReview = useCallback(
    async (id: string, quality: ReviewQuality, now?: Date) => {
      const updated = await api.submitReview(id, {
        quality,
        idempotencyKey: uuidv7(),
        reviewedAt: (now ?? new Date()).toISOString(),
        scheduler: schedulerKind,
      });
      setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
      setOnlineStatus((prev) => ({
        ...prev,
        state: 'online',
        lastSyncedAt: new Date().toISOString(),
        lastError: null,
      }));
      refreshStatsQuietly();
      return updated;
    },
    [api, refreshStatsQuietly, schedulerKind],
  );

  const resolveConflict = useCallback(
    async (choice: OnlineConflictChoice) => {
      if (!onlineConflict) return;
      if (choice.action === 'keep_server') {
        setItems((prev) =>
          onlineConflict.server.deletedAt
            ? prev.filter((i) => i.id !== onlineConflict.server.id)
            : prev.map((i) => (i.id === onlineConflict.server.id ? onlineConflict.server : i)),
        );
        setOnlineConflict(null);
        setConflictDialogOpen(false);
        return;
      }

      const patch = choice.action === 'merge' ? choice.patch : onlineConflict.minePatch;
      const updated = await api.updateItem(onlineConflict.server.id, {
        ...patch,
        expectedVersion: onlineConflict.server.version,
      });
      setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
      setOnlineConflict(null);
      setConflictDialogOpen(false);
    },
    [api, onlineConflict],
  );

  const syncNow = useCallback(async () => {
    if (!userRef.current) return;
    await refreshOnlineData();
  }, [refreshOnlineData]);

  const completeSignIn = useCallback(
    async (signedUser: AuthSessionUser) => {
      setUser(signedUser);
      setItems([]);
      setRemoteStats(null);
      setOnlineConflict(null);
      await refreshOnlineData();
    },
    [refreshOnlineData],
  );

  const signIn = useCallback(
    async (email: string, password: string) => {
      const signed = await api.signIn(email, password);
      await completeSignIn(signed);
      showToast({ message: `Signed in as ${signed.email}`, severity: 'success' });
    },
    [api, completeSignIn, showToast],
  );

  const signUp = useCallback(
    async (
      name: string,
      email: string,
      password: string,
      termsAccepted: boolean,
      inviteCode?: string,
    ) => {
      const signed = await api.signUp(name, email, password, termsAccepted, inviteCode);
      await completeSignIn(signed);
      showToast({
        message: 'Fresh email account created on live cloud Postgres.',
        severity: 'success',
      });
    },
    [api, completeSignIn, showToast],
  );

  const requestSignOut = useCallback(async () => {
    await api.signOut().catch(() => undefined);
    setUser(null);
    setItems([]);
    setRemoteStats(null);
    setOnlineConflict(null);
    setConflictDialogOpen(false);
    onSignedOut?.();
    showToast({ message: 'Signed out. Session credentials cleared.', severity: 'info' });
  }, [api, onSignedOut, showToast]);

  const exportVault = useCallback(
    async (format: 'json' | 'markdown') => {
      const stamp = new Date().toISOString().slice(0, 10);
      let content = '';
      try {
        content = await api.exportVault(format);
      } catch {
        content =
          format === 'markdown'
            ? formatMarkdownArchive(items)
            : JSON.stringify({ exportedAt: new Date().toISOString(), count: items.length, items }, null, 2);
      }

      const ext = format === 'markdown' ? 'md' : 'json';
      const mime =
        format === 'markdown' ? 'text/markdown;charset=utf-8' : 'application/json;charset=utf-8';
      await platform.fileExport(`recallstack-${stamp}.${ext}`, content, mime);
      setLastBackupAt(new Date().toISOString());
      showToast({ message: `Exported recallstack-${stamp}.${ext}`, severity: 'success' });
    },
    [api, items, platform, showToast],
  );

  const deleteAccount = useCallback(async () => {
    await api.deleteAccount();
    setUser(null);
    setItems([]);
    setRemoteStats(null);
    setOnlineConflict(null);
    onSignedOut?.();
    showToast({ message: 'Account and all online records permanently deleted.', severity: 'info' });
  }, [api, onSignedOut, showToast]);

  const dueItems = useMemo(() => {
    const nowMs = Date.now();
    return items
      .filter((i) => !i.deletedAt && Date.parse(i.nextReviewAt) <= nowMs)
      .sort((a, b) => Date.parse(a.nextReviewAt) - Date.parse(b.nextReviewAt));
  }, [items]);

  const fallbackStats = useMemo(() => computeTrackerStatsFallback(items), [items]);
  const collections = useMemo(() => getCollectionSummaries(items), [items]);
  const trackerStats = remoteStats ?? fallbackStats;

  const value: RecallContextValue = {
    ready,
    items,
    onlineConflict,
    user,
    onlineStatus,
    connectionError,
    schedulerKind,
    lastBackupAt,
    dueItems,
    collections,
    trackerStats,
    upgradeMinProtocol,
    conflictDialogOpen,
    setConflictDialogOpen,
    legalDialogOpen,
    legalTab,
    openLegalDocs,
    closeLegalDocs,
    toast,
    dismissToast,
    showToast,
    setSchedulerKind,
    createItem,
    updateItem,
    togglePin,
    toggleChecklistTask,
    deleteItem,
    submitReview,
    resolveConflict,
    syncNow,
    testConnection,
    configureServerUrl,
    signIn,
    signUp,
    requestSignOut,
    exportVault,
    deleteAccount,
    api,
  };

  return <RecallContext.Provider value={value}>{children}</RecallContext.Provider>;
}

export function useRecall(): RecallContextValue {
  const ctx = useContext(RecallContext);
  if (!ctx) throw new Error('useRecall must be used within RecallProvider');
  return ctx;
}
