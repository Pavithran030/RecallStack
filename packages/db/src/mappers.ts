import type { RecallItem } from '@recallstack/shared';
import type { items } from './schema.js';

export type ItemRow = typeof items.$inferSelect;

/**
 * Strip heavy internal columns (embedding vector, search_vector, content_hash) and map to API DTO.
 */
export function toRecallItem(
  row: Omit<ItemRow, 'embedding' | 'searchVector' | 'embeddingContentHash'> | Record<string, unknown>,
): RecallItem {
  const r = row as Record<string, unknown>;
  const toIso = (val: unknown, fallback?: string): string => {
    if (val instanceof Date) return val.toISOString();
    if (typeof val === 'string' && val.length > 0) return new Date(val).toISOString();
    return fallback ?? new Date().toISOString();
  };
  const toNullableIso = (val: unknown): string | null => {
    if (val == null) return null;
    if (val instanceof Date) return val.toISOString();
    if (typeof val === 'string' && val.length > 0) return new Date(val).toISOString();
    return null;
  };

  return {
    id: String(r.id),
    userId: String(r.userId ?? r.user_id),
    clientId: (r.clientId ?? r.client_id ?? null) as string | null,
    type: (r.type as 'hint' | 'note') ?? 'hint',
    title: String(r.title ?? ''),
    content: String(r.content ?? ''),
    codeSnippet: (r.codeSnippet ?? r.code_snippet ?? null) as string | null,
    language: (r.language ?? null) as string | null,
    tags: Array.isArray(r.tags) ? r.tags.map(String) : [],
    pinned: Boolean(r.pinned ?? false),
    collection: (r.collection ?? null) as string | null,
    template: (r.template ?? null) as RecallItem['template'],
    private: Boolean(r.private ?? false),
    masteryLevel: ((r.masteryLevel ?? r.mastery_level) as RecallItem['masteryLevel']) ?? 'new',
    easinessFactor: Number(r.easinessFactor ?? r.easiness_factor ?? 2.5),
    interval: Number(r.interval ?? 0),
    repetitions: Number(r.repetitions ?? 0),
    nextReviewAt: toIso(r.nextReviewAt ?? r.next_review_at),
    lastReviewedAt: toNullableIso(r.lastReviewedAt ?? r.last_reviewed_at),
    embeddingStatus:
      ((r.embeddingStatus ?? r.embedding_status) as RecallItem['embeddingStatus']) ?? 'pending',
    embeddingError: (r.embeddingError ?? r.embedding_error ?? null) as string | null,
    embeddingModel: (r.embeddingModel ?? r.embedding_model ?? null) as string | null,
    version: Number(r.version ?? 1),
    deletedAt: toNullableIso(r.deletedAt ?? r.deleted_at),
    createdAt: toIso(r.createdAt ?? r.created_at),
    updatedAt: toIso(r.updatedAt ?? r.updated_at),
  };
}
