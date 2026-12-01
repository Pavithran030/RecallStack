import { createHash } from 'node:crypto';
import { GoogleGenAI } from '@google/genai';

export type EmbeddingTaskType = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';

export interface Embedder {
  readonly model: string;
  embedText(text: string, taskType?: EmbeddingTaskType, title?: string): Promise<number[] | null>;
}

export const EMBEDDING_MODEL = 'gemini-embedding-001';
const EMBEDDING_DIMENSIONS = 768;
const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 256;
const MAX_INPUT_CHARS = 8000;

interface CacheEntry {
  vector: number[];
  expiresAt: number;
}

/**
 * L2-normalize reduced-dimension Gemini vectors so cosine similarity stays unit-scaled (E-01).
 */
export function l2Normalize(values: readonly number[]): number[] {
  let sumSquares = 0;
  for (const v of values) sumSquares += v * v;
  const norm = Math.sqrt(sumSquares);
  if (!Number.isFinite(norm) || norm === 0) return values.map(() => 0);
  return values.map((v) => v / norm);
}

/**
 * Deterministic SHA-256 fingerprint guarding async embedding writes against stale PATCH races (E-03).
 */
export function computeContentHash(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

/**
 * Format an item's fields into token-bounded input text (~2,048 tokens) for embedding (E-05).
 */
export function buildItemEmbeddingText(item: {
  title: string;
  content: string;
  codeSnippet?: string | null;
  tags: readonly string[];
}): string {
  const parts = [
    item.title,
    item.tags.length > 0 ? `Tags: ${item.tags.join(', ')}` : '',
    item.content,
    item.codeSnippet ? `Code:\n${item.codeSnippet}` : '',
  ].filter(Boolean);

  return parts.join('\n\n').slice(0, MAX_INPUT_CHARS);
}

/**
 * Gemini 768-dim embedding generator with task_type, L2 normalization, and TTL LRU cache.
 */
export function createGeminiEmbedder(apiKey?: string): Embedder {
  const cache = new Map<string, CacheEntry>();
  const client = apiKey ? new GoogleGenAI({ apiKey }) : null;

  return {
    model: EMBEDDING_MODEL,
    async embedText(
      rawText: string,
      taskType: EmbeddingTaskType = 'RETRIEVAL_QUERY',
      title?: string,
    ): Promise<number[] | null> {
      const text = rawText.trim().slice(0, MAX_INPUT_CHARS);
      if (!client || !text) return null;

      const cacheKey = `${taskType}:${text.toLowerCase()}`;
      const now = Date.now();
      const cached = cache.get(cacheKey);
      if (cached && cached.expiresAt > now) {
        cache.delete(cacheKey);
        cache.set(cacheKey, cached);
        return cached.vector;
      }

      const response = await client.models.embedContent({
        model: EMBEDDING_MODEL,
        contents: text,
        config: {
          outputDimensionality: EMBEDDING_DIMENSIONS,
          taskType,
          ...(taskType === 'RETRIEVAL_DOCUMENT' && title ? { title: title.slice(0, 200) } : {}),
        },
      });

      const rawValues = response.embeddings?.[0]?.values;
      if (!Array.isArray(rawValues) || rawValues.length !== EMBEDDING_DIMENSIONS) {
        return null;
      }

      const normalized = l2Normalize(rawValues);
      if (cache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey !== undefined) cache.delete(oldestKey);
      }
      cache.set(cacheKey, { vector: normalized, expiresAt: now + CACHE_TTL_MS });
      return normalized;
    },
  };
}
