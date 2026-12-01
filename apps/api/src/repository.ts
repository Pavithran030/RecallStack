import {
  checkAndIncrementRateLimit,
  createScopedRepository,
  pingDatabase,
  recordClientError,
  type RecallDb,
} from '@recallstack/db';
import type { RateLimitChecker } from './rate-limit.js';

export type ScopedRecallRepository = ReturnType<typeof createScopedRepository>;

export interface RecallDataAccess {
  ping(): Promise<boolean>;
  checkRateLimit: RateLimitChecker;
  logClientError(entry: {
    userId?: string | null;
    route: string;
    message: string;
    stack?: string;
    clientVersion?: string;
  }): Promise<void>;
  scoped(userId: string): ScopedRecallRepository;
}

/**
 * Production Postgres / Neon data access implementation enforcing userId scoping (SEC-08).
 */
export function createPostgresDataAccess(db: RecallDb): RecallDataAccess {
  return {
    ping: () => pingDatabase(db),
    checkRateLimit: (params) => checkAndIncrementRateLimit(db, params),
    logClientError: (entry) => recordClientError(db, entry),
    scoped: (userId) => createScopedRepository(db, userId),
  };
}
