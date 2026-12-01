# ADR 003 — Sync v2 Incremental Pull with Tombstones & 3-Way Merge

- **Status**: Accepted
- **Date**: 2026-12-01

## Context

Polling `GET /api/items` on every sync re-downloaded the entire vault, failed to propagate deletes cleanly across devices, and risked overwriting newer concurrent edits silently.

## Decision

Implemented bidirectional Sync v2 (`POST /api/sync/push` + `GET /api/sync/pull`):
1. Soft deletes wipe item text/vectors while keeping lightweight tombstones (`deleted_at IS NOT NULL`) queryable by incremental `(updated_at, id)` cursors.
2. Pull requests accept an `overlap` window (`5s`) and reject corrupted cursors with `410 CURSOR_INVALID`, prompting a clean full resync.
3. Optimistic `expectedVersion` (`baseVersion`) mismatches return `409 VERSION_CONFLICT` with the authoritative server record; client runs `autoMergeMutation` (3-way field merge + tag set-union) or opens `ConflictResolverDialog`.

## Consequences

- Multi-device deletes converge reliably and bandwidth stays proportional to recent changes.
- Pending local items and unresolved conflicts remain protected from accidental pull overwrites.
