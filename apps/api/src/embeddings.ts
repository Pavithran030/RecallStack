import { GoogleGenAI } from '@google/genai';

export interface Embedder {
  embedText(text: string): Promise<number[] | null>;
}

const EMBEDDING_MODEL = 'gemini-embedding-001';
const EMBEDDING_DIMENSIONS = 768;
const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 256;

interface CacheEntry {
  vector: number[];
  expiresAt: number;
}

/**
 * Format an item's fields into bounded input text for semantic embedding.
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

  return parts.join('\n\n').slice(0, 6000);
}

/**
 * Create a Gemini 768-dim embedding generator wrapped with an in-memory TTL LRU cache.
 * Returns null gracefully when API key is missing or on transient API failure so FTS search continues.
 */
export function createGeminiEmbedder(apiKey?: string): Embedder {
  const cache = new Map<string, CacheEntry>();
  const client = apiKey ? new GoogleGenAI({ apiKey }) : null;

  return {
    async embedText(rawText: string): Promise<number[] | null> {
      const text = rawText.trim();
      if (!client || !text) return null;

      const cacheKey = text.toLowerCase();
      const now = Date.now();
      const cached = cache.get(cacheKey);
      if (cached && cached.expiresAt > now) {
        // Refresh insertion order for LRU behavior
        cache.delete(cacheKey);
        cache.set(cacheKey, cached);
        return cached.vector;
      }

      const response = await client.models.embedContent({
        model: EMBEDDING_MODEL,
        contents: text,
        config: {
          outputDimensionality: EMBEDDING_DIMENSIONS,
        },
      });

      const values = response.embeddings?.[0]?.values;
      if (!Array.isArray(values) || values.length !== EMBEDDING_DIMENSIONS) {
        return null;
      }

      if (cache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey !== undefined) cache.delete(oldestKey);
      }
      cache.set(cacheKey, { vector: values, expiresAt: now + CACHE_TTL_MS });
      return values;
    },
  };
}
