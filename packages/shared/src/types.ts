export type ItemType = 'hint' | 'note';

export type ItemTemplate =
  | 'blank'
  | 'study-card'
  | 'book-highlight'
  | 'meeting-note'
  | 'checklist'
  | 'reference';

export type MasteryLevel = 'new' | 'practicing' | 'relearning' | 'confident';

export type EmbeddingStatus = 'pending' | 'ready' | 'failed';

export type ReviewQuality = 1 | 3 | 5;

export type SchedulerKind = 'sm2' | 'fsrs';

export type SearchMatchReason = 'semantic' | 'keyword' | 'tag' | 'hybrid' | 'local';

export type ItemSyncState = 'synced' | 'pending' | 'conflict';

export interface RecallItem {
  id: string;
  userId: string;
  clientId?: string | null;
  type: ItemType;
  title: string;
  content: string;
  codeSnippet?: string | null;
  language?: string | null;
  tags: string[];
  pinned: boolean;
  collection?: string | null;
  template?: ItemTemplate | null;
  private: boolean;
  masteryLevel: MasteryLevel;
  easinessFactor: number;
  interval: number;
  repetitions: number;
  nextReviewAt: string;
  lastReviewedAt?: string | null;
  embeddingStatus: EmbeddingStatus;
  embeddingError?: string | null;
  embeddingModel?: string | null;
  version: number;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  syncState?: ItemSyncState;
}

export interface SearchResultItem extends RecallItem {
  score: number;
  matchReason: SearchMatchReason;
}

export interface ReviewLogEntry {
  id: string;
  itemId: string;
  userId: string;
  idempotencyKey: string;
  quality: ReviewQuality;
  previousMastery: MasteryLevel;
  newMastery: MasteryLevel;
  previousInterval: number;
  newInterval: number;
  reviewedAt: string;
}

export interface HeatmapDay {
  date: string;
  count: number;
}

export interface MasteryBreakdown {
  new: number;
  practicing: number;
  relearning: number;
  confident: number;
  total: number;
}

export interface TrackerStats {
  currentStreak: number;
  longestStreak: number;
  dueTodayCount: number;
  totalReviews: number;
  mastery: MasteryBreakdown;
  heatmap: HeatmapDay[];
  overdueItems: RecallItem[];
}

export interface CreateItemInput {
  id?: string;
  type: ItemType;
  title: string;
  content: string;
  codeSnippet?: string | null;
  language?: string | null;
  tags?: string[];
  pinned?: boolean;
  collection?: string | null;
  template?: ItemTemplate | null;
  private?: boolean;
  clientId?: string | null;
}

export interface UpdateItemInput {
  type?: ItemType;
  title?: string;
  content?: string;
  codeSnippet?: string | null;
  language?: string | null;
  tags?: string[];
  pinned?: boolean;
  collection?: string | null;
  template?: ItemTemplate | null;
  private?: boolean;
  expectedVersion: number;
}

export interface SubmitReviewInput {
  quality: ReviewQuality;
  idempotencyKey: string;
  reviewedAt?: string;
}

export type OutboxMutationKind = 'create' | 'update' | 'delete' | 'review';

export interface OutboxMutation {
  id: string;
  entityId: string;
  kind: OutboxMutationKind;
  baseVersion?: number;
  baseFields?: Partial<RecallItem>;
  payload: Record<string, unknown>;
  attempts: number;
  createdAt: string;
  nextRetryAt: string;
  lastError?: string;
}

export type SyncPushMutation =
  | { mutationId: string; kind: 'create'; item: CreateItemInput & { id: string } }
  | {
      mutationId: string;
      kind: 'update';
      id: string;
      baseVersion: number;
      patch: Omit<UpdateItemInput, 'expectedVersion'>;
    }
  | { mutationId: string; kind: 'delete'; id: string; baseVersion: number }
  | { mutationId: string; kind: 'review'; id: string; quality: ReviewQuality; reviewedAt: string };

export type SyncPushResult =
  | { mutationId: string; status: 'ok'; item?: RecallItem; deleted?: boolean }
  | { mutationId: string; status: 'conflict'; server: RecallItem }
  | { mutationId: string; status: 'rejected'; code: string; message?: string };

export interface SyncPullChange {
  item: RecallItem;
  deleted: boolean;
}

export interface SyncPullResponse {
  changes: SyncPullChange[];
  nextCursor: string;
  hasMore: boolean;
}

export interface LocalConflictRecord {
  itemId: string;
  mine: Partial<RecallItem>;
  server: RecallItem;
  baseFields: Partial<RecallItem>;
  serverDeleted: boolean;
  createdAt: string;
}

export type SyncState = 'idle' | 'syncing' | 'offline' | 'error' | 'upgrade_required';

export interface SyncStatus {
  state: SyncState;
  pendingCount: number;
  conflictCount: number;
  lastSyncedAt?: string | null;
  lastError?: string | null;
}
