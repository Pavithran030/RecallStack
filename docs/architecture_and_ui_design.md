# RecallStack — Complete Project Architecture, Flows & UI Design Specification

> **Document Scope**: Ground-truth technical reference reflecting the implemented codebase across `packages/shared`, `packages/db`, `apps/api`, `apps/app`, Capacitor Android native configuration, Vercel serverless routing, Neon Postgres provisioning, and GitHub Actions CI/CD.

---

## Table of Contents

1. [System Overview & Current Build Footprint](#1-system-overview--current-build-footprint)
2. [Monorepo Topology & Module Responsibilities](#2-monorepo-topology--module-responsibilities)
3. [Database Design & Entity Relationships](#3-database-design--entity-relationships)
4. [Core System & Data Flows](#4-core-system--data-flows)
5. [Backend API Specification](#5-backend-api-specification)
6. [UI Design System & Screen Specifications](#6-ui-design-system--screen-specifications)
7. [Android Native Hardening, Vercel Routing & CI/CD](#7-android-native-hardening-vercel-routing--cicd)
8. [Verification Coverage & Companion Docs](#8-verification-coverage--companion-docs)

---

## 1. System Overview & Current Build Footprint

**RecallStack** is a local-first, cross-platform (**Web SPA/PWA + Capacitor Android**) technical recall vault designed around five tightly coupled capabilities:

1. **3-Second Quick Hints**: Instant parsing of compact CLI/conceptual hints (`> hint git: undo commit keep staged -> git reset --soft HEAD~1 #cli`) with automatic tag extraction and immediate local persistence (`<50ms`).
2. **Deep Notes & Auto-Related Knowledge**: Structured Markdown editor/viewer paired with monospace syntax-highlighted code snippets and a **Top-5 Auto-Related Items** sidebar powered by 768-dimension semantic vector similarity (with tag-overlap fallback offline).
3. **Hybrid Search (FTS + Trigram + Vector RRF)**: Merges instant local cache search (`0ms` keystroke feedback) with PostgreSQL weighted full-text search, `pg_trgm` substring similarity, and `pgvector` cosine distance via Reciprocal Rank Fusion (`k = 60`).
4. **5-Minute Daily Refresh (SM-2)**: Spaced-repetition deck (`Space` to reveal; `1` Forgot, `2` Hard, `3` Fresh) backed by an atomic PL/pgSQL transaction (`submit_review_tx`) with idempotent replay keys.
5. **365-Day Learning-Curve Tracker**: Timezone-aware 365-day activity heatmap, current/longest streak tracking, mastery distribution (`new` → `practicing` → `confident`), and **30+ day dormant stale topic alerts**.

```mermaid
flowchart LR
  subgraph Clients["Unified Client (apps/app)"]
    Web["Web Browser (Vite React SPA/PWA)"]
    Android["Android App (Capacitor 8.6.3 WebView)"]
  end

  subgraph LocalPersistence["Local-First Persistence"]
    IDB["IndexedDB (idb)"]
    SQLite["SQLite WAL (@capgo/capacitor-fast-sql)"]
    Keystore["Android Keystore (@capgo/capacitor-native-biometric)"]
  end

  subgraph EdgeAndApi["Vercel Hosting (vercel.json)"]
    CDN["Static Assets (apps/app/dist)"]
    Entry["Tracked Wrapper (api/index.mjs)"]
    Hono["Hono API + Better Auth (apps/api/dist/index.mjs)"]
    BG["Async Background Job (@vercel/functions waitUntil)"]
  end

  subgraph CloudServices["External Services"]
    Neon["Neon Serverless Postgres + pgvector + pg_trgm"]
    Gemini["Google Gemini API (gemini-embedding-001 768d)"]
  end

  Web --> IDB
  Web --> CDN
  Web -->|"HttpOnly Cookie (/api/*)"| Entry
  Android --> SQLite
  Android --> Keystore
  Android -->|"HTTPS Bearer Token"| Entry
  Entry --> Hono
  Hono -->|"@neondatabase/serverless HTTP"| Neon
  Hono --> BG
  BG -->|"768-dim Embedding"| Gemini
  BG -->|"halfvec(768) update"| Neon
```

---

## 2. Monorepo Topology & Module Responsibilities

| Workspace / Path | Package Name | Purpose & Key Modules |
| :--- | :--- | :--- |
| [packages/shared](../packages/shared) | `@recallstack/shared` | Pure zero-runtime-secret contracts: [types.ts](../packages/shared/src/types.ts), [sm2.ts](../packages/shared/src/sm2.ts), [hint-parser.ts](../packages/shared/src/hint-parser.ts), [validation.ts](../packages/shared/src/validation.ts), [sync.ts](../packages/shared/src/sync.ts) |
| [packages/db](../packages/db) | `@recallstack/db` | Drizzle schema ([schema.ts](../packages/db/src/schema.ts)), Neon HTTP client ([client.ts](../packages/db/src/client.ts)), DTO mapper ([mappers.ts](../packages/db/src/mappers.ts)), SQL queries ([queries.ts](../packages/db/src/queries.ts)), migrator ([migrate.ts](../packages/db/src/migrate.ts)), Drizzle DDL ([0000_great_lionheart.sql](../packages/db/drizzle/0000_great_lionheart.sql)), custom SQL ([0001_extensions_and_triggers.sql](../packages/db/sql/0001_extensions_and_triggers.sql), [0002_rpc_functions.sql](../packages/db/sql/0002_rpc_functions.sql)) |
| [apps/api](../apps/api) | `@recallstack/api` | Hono app factory ([app.ts](../apps/api/src/app.ts)), Better Auth config ([auth.ts](../apps/api/src/auth.ts)), Gemini LRU embedder ([embeddings.ts](../apps/api/src/embeddings.ts)), rate limiter ([rate-limit.ts](../apps/api/src/rate-limit.ts)), Postgres repo ([repository.ts](../apps/api/src/repository.ts)), shared bootstrap ([bootstrap.ts](../apps/api/src/bootstrap.ts)), entrypoints ([vercel.ts](../apps/api/src/vercel.ts), [dev.ts](../apps/api/src/dev.ts)) |
| [api/index.mjs](../api/index.mjs) | *(Vercel Entry)* | Tracked 8-line ESM proxy re-exporting `GET`, `POST`, `PATCH`, `DELETE`, `OPTIONS`, and `default` from `apps/api/dist/index.mjs` |
| [apps/app](../apps/app) | `@recallstack/app` | Unified React 19 + Tailwind CSS v4 + GSAP 3 + Capacitor 8.6.3 app (`src/pages/*`, `src/components/*`, `src/platform/*`, `src/storage/*`, `src/context/*`) and hardened native [android](../apps/app/android) project |
| [neon.ts](../neon.ts) | *(Neon Config)* | Declarative Neon setup (`auth: true`, auto-expiring `ttl: "7d"` non-default branch policy) linked via `.neon` to `org-super-bar-82973340` / `spring-bonus-15285990` / `production` |
| [vercel.json](../vercel.json) | *(Deploy Config)* | Builds `pnpm build:api && pnpm build:app`, publishes `apps/app/dist`, sets `maxDuration: 30` on `api/index.mjs`, rewrites `/api/*` and SPA routes, and applies `X-Content-Type-Options`, `X-Frame-Options`, and `Referrer-Policy` headers |
| [.github/workflows](../.github/workflows) | *(CI/CD)* | [ci.yml](../.github/workflows/ci.yml) (typecheck, Vitest, build, bundle check, Capsec) and [android-build.yml](../.github/workflows/android-build.yml) (Java 21 Gradle Debug + R8 Release APKs + `mapping.txt`) |

---

## 3. Database Design & Entity Relationships

Deployed on **Neon Serverless Postgres** (`@neondatabase/serverless` HTTP for queries; WebSocket `Pool` in `migrate.ts` for multi-statement DDL & custom PL/pgSQL deployment).

```mermaid
erDiagram
  USER {
    text id PK
    text name
    text email UK
    boolean email_verified
    text image
    timestamptz created_at
    timestamptz updated_at
  }

  SESSION {
    text id PK
    text token UK
    text user_id FK
    timestamptz expires_at
    text ip_address
    text user_agent
    timestamptz created_at
    timestamptz updated_at
  }

  ACCOUNT {
    text id PK
    text user_id FK
    text account_id
    text provider_id
    text password
    text access_token
    text refresh_token
    timestamptz created_at
    timestamptz updated_at
  }

  VERIFICATION {
    text id PK
    text identifier
    text value
    timestamptz expires_at
    timestamptz created_at
    timestamptz updated_at
  }

  ITEMS {
    uuid id PK
    text user_id FK
    text client_id
    text type "hint or note"
    text title
    text content
    text code_snippet
    text language
    text_array tags
    text mastery_level "new, practicing, confident"
    real easiness_factor
    integer interval
    integer repetitions
    timestamptz next_review_at
    timestamptz last_reviewed_at
    halfvec_768 embedding
    text embedding_status "pending, ready, failed"
    text embedding_error
    tsvector search_vector
    integer version
    timestamptz deleted_at
    timestamptz created_at
    timestamptz updated_at
  }

  REVIEW_LOGS {
    uuid id PK
    uuid item_id FK
    text user_id FK
    text idempotency_key
    integer quality "1, 3, or 5"
    text previous_mastery
    text new_mastery
    integer previous_interval
    integer new_interval
    timestamptz reviewed_at
  }

  USER ||--o{ SESSION : "owns sessions"
  USER ||--o{ ACCOUNT : "owns credentials"
  USER ||--o{ ITEMS : "owns vault entries"
  USER ||--o{ REVIEW_LOGS : "records reviews"
  ITEMS ||--o{ REVIEW_LOGS : "has review history"
```

### Indexing, Triggers & Stored Functions

| Database Object | Type | Exact Purpose |
| :--- | :--- | :--- |
| Extensions | `vector`, `pg_trgm` | Half-precision vector cosine search (`halfvec(768)`) + fuzzy title/code trigram matching |
| `items_user_client_id_uidx` | Partial `UNIQUE` B-Tree | `(user_id, client_id) WHERE client_id IS NOT NULL` — makes offline capture replay idempotent |
| `items_user_next_review_idx` | Partial B-Tree | `(user_id, next_review_at) WHERE deleted_at IS NULL` — accelerates daily due-queue fetch |
| `items_user_updated_idx` | Partial B-Tree | `(user_id, updated_at) WHERE deleted_at IS NULL` — accelerates recent Vault listing |
| `items_tags_gin_idx` | `GIN` | Array overlap/containment queries on `tags` (`@>`, `&&`) |
| `items_search_vector_gin_idx` | `GIN` | Fast full-text queries against weighted `search_vector` |
| `items_title_trgm_idx` | Partial `GIN` (`gin_trgm_ops`) | Trigram matching on active titles (`WHERE deleted_at IS NULL`) |
| `items_embedding_hnsw_idx` | Partial `HNSW` (`halfvec_cosine_ops`) | Compact vector search indexed strictly for non-deleted items with ready embeddings |
| `review_logs_user_idempotency_uidx` | `UNIQUE` B-Tree | `(user_id, idempotency_key)` — guarantees offline review retries never double-step intervals |
| `trg_items_search_vector_and_timestamp` | `BEFORE INSERT OR UPDATE` Trigger | Auto-updates `updated_at` and computes `search_vector`: Weight `A` (`english` + `simple` title), `B` (`simple` tags), `C` (`english` content), `D` (`simple` `code_snippet` to preserve flags like `--soft`) |
| `submit_review_tx(...)` | `PL/pgSQL` Function | Performs idempotency check, `SELECT ... FOR UPDATE`, SM-2 state transition, `review_logs` insert, and `items` update (`version + 1`) in one stateless HTTP round-trip |

> **Security Privacy Rule**: `toRecallItem()` in [packages/db/src/mappers.ts](../packages/db/src/mappers.ts) explicitly omits raw `embedding` floats and `search_vector` from every API payload, and all repository reads filter strictly by authenticated `userId`.

---

## 4. Core System & Data Flows

### 4.1 Local-First Quick Capture & Outbox Sync Flow

Because Neon Free suspends idle computes after 5 minutes (waking in ~300–500ms) and mobile devices operate intermittently offline, **all captures write locally first (`<50ms`)** and reconcile asynchronously via [sync-engine.ts](../apps/app/src/storage/sync-engine.ts).

```mermaid
sequenceDiagram
  actor User
  participant UI as "UI (Palette / Inline / Note Form)"
  participant Parser as "parseQuickCapture()"
  participant LocalDB as "LocalStore (IndexedDB / SQLite WAL)"
  participant Outbox as "Outbox Queue + Coalescer"
  participant API as "Hono POST /api/items"
  participant Gemini as "waitUntil() Gemini 768d"
  participant Neon as "Neon Postgres"

  User->>UI: Type > hint git - undo commit -> git reset --soft HEAD~1 #cli
  UI->>Parser: Extract type, title, codeSnippet, normalized tags
  Parser-->>UI: Live preview rendered immediately
  User->>UI: Press Enter / Tap Save
  UI->>LocalDB: Upsert item with id='local-<uuid>', clientId='cid-<uuid>' (<50ms)
  UI-->>User: Close modal + Toast ('Saved locally')

  alt Authenticated & Online
    UI->>Outbox: coalesceOutboxMutation(create_item)
    Outbox->>API: POST /api/items (Cookie or Bearer + clientId)
    API->>Neon: INSERT items (trigger computes search_vector)
    Neon-->>API: Committed row (PostgreSQL UUID)
    API->>Gemini: waitUntil(embedText(title+tags+content+code))
    API-->>Outbox: 201 Created item (non-blocking)
    Outbox->>LocalDB: Swap local-<uuid> -> Postgres UUID across items & remaining outbox
    Gemini-->>Neon: UPDATE embedding::halfvec(768), embedding_status='ready'
  else Offline or Backoff
    UI->>Outbox: Persist mutation in local_outbox
    Note over Outbox: Auto-flushes on online, Network change, or App resume with 1s..60s exponential backoff
  end
```

**Outbox Coalescing Rules (`coalesceOutboxMutation` in [sync.ts](../packages/shared/src/sync.ts))**:
- `create_item` followed offline by `update_item` → merges patches into the pending `create_item` payload.
- `create_item` followed offline by `delete_item` → removes both mutations completely with zero network traffic.
- `update_item` followed offline by `update_item` → merges into one latest `update_item` mutation.

---

### 4.2 Cross-Platform Authentication & Request Security Flow

```mermaid
flowchart TD
  Req["Incoming Request to /api/*"] --> CORS["CORS Middleware (Allow trustedOrigins + expose set-auth-token)"]
  CORS --> RouteCheck{"Public Route? (/api/health or /api/auth/*)"}

  RouteCheck -->|"Yes: /api/auth/*"| RLAuth["Rate Limit: 30 req / 60s"]
  RLAuth --> BetterAuth["Better Auth Handler (emailAndPassword + bearer plugin)"]
  BetterAuth -->|"Web Origin"| SetCookie["Set HttpOnly Session Cookie (useSecureCookies on HTTPS)"]
  BetterAuth -->|"Capacitor Android"| SetHeader["Return 'set-auth-token' Header -> Saved in Android Keystore"]

  RouteCheck -->|"No: Protected Route"| BearerCheck{"Has 'Authorization: Bearer' header?"}
  BearerCheck -->|"No (Cookie Auth)"| CSRF{"Is Mutating Method? (POST/PATCH/DELETE)"}
  CSRF -->|"Yes"| OriginValid{"Origin in trustedOrigins?"}
  OriginValid -->|"No"| Deny403["403 CSRF_ORIGIN_DENIED"]
  OriginValid -->|"Yes"| SessionCheck
  CSRF -->|"No (GET)"| SessionCheck
  BearerCheck -->|"Yes"| SessionCheck["getSession(headers)"]

  SessionCheck -->|"Invalid / Missing"| Deny401["401 UNAUTHORIZED"]
  SessionCheck -->|"Valid"| BindUser["Bind c.set('user', session.user) -> Handler Enforces user.id Scoping"]
```

---

### 4.3 Hybrid Search & Graceful Fallback Flow

```mermaid
flowchart LR
  Input["User Types in SearchPage"] --> LocalSearch["Instant Local Filter (<10ms): tags (+4), title (+3), code (+2.5), content (+1.5)"]
  Input -->|"Signed In & len >= 2 (180ms debounce)"| RemoteReq["GET /api/search?q=&tag=&limit=&offset="]

  RemoteReq --> RLSearch["Rate Limit: 60 req / 60s"]
  RLSearch --> CacheCheck{"In 256-entry / 15m Embedding Cache?"}
  CacheCheck -->|"Hit"| VecReady["768d Query Vector"]
  CacheCheck -->|"Miss"| CallGemini["Call gemini-embedding-001"]
  CallGemini -->|"Success"| VecReady
  CallGemini -->|"Missing Key / Error"| VecNull["queryEmbedding = null (semanticDegraded = true)"]

  VecReady --> RRFSQL["SQL CTE RRF (k=60): FTS(1.15) + Trigram(0.85) + halfvec Cosine(1.10)"]
  VecNull --> FallbackSQL["SQL CTE RRF (k=60): FTS(1.15) + Trigram(0.85) Only"]

  RRFSQL --> Merge["Merge Unsynced 'local-*' Matches Above Remote Results"]
  FallbackSQL --> Merge
  LocalSearch --> Display["Render Results with Source Badge (hybrid / semantic / keyword / tag / local)"]
  Merge --> Display
```

---

### 4.4 SM-2 Spaced Repetition State Machine & Stale Lifecycle

```mermaid
stateDiagram-v2
  [*] --> New : Item Created (ef=2.5, rep=0, interval=0)

  New --> Practicing : quality=3 (Hard, 1d) or quality=5 (Fresh, 1d)
  Practicing --> Practicing : Continue Recall (Rep 2 - 3d Hard / 6d Fresh; Rep 3+ - interval * ef)
  Practicing --> Confident : quality=5 (rep>=3 & interval>=6d) OR quality=3 (rep>=4 & interval>=14d)

  Confident --> Confident : quality=3 or 5 (interval scales up by ef)
  Confident --> New : quality=1 (Forgot -> rep=0, interval=1d, ef delta applied)
  Practicing --> New : quality=1 (Forgot -> rep=0, interval=1d, ef floor 1.3)

  note right of Confident
    Stale Alert Trigger:
    daysBetween(lastReviewedAt ?? createdAt) >= 30
    (Excludes soft-deleted items)
  end note
```

---

## 5. Backend API Specification

All routes live under `/api` via Hono ([app.ts](../apps/api/src/app.ts)) and validate parameters with UUID checks + Zod schemas from `@recallstack/shared`.

| Method & Path | Auth | Rate Limit | Validation / Params | Behavior & Error Codes |
| :--- | :--- | :--- | :--- | :--- |
| `GET /api/health` | Public | None | None | Pings Neon via `SELECT 1`; returns `{ status: 'ok', dbLatencyMs, timestamp }` (`200`) or `{ status: 'degraded' }` (`503`) |
| `GET/POST /api/auth/*` | Public / Better Auth | `30 / 60s` | Managed by `better-auth` | Handles `/sign-in/email`, `/sign-up/email`, `/sign-out`, `/get-session`, returning Bearer header on native |
| `GET /api/items` | Required | None | `?type=hint\|note&tag=&stale=true&limit=&offset=` | Lists active user items sorted by `updatedAt DESC` |
| `POST /api/items` | Required + Origin CSRF | None | `createItemSchema` (`title`, `content`, `type`, `codeSnippet`, `language`, `tags`, `clientId`) | Idempotent on `(userId, clientId)` (`201` created / `200` replay); dispatches `waitUntil` embedding |
| `GET /api/items/:id` | Required | None | UUID `:id` | Returns item (`200`), `400 INVALID_ID`, or `404 NOT_FOUND` (enforces ownership + `deletedAt IS NULL`) |
| `PATCH /api/items/:id` | Required + Origin CSRF | None | UUID `:id` + `updateItemSchema` (`expectedVersion?`) | Atomic version check (`409 VERSION_CONFLICT` if stale); resets `embedding_status='pending'` & triggers re-embed on text changes |
| `DELETE /api/items/:id` | Required + Origin CSRF | None | UUID `:id` | Soft-deletes (`deleted_at = NOW()`, `version + 1`) so HNSW partial index automatically drops vector |
| `GET /api/items/:id/related` | Required | None | UUID `:id` | Top-5 closest active items via `embedding <=> target.embedding`; falls back to tag overlap, then recent items |
| `GET /api/search` | Required | `60 / 60s` | `searchQuerySchema` (`q`, `tag`, `limit`, `offset`) | Hybrid FTS + Trigram + `halfvec` RRF search; returns `{ items, mode: 'hybrid' \| 'keyword_fallback', semanticDegraded }` |
| `GET /api/review/due` | Required | None | None | Up to 25 items where `next_review_at <= NOW()` ordered oldest-due first |
| `POST /api/review/:id` | Required + Origin CSRF | None | UUID `:id` + `submitReviewSchema` (`quality: 1\|3\|5`, `idempotencyKey`) | Calls atomic `submit_review_tx` PL/pgSQL RPC; safe under duplicate offline replay |
| `GET /api/tracker/stats` | Required | None | `?tz=<IANA timezone>` | Timezone-validated (`normalizeTimezone`, default `UTC`) 365-day heatmap, streaks, mastery counts, due count, and `staleItems` |
| `GET /api/export` | Required | None | `?format=json\|markdown` | Downloads portable vault backup with `Content-Disposition: attachment` header |

---

## 6. UI Design System & Screen Specifications

### 6.1 Aesthetic Rules & Design Tokens ([app.css](../apps/app/src/styles/app.css))

RecallStack adopts a sharp, flat **dark engineering workstation** aesthetic with high-contrast legibility and zero visual noise:

| Token | Hex / Value | Usage |
| :--- | :--- | :--- |
| `--color-canvas` | `#0A0A0A` | Primary viewport background, code block inset background |
| `--color-surface` | `#121212` | Cards, panels, editors, bottom sheets |
| `--color-elevated` | `#181818` | Active sidebar row, tags, toast banner, empty heatmap cell |
| `--color-hairline` | `#242424` | Crisp `1px` structural borders (zero ambient box-shadows) |
| `--color-accent` | `#FF512E` | Primary CTA buttons, Quick Hint terminal icon, active nav indicator bar, streak flame, due badge |
| `--color-accent-hover` | `#E04422` | Primary button hover & mobile FAB border |
| `--color-tech` | `#58A6FF` | Hashtag pills (`#git`), code block tokens, hyperlinks |
| `--color-ink` | `#F2F2F2` | Headings, active labels, body copy |
| `--color-ink-secondary` | `#A3A3A3` | Descriptions, metadata, inactive navigation items |
| `--color-ink-muted` | `#666666` | Timestamps, keyboard shortcut labels, placeholder text |
| `--color-confident` | `#22C55E` | `CONFIDENT` badge, *Fresh* review button, Neon Synced indicator |
| `--color-practicing` | `#F59E0B` | `PRACTICING` badge, *Hard* review button, Offline indicator |
| `--color-forgot` | `#EF4444` | `STALE 30d+` badge, *Forgot* review button, Delete actions |
| `--font-sans` | `Inter` (system fallback) | All UI typography, paired with `tabular-nums` for streaks, card counts, and mastery percentages |
| `--font-mono` | `JetBrains Mono` | `> hint` inputs, code blocks, tags, keybindings, sync pills |
| Safe Areas | `--sat`, `--sar`, `--sab`, `--sal` | Resolves `--safe-area-inset-*` (Capacitor 8 `SystemBars`) with fallback to `env(safe-area-inset-*)` |

**Explicit Visual Constraints**:
- Zero AI sparkle/wand icons, zero purple/cyan neon gradients, zero glassmorphism/`backdrop-blur` cards, zero glowing shadows.
- **GSAP 3 Motion ([motion.ts](../apps/app/src/lib/motion.ts))**: Uses `gsap.matchMedia()` & `prefers-reduced-motion` checks everywhere; `0.14s` `power2.out` entrances (`y: 8`–`12px`) and `0.16s` GSAP `Flip` card transitions on Vault filter swaps. Zero bounce/elastic easing.

---

### 6.2 Responsive Layout Shell & Navigation Flow ([AppShell.tsx](../apps/app/src/components/AppShell.tsx))

```text
DESKTOP (>= 768px)                                       MOBILE / ANDROID (< 768px)
+--------------------+--------------------------------+  +------------------------------------+
| >_ RecallStack     |                                |  | >_ RecallStack   Local Vault [Shd] | <- pt-safe
+--------------------+     Active Page Viewport       |  +------------------------------------+
| [>_ Quick Ctrl K ] |     (max-w-5xl centered)       |  |                                    |
|--------------------|                                |  |       Active Page Viewport         |
| > Home             |     Routes:                    |  |       (pb-24 clears bottom nav)    |
|   Vault            |     - home       - review      |  |                                    |
|   Search           |     - vault      - tracker     |  |                                    |
|   Review       [3] |     - search     - settings    |  |                              ( + ) | <- Floating FAB
|   Tracker          |     - note/:id   - note/new    |  +------------------------------------+
|   Security         |                                |  | Home | Vault | Search | Rev | Trk  | <- pb-safe
+--------------------+--------------------------------+  +------------------------------------+
| Neon Synced        |
| user@domain.com    |
+--------------------+
```

```mermaid
flowchart LR
  Home["Home Dashboard"] -->|"Ctrl+K / Mobile FAB +"| Capture["CommandPalette / Bottom Sheet"]
  Home -->|"Start Refresh"| Review["5-Min Review Deck"]
  Home -->|"New Deep Note / Card Click"| NoteDetail["Note Detail & Split Editor"]
  Home -->|"Inspect Stale / View all"| Vault["Vault Explorer"]
  Home -->|"View 365-Day Curve"| Tracker["365-Day Tracker"]
  Capture -->|"Full Deep Note Editor"| NoteDetail
  Capture -->|"Jump to Hybrid Search"| Search["Hybrid Search"]
  Vault -->|"Click Card"| NoteDetail
  NoteDetail -->|"Click Related Item"| NoteDetail
  NoteDetail -->|"Click #tag"| Vault
  MobileHeader["Mobile Shield Icon / Sidebar"] --> Settings["Sync & Security Settings"]
```

---

### 6.3 Screen-by-Screen Design & Component Blueprint

#### 1. Home Dashboard ([HomePage.tsx](../apps/app/src/pages/HomePage.tsx))
- **Purpose**: Single-screen launchpad optimizing `<3s` capture and immediate daily recall.
- **Wireframe Structure**:
  ```text
  PERSONAL RECALL VAULT
  Capture fast. Retain permanently.                         [ + New Deep Note ]

  [ >_  > hint git: undo commit keep staged -> git reset --soft HEAD~1  [Save] ]

  +------------------------------------------+  +------------------------------+
  | [Layers] 5-Minute Daily Refresh          |  | Active Streak             3d |
  | 3 cards due today      [Start Refresh ->]|  | Stale 30+ Days             1 |
  | Vault Mastery (1 confident)          25% |  | [    View 365-Day Curve    ] |
  | [========------------------------------] |  +------------------------------+
  +------------------------------------------+

  [ ! 1 dormant topic inactive for 30+ days (e.g. Forward local port...)  [Inspect Stale] ]

  Recent Hints & Notes                                             View all (4)
  +-------------------------------------+  +------------------------------------+
  | >_ HINT                [PRACTICING] |  | [] NOTE                [CONFIDENT] |
  | Undo last commit without losing...  |  | pgvector halfvec(768) for compact  |
  | [ git reset --soft HEAD~1    (Copy)]|  | [ CREATE INDEX items_hnsw_idx Copy]|
  | [#git] [#cli]                2d ago |  | [#postgres] [#neon]         1d ago |
  +-------------------------------------+  +------------------------------------+
  ```

#### 2. Quick Capture Command Palette & Mobile Sheet ([CommandPalette.tsx](../apps/app/src/components/CommandPalette.tsx))
- **Trigger**: `Ctrl+K` / `Cmd+K` globally on desktop; floating `#FF512E` `+` FAB on mobile (`items-end sm:items-start sm:pt-[14vh]`, `rounded-t-xl` sheet vs centered modal).
- **Live Parse Preview**: Runs `parseQuickCapture()` on every keystroke and renders detected `HINT`/`NOTE` badge, truncated title, extracted `codeSnippet` box, and `#tag` chips before saving.
- **Actions**: `Enter` saves instantly to local store; quick actions jump to Deep Note Editor or Hybrid Search.

#### 3. Knowledge Vault Explorer ([VaultPage.tsx](../apps/app/src/pages/VaultPage.tsx))
- **Controls**: Segmented tabs (`All`, `Quick Hints`, `Deep Notes`, `Stale 30+d`) + active `#tag` removal pill + top-12 tag cloud sorted by usage frequency.
- **Animation**: Calls `captureFlipState()` before switching tabs/tags and `playFlipFrom()` (`0.16s`, `0.015s` stagger, `power2.out`) on DOM update.

#### 4. Deep Note Reader, Split Editor & Related Sidebar ([NoteDetailPage.tsx](../apps/app/src/pages/NoteDetailPage.tsx))
- **Layout**: `grid-cols-1 lg:grid-cols-3`:
  - **Primary 2/3 Column**: View mode displays metadata (`TYPE · MASTERY · vN`), clickable `#tags`, rendered `MarkdownView` (`remark-gfm`, safe links, `#FF512E` blockquotes), and `CodeBlock`. Edit mode reveals type toggle (`note` / `hint`), Split Markdown Preview toggle, title, tags, language, Markdown textarea, and monospace code textarea.
  - **Right 1/3 Sidebar (`Related Notes (Top 5)`)**: Queries `GET /api/items/:id/related` for server `halfvec` neighbors when online, falling back seamlessly to `findLocalRelated()` shared-tag scoring offline.

#### 5. Hybrid Search ([SearchPage.tsx](../apps/app/src/pages/SearchPage.tsx))
- **Controls**: Autofocused monospace search bar displaying a live search-engine mode chip (`Local Instant`, `Searching...`, `Hybrid RRF`, or `FTS Fallback`).
- **Cards**: Reuses `ItemCard` with `badgeLabel={entry.matchReason}` (`hybrid`, `semantic`, `keyword`, `tag`, `local`) and clickable tags that refine the active query.

#### 6. 5-Minute Daily Refresh Deck ([ReviewPage.tsx](../apps/app/src/pages/ReviewPage.tsx))
- **Layout**: Focused `max-w-2xl` single-card stage showing `ef`, `repetitions`, `#tags`, and question prompt.
- **Interactive Loop**:
  1. Prompt state shows full-width `Reveal Answer [Space]` button (`min-h-12`).
  2. Revealed state displays `MarkdownView` + `CodeBlock` + 3 semantic rating buttons (`Forgot`: `1 · Reset 1d` `#EF4444`; `Hard`: `2 · Tighter` `#F59E0B`; `Fresh`: `3 · Advance` `#22C55E`).
  3. Queue completion renders `Queue Clear` summary with `Inspect Streak Curve` and `Cram Full Vault` actions.

#### 7. Learning-Curve Tracker ([TrackerPage.tsx](../apps/app/src/pages/TrackerPage.tsx))
- **KPI Strip**: 4 cards (`Current Streak`, `Longest Streak`, `365d Events`, `Due Now`) with `tabular-nums`.
- **Heatmap ([HeatmapSvg.tsx](../apps/app/src/components/HeatmapSvg.tsx))**: 53-week × 7-day SVG grid using a flat obsidian-to-orange ramp:
  `0` events `#181818` → `1` `#4A1D12` → `2–3` `#9A3412` → `4–5` `#EA580C` → `6+` `#FF512E`, with hover/focus inspection displaying exact `YYYY-MM-DD · N events`.
- **Mastery Breakdown & Stale Queue**: Stacked percentage bar (`confident` / `practicing` / `new`) + interactive 30+ day dormant list displaying elapsed idle days.

#### 8. Sync & Security Settings ([SettingsPage.tsx](../apps/app/src/pages/SettingsPage.tsx))
- **Account Sync Panel**: Better Auth Sign In / Create Account form, pending outbox counter, manual `Sync Now`, and `Sign Out`.
- **Data Portability**: One-click `.md` and `.json` exports (`GET /api/export` when online, direct client generation from local store when offline).
- **Android Device Security**: Hardware Keystore Biometric Lock toggle, Android `FLAG_SECURE` Privacy Screen toggle, and Local Cache reset button.

---

## 7. Android Native Hardening, Vercel Routing & CI/CD

### Capacitor & Native Android Security
- **Config ([capacitor.config.ts](../apps/app/capacitor.config.ts))**: `appId: 'dev.recallstack.app'`, `androidScheme: 'https'`, `SystemBars.insetsHandling: 'css'`, `PrivacyScreen.enabled: true` (`dimBackground: true`), zero dev `server.url` in production.
- **Native Manifest ([AndroidManifest.xml](../apps/app/android/app/src/main/AndroidManifest.xml)) & Network Config ([network_security_config.xml](../apps/app/android/app/src/main/res/xml/network_security_config.xml))**: `android:allowBackup="false"`, `android:usesCleartextTraffic="false"`, `cleartextTrafficPermitted="false"` system trust anchors, minimal permissions (`INTERNET`, `USE_BIOMETRIC`).
- **Splash / WebView Theme ([styles.xml](../apps/app/android/app/src/main/res/values/styles.xml))**: Sets `android:windowBackground` to `#0A0A0A` to eliminate white launch flashes.
- **R8 Release Optimization ([build.gradle](../apps/app/android/app/build.gradle) & [proguard-rules.pro](../apps/app/android/app/proguard-rules.pro))**: Enables `minifyEnabled true` with `proguard-android-optimize.txt`, preserves Capacitor runtime plugin annotations via `-keep @interface com.getcapacitor.** { *; }`.
- **Service Worker Isolation ([sw.ts](../apps/app/src/platform/sw.ts))**: Registers `public/sw.js` **strictly on Web (`!isNativePlatform()`)**, protecting Capacitor's native JS bridge from service-worker interception.

### CI/CD Automation
- **[ci.yml](../.github/workflows/ci.yml)**: Runs on `main` pushes/PRs → `pnpm install --frozen-lockfile` → `pnpm typecheck` → `pnpm test` → `pnpm build` → verifies `import('./api/index.mjs')` → runs `capgo-sec` excluding compiled `dist/**` & `assets/public/**`.
- **[android-build.yml](../.github/workflows/android-build.yml)**: Runs on Node 22 + Java 21 Temurin + Gradle → builds Vite bundle (using `VITE_API_BASE_URL` repo variable) → `npx cap sync android` → `./gradlew assembleDebug` + `./gradlew assembleRelease` → uploads Debug/Release APKs and R8 `mapping.txt` artifacts.

---

## 8. Verification Coverage & Companion Docs

- **Automated Verification Observed (`pnpm test` / `pnpm typecheck` / `pnpm build`)**:
  - `packages/shared`: 18 unit tests (`sm2`, `hint-parser`, `validation`, `sync`)
  - `packages/db`: 4 unit tests (vector formatting, timezone fallback, streak math, DTO field stripping)
  - `apps/api`: 6 Hono API contract/security tests (auth isolation, CSRF Origin vs Capacitor Bearer, idempotency, `409` conflicts, Gemini fallback, SM-2 review, export, `429` rate limit)
  - `apps/app`: 2 JSDOM UI integration tests (`Ctrl+K` palette, inline capture, Review grading, Tracker heatmap)
  - Verified against Edge/Chromium headless (`1280x800` & `390x844`, `0` console/page/request errors, `365` heatmap `<rect>` nodes) and `impeccable detect` (`0` issues on `dist/index.html` and `src/`).
- **Companion Workspace Docs**:
  - [README.md](../README.md) — Overview & local run quickstart
  - [docs/deployment_guide.md](./deployment_guide.md) — Step-by-step `.env`, Neon, Vercel & Android CI guide
  - [docs/implementation_plan.md](./implementation_plan.md) — Confirmed technical execution plan
  - [docs/RecallStack.md](./RecallStack.md) — Original product specification
