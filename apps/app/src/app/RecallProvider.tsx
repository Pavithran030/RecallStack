import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useColorScheme } from '@mui/material/styles';
import {
  toggleChecklistItemAt,
  uuidv7,
  type CreateItemInput,
  type LocalConflictRecord,
  type RecallItem,
  type ReviewQuality,
  type SchedulerKind,
  type SyncStatus,
  type TrackerStats,
  type UpdateItemInput,
} from '@recallstack/shared';
import { ApiClient, type AuthSessionUser } from '../data/api-client.js';
import {
  computeLocalTrackerStats,
  formatLocalMarkdownExport,
  getCollectionSummaries,
  type CollectionSummary,
} from '../data/local-query.js';
import {
  LocalDowngradeError,
  openLocalStore,
  type LocalStore,
} from '../data/local-store/index.js';
import { buildInitialSeedItems } from '../data/seed.js';
import { SyncEngine, type ConflictResolutionChoice } from '../data/sync/engine.js';
import { registerWebOnlyServiceWorker, usePlatform } from '../platform/index.js';

const SCHEDULER_META_KEY = 'recallstack.scheduler';
const LAST_BACKUP_META_KEY = 'recallstack.lastBackupAt';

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
  conflicts: LocalConflictRecord[];
  user: AuthSessionUser | null;
  syncStatus: SyncStatus;
  schedulerKind: SchedulerKind;
  lastBackupAt: string | null;
  dueItems: RecallItem[];
  collections: CollectionSummary[];
  trackerStats: TrackerStats;
  upgradeMinProtocol: number | null;
  recoveryError: string | null;
  pendingSignOutConfirm: boolean;
  conflictDialogOpen: boolean;
  setConflictDialogOpen: (open: boolean) => void;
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
  resolveConflict: (itemId: string, choice: ConflictResolutionChoice) => Promise<void>;
  syncNow: (force?: boolean) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string, inviteCode?: string) => Promise<void>;
  requestSignOut: () => Promise<void>;
  confirmDiscardSignOut: () => Promise<void>;
  cancelSignOut: () => void;
  exportVault: (format: 'json' | 'markdown') => Promise<void>;
  exportRescueBackup: () => Promise<void>;
  resetLocalCache: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  api: ApiClient;
}

const RecallContext = createContext<RecallContextValue | null>(null);

const EMPTY_STATUS: SyncStatus = {
  state: 'idle',
  pendingCount: 0,
  conflictCount: 0,
  lastSyncedAt: null,
  lastError: null,
};

export function RecallProvider({
  children,
  initialStore,
  initialApi,
}: {
  children: ReactNode;
  initialStore?: LocalStore;
  initialApi?: ApiClient;
}) {
  const platform = usePlatform();
  const { mode, systemMode } = useColorScheme();
  const storeRef = useRef<LocalStore | null>(initialStore ?? null);
  const engineRef = useRef<SyncEngine | null>(null);
  const apiRef = useRef<ApiClient | null>(initialApi ?? null);

  const [ready, setReady] = useState(false);
  const [items, setItems] = useState<RecallItem[]>([]);
  const [conflicts, setConflicts] = useState<LocalConflictRecord[]>([]);
  const [reviewTimestamps, setReviewTimestamps] = useState<string[]>([]);
  const [user, setUser] = useState<AuthSessionUser | null>(null);
  const [schedulerKind, setSchedulerState] = useState<SchedulerKind>('sm2');
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(null);
  const [upgradeMinProtocol, setUpgradeMinProtocol] = useState<number | null>(null);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [pendingSignOutConfirm, setPendingSignOutConfirm] = useState(false);
  const [conflictDialogOpen, setConflictDialogOpen] = useState(false);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const [remoteStats, setRemoteStats] = useState<TrackerStats | null>(null);

  if (!apiRef.current) {
    apiRef.current = new ApiClient(platform, {
      onUpgradeRequired: (minProto) => {
        setUpgradeMinProtocol(minProto);
      },
    });
  }
  const api = apiRef.current;

  const showToast = useCallback((notice: Omit<ToastNotice, 'id'>) => {
    setToast({
      id: uuidv7(),
      severity: 'info',
      ...notice,
    });
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  // Sync system bar theme on native & PWA meta theme-color
  useEffect(() => {
    const resolved = mode === 'system' ? (systemMode ?? 'light') : (mode ?? 'light');
    void platform.setSystemBarStyle?.(resolved === 'dark' ? 'dark' : 'light');
  }, [mode, systemMode, platform]);

  const reloadLocalSnapshot = useCallback(async () => {
    const store = storeRef.current;
    const engine = engineRef.current;
    if (!store || !engine) return;
    const [nextItems, nextConflicts, nextReviews] = await Promise.all([
      store.getItems(false),
      store.getConflicts(),
      engine.getRecentReviewTimestamps(),
    ]);
    setItems(nextItems);
    setConflicts(nextConflicts);
    setReviewTimestamps(nextReviews);
  }, []);

  // Boot storage, migrations, auth session & sync loop once
  useEffect(() => {
    let active = true;
    const boot = async () => {
      try {
        const store = initialStore ?? (await openLocalStore(platform));
        if (initialStore) await store.init();
        storeRef.current = store;

        const engine = new SyncEngine(store, api, platform);
        engineRef.current = engine;

        const [savedScheduler, savedBackup, existingItems, seededFlag] = await Promise.all([
          store.getMeta(SCHEDULER_META_KEY),
          store.getMeta(LAST_BACKUP_META_KEY),
          store.getItems(false),
          store.getMeta('initialSeedDone'),
        ]);

        if (savedScheduler === 'fsrs' || savedScheduler === 'sm2') {
          setSchedulerState(savedScheduler);
        }
        if (savedBackup) setLastBackupAt(savedBackup);

        const sessionUser = await api.getSession();
        if (!active) return;

        if (!sessionUser && existingItems.length === 0 && !seededFlag) {
          await store.upsertItems(buildInitialSeedItems());
          await store.setMeta('initialSeedDone', '1');
        }

        if (sessionUser) {
          setUser(sessionUser);
          engine.setAuthContext(sessionUser.id);
        }

        await engine.start();
        await reloadLocalSnapshot();
        if (!active) return;
        setReady(true);

        if (platform.storagePersist && !sessionUser) {
          void platform.storagePersist();
        }

        void registerWebOnlyServiceWorker(platform, (applyUpdate) => {
          showToast({
            message: 'A new version of RecallStack is ready.',
            severity: 'info',
            actionLabel: 'Reload',
            onAction: () => void applyUpdate(),
          });
        });

        if (sessionUser) {
          await engine.syncNow();
          await reloadLocalSnapshot();
          const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
          void api
            .getTrackerStats(tz)
            .then((s) => {
              if (active) setRemoteStats(s);
            })
            .catch(() => undefined);
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof LocalDowngradeError) {
          setRecoveryError(err.message);
        } else {
          setRecoveryError(err instanceof Error ? err.message : 'Failed to initialize local database.');
        }
        setReady(true);
      }
    };

    void boot();
    return () => {
      active = false;
      engineRef.current?.stop();
    };
  }, [platform, api, initialStore, reloadLocalSnapshot, showToast]);

  const subscribeSync = useCallback((listener: () => void) => {
    const engine = engineRef.current;
    if (!engine) return () => undefined;
    return engine.subscribe(listener);
  }, []);

  const getSyncSnapshot = useCallback(() => {
    return engineRef.current?.getStatus() ?? EMPTY_STATUS;
  }, [ready]);

  const syncStatus = useSyncExternalStore(subscribeSync, getSyncSnapshot, () => EMPTY_STATUS);

  const pruneDemoSeedBeforeCloudSync = useCallback(async () => {
    const store = storeRef.current;
    if (!store) return;
    const all = await store.getItems(false);
    for (const item of all) {
      if (item.userId === 'local' && item.clientId?.startsWith('seed-') && item.syncState !== 'pending') {
        await store.removeItem(item.id);
      }
    }
  }, []);

  const setSchedulerKind = useCallback(async (kind: SchedulerKind) => {
    setSchedulerState(kind);
    await storeRef.current?.setMeta(SCHEDULER_META_KEY, kind);
  }, []);

  const createItem = useCallback(
    async (rawInput: string, overrides?: Partial<Omit<CreateItemInput, 'id'>>) => {
      const engine = engineRef.current;
      if (!engine) throw new Error('Storage not initialized');
      const created = await engine.createLocalItem(rawInput, overrides);
      await reloadLocalSnapshot();
      return created;
    },
    [reloadLocalSnapshot],
  );

  const updateItem = useCallback(
    async (id: string, patch: Omit<UpdateItemInput, 'expectedVersion'>) => {
      const engine = engineRef.current;
      if (!engine) throw new Error('Storage not initialized');
      const updated = await engine.updateLocalItem(id, patch);
      await reloadLocalSnapshot();
      return updated;
    },
    [reloadLocalSnapshot],
  );

  const deleteItem = useCallback(
    async (id: string) => {
      const engine = engineRef.current;
      if (!engine) throw new Error('Storage not initialized');
      await engine.deleteLocalItem(id);
      await reloadLocalSnapshot();
    },
    [reloadLocalSnapshot],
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
      const engine = engineRef.current;
      if (!engine) throw new Error('Storage not initialized');
      const reviewed = await engine.reviewLocalItem(id, quality, schedulerKind, now);
      await reloadLocalSnapshot();
      return reviewed;
    },
    [schedulerKind, reloadLocalSnapshot],
  );

  const resolveConflict = useCallback(
    async (itemId: string, choice: ConflictResolutionChoice) => {
      const engine = engineRef.current;
      if (!engine) return;
      await engine.resolveConflict(itemId, choice);
      await reloadLocalSnapshot();
      if ((await storeRef.current?.getConflicts())?.length === 0) {
        setConflictDialogOpen(false);
      }
    },
    [reloadLocalSnapshot],
  );

  const syncNow = useCallback(
    async (force: boolean = false) => {
      const engine = engineRef.current;
      if (!engine) return;
      await engine.syncNow(force);
      await reloadLocalSnapshot();
    },
    [reloadLocalSnapshot],
  );

  const completeSignIn = useCallback(
    async (signedUser: AuthSessionUser) => {
      setUser(signedUser);
      await pruneDemoSeedBeforeCloudSync();
      if (platform.storagePersist) {
        void platform.storagePersist();
      }
      engineRef.current?.setAuthContext(signedUser.id);
      await engineRef.current?.syncNow(true);
      await reloadLocalSnapshot();
    },
    [platform, pruneDemoSeedBeforeCloudSync, reloadLocalSnapshot],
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
    async (name: string, email: string, password: string, inviteCode?: string) => {
      const signed = await api.signUp(name, email, password, inviteCode);
      await completeSignIn(signed);
      showToast({ message: 'Account created cleanly.', severity: 'success' });
    },
    [api, completeSignIn, showToast],
  );

  const executeSignOut = useCallback(async () => {
    setPendingSignOutConfirm(false);
    await api.signOut().catch(() => undefined);
    setUser(null);
    setRemoteStats(null);
    await engineRef.current?.resetForSignOut();
    await storeRef.current?.upsertItems(buildInitialSeedItems());
    await storeRef.current?.setMeta('initialSeedDone', '1');
    await reloadLocalSnapshot();
    showToast({ message: 'Signed out and local vault cleared.', severity: 'info' });
  }, [api, reloadLocalSnapshot, showToast]);

  const requestSignOut = useCallback(async () => {
    const outbox = (await storeRef.current?.getOutbox()) ?? [];
    if (outbox.length > 0) {
      setPendingSignOutConfirm(true);
      return;
    }
    await executeSignOut();
  }, [executeSignOut]);

  const confirmDiscardSignOut = useCallback(async () => {
    await executeSignOut();
  }, [executeSignOut]);

  const cancelSignOut = useCallback(() => {
    setPendingSignOutConfirm(false);
  }, []);

  const exportVault = useCallback(
    async (format: 'json' | 'markdown') => {
      const stamp = new Date().toISOString().slice(0, 10);
      let content = '';
      if (user && (await platform.network.isOnline())) {
        try {
          content = await api.exportVault(format);
        } catch {
          content = '';
        }
      }
      if (!content) {
        content =
          format === 'markdown'
            ? formatLocalMarkdownExport(items)
            : JSON.stringify({ exportedAt: new Date().toISOString(), count: items.length, items }, null, 2);
      }

      const ext = format === 'markdown' ? 'md' : 'json';
      const mime = format === 'markdown' ? 'text/markdown;charset=utf-8' : 'application/json;charset=utf-8';
      await platform.fileExport(`recallstack-${stamp}.${ext}`, content, mime);
      const nowIso = new Date().toISOString();
      setLastBackupAt(nowIso);
      await storeRef.current?.setMeta(LAST_BACKUP_META_KEY, nowIso);
      showToast({ message: `Exported recallstack-${stamp}.${ext}`, severity: 'success' });
    },
    [api, items, platform, showToast, user],
  );

  const exportRescueBackup = useCallback(async () => {
    const store = storeRef.current;
    const json = store
      ? await store.exportRecoverySnapshot()
      : JSON.stringify({ exportedAt: new Date().toISOString(), items }, null, 2);
    const stamp = new Date().toISOString().slice(0, 10);
    await platform.fileExport(`recallstack-rescue-${stamp}.json`, json, 'application/json;charset=utf-8');
  }, [items, platform]);

  const resetLocalCache = useCallback(async () => {
    if (storeRef.current) {
      await storeRef.current.clearAll();
      if (!user) {
        await storeRef.current.upsertItems(buildInitialSeedItems());
        await storeRef.current.setMeta('initialSeedDone', '1');
      }
      await reloadLocalSnapshot();
    } else if (typeof indexedDB !== 'undefined') {
      await new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase('recallstack_vault');
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      });
      window.location.reload();
    }
    setRecoveryError(null);
    showToast({ message: 'Local cache reset cleanly.', severity: 'info' });
  }, [reloadLocalSnapshot, showToast, user]);

  const deleteAccount = useCallback(async () => {
    await api.deleteAccount();
    await executeSignOut();
  }, [api, executeSignOut]);

  const dueItems = useMemo(() => {
    const nowMs = Date.now();
    return items
      .filter((i) => !i.deletedAt && Date.parse(i.nextReviewAt) <= nowMs)
      .sort((a, b) => Date.parse(a.nextReviewAt) - Date.parse(b.nextReviewAt));
  }, [items]);

  const localStats = useMemo(
    () => computeLocalTrackerStats(items, reviewTimestamps),
    [items, reviewTimestamps],
  );

  const collections = useMemo(() => getCollectionSummaries(items), [items]);

  const trackerStats = remoteStats ?? localStats;

  const value: RecallContextValue = {
    ready,
    items,
    conflicts,
    user,
    syncStatus,
    schedulerKind,
    lastBackupAt,
    dueItems,
    collections,
    trackerStats,
    upgradeMinProtocol,
    recoveryError,
    pendingSignOutConfirm,
    conflictDialogOpen,
    setConflictDialogOpen,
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
    signIn,
    signUp,
    requestSignOut,
    confirmDiscardSignOut,
    cancelSignOut,
    exportVault,
    exportRescueBackup,
    resetLocalCache,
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
