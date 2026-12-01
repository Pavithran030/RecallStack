# ADR 001 — Client-Generated UUIDv7 Identifiers

- **Status**: Accepted
- **Date**: 2026-12-01

## Context

Creating items offline with temporary local IDs (`local-...`) caused fragile client-to-server ID swapping during sync, breaking queued updates, reviews, and deep links across tabs.

## Decision

Both Web and Android clients generate RFC 9562-compliant **UUIDv7** primary keys (`uuidv7()` in `packages/shared/src/id.ts`) directly on local creation. The server validates UUID format and inserts the row under the client-assigned `id`. Cross-tenant ID reuse throws a generic `ID_UNAVAILABLE` collision without revealing existence.

## Consequences

- Local URLs (`/item/:id`), queued mutations, and reviews never need ID rewriting after cloud push.
- Existing legacy v1 string IDs migrate cleanly to UUIDv7 once in local schema migration v2.
