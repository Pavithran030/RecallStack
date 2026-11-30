import {
  createOrGetIdempotentItem,
  getItemByIdForUser,
  getRelatedItems,
  getTrackerStats,
  hybridSearchItems,
  listDueReviewItems,
  listItemsForUser,
  pingDatabase,
  softDeleteItemForUser,
  submitReviewTx,
  updateItemEmbedding,
  updateItemForUser,
  type RecallDb,
} from '@recallstack/db';
import type {
  CreateItemInput,
  RecallItem,
  ReviewQuality,
  SearchResultItem,
  TrackerStats,
  UpdateItemInput,
} from '@recallstack/shared';

export interface RecallRepository {
  ping(): Promise<boolean>;
  listItems(params: {
    userId: string;
    type?: 'hint' | 'note';
    tag?: string;
    staleOnly?: boolean;
    limit?: number;
    offset?: number;
  }): Promise<RecallItem[]>;
  getItemById(userId: string, itemId: string): Promise<RecallItem | null>;
  createItem(userId: string, input: CreateItemInput): Promise<{ item: RecallItem; created: boolean }>;
  updateItem(
    userId: string,
    itemId: string,
    input: UpdateItemInput,
  ): Promise<{ status: 'ok'; item: RecallItem } | { status: 'not_found' } | { status: 'conflict' }>;
  softDeleteItem(userId: string, itemId: string): Promise<boolean>;
  updateEmbedding(
    userId: string,
    itemId: string,
    result: { status: 'ready'; embedding: readonly number[] } | { status: 'failed'; error: string },
  ): Promise<void>;
  getRelated(params: { userId: string; itemId: string; limit?: number }): Promise<RecallItem[]>;
  hybridSearch(params: {
    userId: string;
    query: string;
    queryEmbedding?: readonly number[] | null;
    tag?: string;
    limit?: number;
    offset?: number;
  }): Promise<SearchResultItem[]>;
  listDueReviews(userId: string, limit?: number): Promise<RecallItem[]>;
  submitReview(params: {
    userId: string;
    itemId: string;
    quality: ReviewQuality;
    idempotencyKey: string;
  }): Promise<RecallItem | null>;
  getTrackerStats(params: { userId: string; timezone?: string }): Promise<TrackerStats>;
}

/**
 * Production PostgreSQL / Neon repository implementation wrapping @recallstack/db queries.
 */
export function createPostgresRepository(db: RecallDb): RecallRepository {
  return {
    ping: () => pingDatabase(db),
    listItems: (params) => listItemsForUser(db, params),
    getItemById: (userId, itemId) => getItemByIdForUser(db, userId, itemId),
    createItem: (userId, input) => createOrGetIdempotentItem(db, userId, input),
    updateItem: (userId, itemId, input) => updateItemForUser(db, userId, itemId, input),
    softDeleteItem: (userId, itemId) => softDeleteItemForUser(db, userId, itemId),
    updateEmbedding: (userId, itemId, result) => updateItemEmbedding(db, userId, itemId, result),
    getRelated: (params) => getRelatedItems(db, params),
    hybridSearch: (params) => hybridSearchItems(db, params),
    listDueReviews: (userId, limit) => listDueReviewItems(db, userId, limit),
    submitReview: (params) => submitReviewTx(db, params),
    getTrackerStats: (params) => getTrackerStats(db, params),
  };
}
