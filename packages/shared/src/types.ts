export type ItemType = 'hint' | 'note';

export type MasteryLevel = 'new' | 'practicing' | 'confident';

export type EmbeddingStatus = 'pending' | 'ready' | 'failed';

export type ReviewQuality = 1 | 3 | 5;

export type SearchMatchReason = 'semantic' | 'keyword' | 'tag' | 'hybrid' | 'local';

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
  masteryLevel: MasteryLevel;
  easinessFactor: number;
  interval: number;
  repetitions: number;
  nextReviewAt: string;
  lastReviewedAt?: string | null;
  embeddingStatus: EmbeddingStatus;
  embeddingError?: string | null;
  version: number;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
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
  staleItems: RecallItem[];
}

export interface CreateItemInput {
  type: ItemType;
  title: string;
  content: string;
  codeSnippet?: string | null;
  language?: string | null;
  tags?: string[];
  clientId?: string | null;
}

export interface UpdateItemInput {
  title?: string;
  content?: string;
  codeSnippet?: string | null;
  language?: string | null;
  tags?: string[];
  type?: ItemType;
  expectedVersion?: number;
}

export interface SubmitReviewInput {
  quality: ReviewQuality;
  idempotencyKey: string;
}

export type OutboxMutationKind = 'create_item' | 'update_item' | 'delete_item' | 'submit_review';

export interface OutboxMutation {
  id: string;
  entityId: string;
  kind: OutboxMutationKind;
  payload: Record<string, unknown>;
  attempts: number;
  createdAt: string;
  nextRetryAt: string;
  lastError?: string;
}

export type SyncState = 'idle' | 'syncing' | 'offline' | 'error';

export interface SyncStatus {
  state: SyncState;
  pendingCount: number;
  lastSyncedAt?: string | null;
  lastError?: string | null;
}
