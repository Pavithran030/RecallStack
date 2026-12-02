# RecallStack Architecture

RecallStack is an offline-first, cross-platform note-taking, checklist, and spaced recall application (Web PWA + Capacitor Android) backed by a serverless Hono API on Vercel and Neon Serverless Postgres.

## System Topology

```text
+-------------------------------------------------------------------------+
| Unified App (apps/app) - React 19 + Material UI v9 + Vite 8 + Workbox  |
|  +-- Web Browser PWA -> IndexedDB (outbox/conflicts/meta) + Cookies     |
|  +-- Android APK     -> SQLCipher FastSQL + Keystore Bearer + FLAG_SEC  |
+------------------------------------+------------------------------------+
                                     | Sync v2 (Push batch -> Pull cursor)
                                     v
+-------------------------------------------------------------------------+
| Hono Serverless API (apps/api -> api/index.mjs on Vercel Functions)    |
|  +-- Better Auth (Invite-Only Signup + Origin CSRF + Bearer)            |
|  +-- Postgres Rate Limiter + Sync Protocol Guard (426) + /api/log       |
|  +-- Async waitUntil() -> Secret Scan -> Daily Budget -> Gemini Embeds  |
+------------------------------------+------------------------------------+
                                     | @neondatabase/serverless (HTTP)
                                     v
+-------------------------------------------------------------------------+
| Neon Serverless Postgres (packages/db)                                  |
|  +-- Auth tables + Rate Limits + Client Errors (pruned > 7 days)        |
|  +-- Notes/Cards table (halfvec(768), weighted tsvector, collections, pins, tombstones) |
+-------------------------------------------------------------------------+
```

## Core Boundaries

1. **Platform Isolation (`apps/app/src/platform/`)**:
   All `@capacitor/*` and `@capgo/*` imports are isolated behind `PlatformCapabilities` and enforced by ESLint `no-restricted-imports`.
2. **Local-First Persistence & Sync v2 (`apps/app/src/data/`)**:
   Screens read strictly from `LocalStore` (`IndexedDbLocalStore` on Web, `SqliteLocalStore` over encrypted SQLCipher on Android). Writes enqueue coalesced `OutboxMutation` records (`create`, `update`, `delete`, `review`) and push in batches before incremental pull (`overlap=5s` cursor + wiped tombstones). Conflicts trigger deterministic 3-way field auto-merge or the interactive `ConflictResolverDialog`.
3. **Security & AI Guardrails (`apps/api/src/`)**:
   - Invite-only signup unless `ALLOW_PUBLIC_SIGNUP=true` or `pnpm admin:create-user` is used.
   - `Origin` CSRF validation on cookie mutations; hardware Keystore Bearer tokens on Android.
   - Secret regex scanning (`scanForSecrets`) and `private: true` isolation prevent credentials from reaching Gemini.
   - Content-hash guarding (`embedding_content_hash`) prevents stale async embedding jobs from overwriting newer item edits.

## Related Decisions

- [ADR 001 — Client-Generated UUIDv7 Identifiers](adr/001-client-uuidv7.md)
- [ADR 002 — Material UI v9 Design System](adr/002-mui-v9.md)
- [ADR 003 — Sync v2 Incremental Pull with Tombstones](adr/003-sync-v2-pull-tombstones.md)
- [ADR 004 — Partial HNSW Index & Hybrid RRF Search](adr/004-hnsw-partial-scan.md)
- [ADR 005 — Dual SM-2 & Optional FSRS-6 Scheduler](adr/005-fsrs-optional-scheduler.md)
