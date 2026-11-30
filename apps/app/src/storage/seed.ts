import type { RecallItem } from '@recallstack/shared';

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

function hoursAgoIso(hours: number): string {
  return new Date(Date.now() - hours * 3_600_000).toISOString();
}

/**
 * Curated initial developer vault items shown in standalone Local Vault mode before cloud sign-in.
 */
export function buildInitialSeedItems(): RecallItem[] {
  return [
    {
      id: 'local-seed-git-soft-reset',
      userId: 'local',
      clientId: 'seed-1',
      type: 'hint',
      title: 'Undo last commit without losing staged changes',
      content: 'Moves HEAD back one commit while keeping index staged changes intact.',
      codeSnippet: 'git reset --soft HEAD~1',
      language: 'bash',
      tags: ['git', 'cli'],
      masteryLevel: 'practicing',
      easinessFactor: 2.5,
      interval: 1,
      repetitions: 1,
      nextReviewAt: hoursAgoIso(3),
      lastReviewedAt: daysAgoIso(2),
      embeddingStatus: 'ready',
      embeddingError: null,
      version: 1,
      deletedAt: null,
      createdAt: daysAgoIso(12),
      updatedAt: daysAgoIso(2),
    },
    {
      id: 'local-seed-neon-halfvec',
      userId: 'local',
      clientId: 'seed-2',
      type: 'note',
      title: 'pgvector halfvec(768) for compact HNSW indexes',
      content:
        'Using `halfvec(768)` cuts vector and HNSW index footprint roughly in half vs float32 `vector(768)`. Combine with a partial index `WHERE embedding IS NOT NULL AND deleted_at IS NULL` so soft-deleted rows never bloat vector memory.',
      codeSnippet:
        'CREATE INDEX items_hnsw_idx ON items USING hnsw (embedding halfvec_cosine_ops) WHERE embedding IS NOT NULL AND deleted_at IS NULL;',
      language: 'sql',
      tags: ['postgres', 'neon', 'pgvector'],
      masteryLevel: 'confident',
      easinessFactor: 2.6,
      interval: 15,
      repetitions: 3,
      nextReviewAt: daysAgoIso(-10),
      lastReviewedAt: daysAgoIso(1),
      embeddingStatus: 'ready',
      embeddingError: null,
      version: 1,
      deletedAt: null,
      createdAt: daysAgoIso(20),
      updatedAt: daysAgoIso(1),
    },
    {
      id: 'local-seed-k8s-port-forward',
      userId: 'local',
      clientId: 'seed-3',
      type: 'hint',
      title: 'Forward local port straight to a cluster service',
      content: 'Useful for inspecting internal Postgres/Redis services without opening Ingress.',
      codeSnippet: 'kubectl -n staging port-forward svc/postgres-rw 5432:5432',
      language: 'bash',
      tags: ['kubernetes', 'postgres'],
      masteryLevel: 'new',
      easinessFactor: 2.5,
      interval: 0,
      repetitions: 0,
      nextReviewAt: daysAgoIso(34),
      lastReviewedAt: daysAgoIso(34),
      embeddingStatus: 'ready',
      embeddingError: null,
      version: 1,
      deletedAt: null,
      createdAt: daysAgoIso(38),
      updatedAt: daysAgoIso(34),
    },
    {
      id: 'local-seed-gsap-context',
      userId: 'local',
      clientId: 'seed-4',
      type: 'note',
      title: 'Always scope and revert GSAP inside React via useGSAP()',
      content:
        'Unscoped GSAP tweens in React 19 StrictMode leak orphaned inline transforms across remounts. Always pass `{ scope: containerRef }` to `useGSAP()` and wrap pointer handlers with `contextSafe(...)`.',
      codeSnippet:
        "useGSAP((_ctx, contextSafe) => {\n  gsap.from('.card', { opacity: 0, y: 8, duration: 0.14, ease: 'power2.out' });\n}, { scope: containerRef });",
      language: 'typescript',
      tags: ['react', 'gsap'],
      masteryLevel: 'practicing',
      easinessFactor: 2.4,
      interval: 2,
      repetitions: 2,
      nextReviewAt: hoursAgoIso(1),
      lastReviewedAt: daysAgoIso(3),
      embeddingStatus: 'ready',
      embeddingError: null,
      version: 1,
      deletedAt: null,
      createdAt: daysAgoIso(9),
      updatedAt: daysAgoIso(3),
    },
  ];
}
