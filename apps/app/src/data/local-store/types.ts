import {
  isUuid,
  uuidv7,
  type LocalConflictRecord,
  type OutboxMutation,
  type RecallItem,
  type SyncPullChange,
} from '@recallstack/shared';

export const CURRENT_LOCAL_SCHEMA_VERSION = 4;

export class LocalDowngradeError extends Error {
  constructor(
    public readonly foundVersion: number,
    public readonly supportedVersion: number = CURRENT_LOCAL_SCHEMA_VERSION,
  ) {
    super(
      `Local data format v${foundVersion} is newer than this app supports (v${supportedVersion}). Refresh to load the newest version or download a rescue backup.`,
    );
    this.name = 'LocalDowngradeError';
  }
}

export interface LocalStore {
  init(): Promise<void>;
  getItems(includeDeleted?: boolean): Promise<RecallItem[]>;
  getItem(id: string): Promise<RecallItem | null>;
  upsertItem(item: RecallItem): Promise<void>;
  upsertItems(items: readonly RecallItem[]): Promise<void>;
  markDeleted(id: string, deletedAt?: string, version?: number): Promise<void>;
  removeItem(id: string): Promise<void>;
  applyPullChanges(
    changes: readonly SyncPullChange[],
    nextCursor: string,
    protectedIds?: ReadonlySet<string>,
  ): Promise<void>;
  getOutbox(): Promise<OutboxMutation[]>;
  enqueueOutbox(incoming: OutboxMutation): Promise<OutboxMutation[]>;
  saveOutbox(mutations: readonly OutboxMutation[]): Promise<void>;
  getConflicts(): Promise<LocalConflictRecord[]>;
  putConflict(conflict: LocalConflictRecord): Promise<void>;
  resolveConflict(itemId: string): Promise<void>;
  getMeta(key: string): Promise<string | null>;
  setMeta(key: string, value: string): Promise<void>;
  exportRecoverySnapshot(): Promise<string>;
  clearAll(): Promise<void>;
  close?(): Promise<void>;
}

/**
 * Shared JSON rescue snapshot exporter reused by IndexedDB and SQLite adapters (X-03).
 */
export async function buildRecoverySnapshotJson(
  store: Pick<LocalStore, 'getItems' | 'getOutbox' | 'getConflicts' | 'getMeta'>,
): Promise<string> {
  const [items, outbox, conflicts, schemaVersion, lastSyncCursor] = await Promise.all([
    store.getItems(true),
    store.getOutbox(),
    store.getConflicts(),
    store.getMeta('schemaVersion'),
    store.getMeta('lastSyncCursor'),
  ]);
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      schemaVersion: Number(schemaVersion ?? CURRENT_LOCAL_SCHEMA_VERSION),
      lastSyncCursor,
      items,
      outbox,
      conflicts,
    },
    null,
    2,
  );
}

/**
 * Coerce legacy v1-v3 local item rows into complete v4 RecallItem records without data loss.
 */
export function normalizeRecallItem(raw: Partial<RecallItem> & { id: string }): RecallItem {
  const now = new Date().toISOString();
  return {
    id: raw.id,
    userId: raw.userId ?? 'local',
    clientId: raw.clientId ?? null,
    type: raw.type === 'note' ? 'note' : 'hint',
    title: String(raw.title ?? ''),
    content: String(raw.content ?? ''),
    codeSnippet: raw.codeSnippet ?? null,
    language: raw.language ?? null,
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
    private: Boolean(raw.private ?? false),
    pinned: Boolean(raw.pinned ?? false),
    collection: raw.collection ? String(raw.collection) : null,
    template: raw.template ?? null,
    masteryLevel: raw.masteryLevel ?? 'new',
    easinessFactor: typeof raw.easinessFactor === 'number' ? raw.easinessFactor : 2.5,
    interval: typeof raw.interval === 'number' ? raw.interval : 0,
    repetitions: typeof raw.repetitions === 'number' ? raw.repetitions : 0,
    nextReviewAt: raw.nextReviewAt ?? now,
    lastReviewedAt: raw.lastReviewedAt ?? null,
    embeddingStatus: raw.embeddingStatus ?? 'pending',
    embeddingError: raw.embeddingError ?? null,
    embeddingModel: raw.embeddingModel ?? null,
    version: typeof raw.version === 'number' && raw.version >= 1 ? raw.version : 1,
    deletedAt: raw.deletedAt ?? null,
    createdAt: raw.createdAt ?? now,
    updatedAt: raw.updatedAt ?? now,
    syncState: raw.syncState ?? 'synced',
  };
}

/**
 * Shared v1->v2 data migration helper converting legacy string IDs to client UUIDv7s
 * and remapping queued outbox references consistently across IndexedDB and SQLite.
 */
export function convertLegacyIdsToUuidv7(
  items: readonly (Partial<RecallItem> & { id: string })[],
  outbox: readonly OutboxMutation[],
): {
  items: RecallItem[];
  outbox: OutboxMutation[];
  idMap: Map<string, string>;
} {
  const idMap = new Map<string, string>();
  const normalizedItems = items.map((raw) => {
    const normalized = normalizeRecallItem(raw);
    if (isUuid(normalized.id)) {
      return normalized;
    }
    const nextId = uuidv7();
    idMap.set(normalized.id, nextId);
    return {
      ...normalized,
      id: nextId,
      clientId: normalized.clientId ?? normalized.id,
    };
  });

  const remappedOutbox = outbox.map((mut) => {
    const mappedId = idMap.get(mut.entityId);
    if (!mappedId) return mut;
    const nextPayload = { ...mut.payload };
    if (nextPayload.id === mut.entityId) {
      nextPayload.id = mappedId;
    }
    return {
      ...mut,
      entityId: mappedId,
      payload: nextPayload,
    };
  });

  return { items: normalizedItems, outbox: remappedOutbox, idMap };
}
