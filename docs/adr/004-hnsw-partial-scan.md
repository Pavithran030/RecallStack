# ADR 004 — Partial HNSW Index & Hybrid RRF Search

- **Status**: Accepted
- **Date**: 2026-12-01

## Context

Full float32 `vector(768)` indexes consume unnecessary storage and memory on Neon Free, and deleted or private items must never leak or bloat HNSW graphs.

## Decision

Stored normalized 768-dimensional Gemini embeddings as `halfvec(768)` behind a partial HNSW index (`WHERE embedding IS NOT NULL AND deleted_at IS NULL AND private = false`), combined with weighted `'english'` + `'simple'` full-text search and `pg_trgm` trigram similarity via Reciprocal Rank Fusion (`k = 60`).

## Consequences

- Roughly 50% vector storage savings on Neon Postgres.
- Graceful automatic fallback to keyword + trigram search (`semanticDegraded: true`) when `GEMINI_API_KEY` is omitted, quota-limited, or temporarily unavailable.
- Private items (`private: true`) and items flagged by `scanForSecrets` remain 100% excluded from vector storage.
