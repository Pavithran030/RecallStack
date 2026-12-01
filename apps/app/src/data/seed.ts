import { uuidv7, type RecallItem } from '@recallstack/shared';

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

function hoursAgoIso(hours: number): string {
  return new Date(Date.now() - hours * 3_600_000).toISOString();
}

/**
 * Curated initial developer vault cards for local guest preview (client UUIDv7 compliant).
 */
export function buildInitialSeedItems(): RecallItem[] {
  return [
    {
      id: uuidv7(),
      userId: 'local',
      clientId: 'seed-git-soft-reset',
      type: 'hint',
      title: 'Undo last commit without losing staged changes',
      content: 'Moves HEAD back one commit while keeping index staged changes intact.',
      codeSnippet: 'git reset --soft HEAD~1',
      language: 'bash',
      tags: ['git', 'cli'],
      private: false,
      masteryLevel: 'practicing',
      easinessFactor: 2.5,
      interval: 1,
      repetitions: 1,
      nextReviewAt: hoursAgoIso(3),
      lastReviewedAt: daysAgoIso(2),
      embeddingStatus: 'ready',
      embeddingError: null,
      embeddingModel: null,
      version: 1,
      deletedAt: null,
      createdAt: daysAgoIso(12),
      updatedAt: daysAgoIso(2),
      syncState: 'synced',
    },
    {
      id: uuidv7(),
      userId: 'local',
      clientId: 'seed-pg-halfvec',
      type: 'note',
      title: 'pgvector halfvec(768) for compact HNSW indexes',
      content:
        'Using `halfvec(768)` cuts vector and HNSW index footprint roughly in half vs float32 `vector(768)`. Combine with a partial index `WHERE embedding IS NOT NULL AND deleted_at IS NULL` so soft-deleted rows never bloat vector memory.',
      codeSnippet:
        'CREATE INDEX items_hnsw_idx ON items USING hnsw (embedding halfvec_cosine_ops) WHERE embedding IS NOT NULL AND deleted_at IS NULL;',
      language: 'sql',
      tags: ['postgres', 'neon', 'pgvector'],
      private: false,
      masteryLevel: 'confident',
      easinessFactor: 2.6,
      interval: 15,
      repetitions: 3,
      nextReviewAt: daysAgoIso(-10),
      lastReviewedAt: daysAgoIso(1),
      embeddingStatus: 'ready',
      embeddingError: null,
      embeddingModel: null,
      version: 1,
      deletedAt: null,
      createdAt: daysAgoIso(20),
      updatedAt: daysAgoIso(1),
      syncState: 'synced',
    },
    {
      id: uuidv7(),
      userId: 'local',
      clientId: 'seed-k8s-port-forward',
      type: 'hint',
      title: 'Forward local port straight to a cluster service',
      content: 'Useful for inspecting internal Postgres/Redis services without opening Ingress.',
      codeSnippet: 'kubectl -n staging port-forward svc/postgres-rw 5432:5432',
      language: 'bash',
      tags: ['kubernetes', 'postgres'],
      private: false,
      masteryLevel: 'new',
      easinessFactor: 2.5,
      interval: 0,
      repetitions: 0,
      nextReviewAt: daysAgoIso(34),
      lastReviewedAt: daysAgoIso(34),
      embeddingStatus: 'ready',
      embeddingError: null,
      embeddingModel: null,
      version: 1,
      deletedAt: null,
      createdAt: daysAgoIso(38),
      updatedAt: daysAgoIso(34),
      syncState: 'synced',
    },
    {
      id: uuidv7(),
      userId: 'local',
      clientId: 'seed-sqlite-wal',
      type: 'note',
      title: 'Enable SQLCipher WAL mode for mobile offline reads',
      content:
        'Opening SQLite in Write-Ahead Logging mode prevents reader-writer stalls when background sync commits alongside instant UI search.',
      codeSnippet: 'PRAGMA journal_mode = WAL;\nPRAGMA synchronous = NORMAL;',
      language: 'sql',
      tags: ['sqlite', 'android'],
      private: false,
      masteryLevel: 'practicing',
      easinessFactor: 2.4,
      interval: 2,
      repetitions: 2,
      nextReviewAt: hoursAgoIso(1),
      lastReviewedAt: daysAgoIso(3),
      embeddingStatus: 'ready',
      embeddingError: null,
      embeddingModel: null,
      version: 1,
      deletedAt: null,
      createdAt: daysAgoIso(9),
      updatedAt: daysAgoIso(3),
      syncState: 'synced',
    },
  ];
}
