# RecallStack — Confirmed Implementation Plan

> **Architecture Status**: Confirmed & Ready for Implementation
> **Key Decisions Applied**:
> 1. **Database**: **Neon Serverless Postgres** (`@neondatabase/serverless` HTTP + Drizzle ORM) replacing Supabase (eliminating the 7-day auto-pause and keep-alive cron).
> 2. **Authentication**: **Self-Hosted Better Auth** (`better-auth` + Drizzle adapter + `bearer()` plugin) stored in Neon Postgres inside our Hono backend (instead of managed Neon Auth).
> 3. **Cold-Wake Mitigation**: **Local-First Optimistic Capture & Outbox Sync** (`@capgo/capacitor-fast-sql` SQLite on Android, `idb` IndexedDB on Web) + async `@vercel/functions` `waitUntil(...)` for Gemini embeddings, delivering `<50ms` Quick Hint capture regardless of Neon Free's 300–500ms cold wake after 5 minutes idle.
> 4. **Single Codebase (Web + Android)**: Unified **Vite + React 19 + TypeScript + Tailwind CSS v4 + GSAP 3 (`@gsap/react`, `Flip`) + Capacitor 8.5+** app (`apps/app`), eliminating the dual Next.js + Expo UI split.
> 5. **Android Builds**: Built in **GitHub Actions CI** (Java 21 + Gradle + R8 full-mode optimization) rather than depending on local Android build tools.

---

## 1. Architecture Research & Justifications

### 1.1 Self-Hosted Better Auth vs. Managed Neon Auth
- **Why Self-Hosted Better Auth wins here**: RecallStack must keep `GEMINI_API_KEY`, Hybrid Search RRF, SM-2 atomic updates, and export generation behind a trusted backend API (`Hono` on Vercel) — the browser/Android app cannot safely query Postgres directly with client-side keys.
- With Hono already owning the authenticated API boundary, **Self-Hosted Better Auth (`better-auth` + `bearer()`)** runs on the same origin and cold/warm Lambda as `/api/*`:
  - **Zero external JWKS/origin latency** on API verification (single round-trip against Neon HTTP).
  - **Dual-surface native auth**: `HttpOnly; SameSite=Lax` cookies on Web + `set-auth-token` / `Authorization: Bearer <token>` stored in hardware-backed Android Keystore on Capacitor Android.
  - **Schema branching parity**: `user`, `session`, `account`, and `verification` tables live inside Neon branches alongside `items` and `review_logs`.
- **Authorization guarantee**: Every SQL read/write in the repository layer enforces `eq(table.userId, session.userId)` (no client-supplied `userId` accepted).

### 1.2 Neon Free Cold Wake vs. 3-Second Quick Hint Target
- **Neon Free behavior**: Auto-suspends compute after 5 minutes idle; auto-wake takes ~300–500ms (up to ~800ms–1.5s if combined with serverless function cold start).
- **Why users never feel it**:
  1. Quick Hint capture (`Ctrl+K` / mobile `+` sheet -> `> hint <tag>: <text>`) writes to **local storage first** (`@capgo/capacitor-fast-sql` SQLite on Android, `idb` IndexedDB on Web) in **<50ms** and closes the capture bar immediately.
  2. An idempotent outbox mutation (`client_id`, `operation`, `payload`, `version`) syncs asynchronously to `POST /api/items` on write, `networkStatusChange`, and `App` `resume`.
  3. On `POST /api/items`, the server persists the row + triggers Postgres weighted `search_vector` synchronously (~15–40ms warm) and dispatches `gemini-embedding-001` (`768` dims) inside `@vercel/functions` `waitUntil(...)` with tracked `embedding_status = 'pending' | 'ready' | 'failed'` (never dropping background work silently).

---

## 2. Target Monorepo Architecture

```text
RecallStack/
├── .github/workflows/
│   ├── ci.yml                     # Typecheck, Vitest suites, web/API build, capgo-sec, impeccable check
│   └── android-build.yml          # Node 22 + Java 21 -> build:app -> cap sync android -> Gradle Debug/Release APK
├── apps/
│   ├── api/                       # Hono serverless API + Better Auth + Gemini embeddings + tsup bundler -> api/index.mjs
│   └── app/                       # Unified Vite + React 19 + Tailwind v4 + GSAP 3 + Capacitor 8.5+ Android
│       └── android/               # Hardened Capacitor Android native project (R8, Keystore, FLAG_SECURE, SystemBars)
├── packages/
│   ├── shared/                    # Zero-dep TypeScript contracts, SM-2, `> hint` parser, Zod schemas, sync types
│   └── db/                        # Drizzle ORM schema, Neon HTTP driver, custom SQL migrations (pgvector/FTS/trgm/RPCs)
├── api/                           # Generated Vercel single-file serverless entrypoint wrapper / bundled output
├── package.json                   # pnpm workspace scripts
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── vercel.json                    # Builds Vite static dist (`apps/app/dist`) + Hono API bundle (`api/index.mjs`)
└── .env.example
```

---

## 3. Non-AI-Slop Visual & Motion Specification (`RecallStack.md` Aligned)

| Token | Value | Purpose |
| :--- | :--- | :--- |
| `--bg-canvas` | `#0A0A0A` | Primary obsidian canvas |
| `--bg-surface` | `#121212` | Cards, panels, editors |
| `--bg-elevated` | `#181818` | Popovers, palette, active chips |
| `--border-hairline` | `#242424` | Crisp `1px` borders (zero drop-shadow) |
| `--accent-primary` | `#FF512E` | Flat warm orange primary action, streak, focus ring |
| `--accent-technical` | `#58A6FF` | Code blocks, tags, technical badges |
| `--text-primary` | `#F2F2F2` | High-contrast body/headings |
| `--text-secondary` | `#A3A3A3` | Metadata, summaries |
| `--text-muted` | `#666666` | Timestamps, disabled text |
| `--status-confident` | `#22C55E` | Confident mastery state |
| `--status-practicing` | `#F59E0B` | Practicing / Hard rating |
| `--status-forgot` | `#EF4444` | Forgot / Stale / Danger |

- **Typography**: `Inter` (`400/500/600/700`, `tabular-nums` for counters/streaks) + `JetBrains Mono` (`400/500`, `> hint` prefix, inline tags, snippets, shortcuts).
- **Strict Bans**: Zero sparkles/magic icons, zero purple/cyan neon gradients, zero glassmorphism/backdrop-blur blobs, zero ambient glows, zero bounce/elastic animations.
- **GSAP Motion Discipline**: Functional `100–150ms` `power2.out` transitions only (`useGSAP` + `@gsap/react`, `Flip` for vault filtering, `gsap.matchMedia()` for `prefers-reduced-motion`).

---

## 4. Database Layer (`packages/db` — Neon Serverless Postgres)

1. **Extensions** (custom SQL migration):
   - `CREATE EXTENSION IF NOT EXISTS vector;`
   - `CREATE EXTENSION IF NOT EXISTS pg_trgm;`
2. **Better Auth Tables**:
   - `user`, `session`, `account`, `verification` matching Drizzle Postgres adapter schema (`better-auth`).
3. **`items` Table**:
   - `id` (`uuid` PK), `user_id` (FK -> `user.id` cascade), `client_id` (`text`, idempotency key for offline sync), `type` (`'hint' | 'note'`), `title` (`text`), `content` (`text`), `code_snippet` (`text?`), `language` (`text?`), `tags` (`text[]`), `mastery_level` (`'new' | 'practicing' | 'confident'`), `easiness_factor` (`real` default `2.5`), `interval` (`integer` default `0`), `repetitions` (`integer` default `0`), `next_review_at` (`timestamptz`), `last_reviewed_at` (`timestamptz?`), `embedding` (`halfvec(768)?`), `embedding_status` (`'pending' | 'ready' | 'failed'`), `embedding_error` (`text?`), `search_vector` (`tsvector`), `version` (`integer` default `1`), `deleted_at` (`timestamptz?`), `created_at` (`timestamptz`), `updated_at` (`timestamptz`).
   - Unique index `(user_id, client_id)` where `client_id IS NOT NULL` for idempotent offline capture sync.
4. **Indexes & Triggers**:
   - Weighted `BEFORE INSERT OR UPDATE` trigger setting `updated_at = NOW()` and `search_vector`:
     - `A`: `coalesce(title, '')` (`simple` + `english`)
     - `B`: `array_to_string(tags, ' ')` (`simple`)
     - `C`: `coalesce(content, '')` (`english`)
     - `D`: `coalesce(code_snippet, '')` (`simple` — preserves flags like `--no-ff`, `ERR_...`, symbols)
   - `GIN(search_vector)`, `GIN(tags)`, `GIN(title gin_trgm_ops)`, partial `HNSW(embedding halfvec_cosine_ops) WHERE embedding IS NOT NULL AND deleted_at IS NULL`.
5. **`review_logs` Table**:
   - `id` (`uuid` PK), `item_id` (FK -> `items.id`), `user_id` (FK -> `user.id`), `idempotency_key` (`text`), `quality` (`1 | 3 | 5`), `previous_mastery`, `new_mastery`, `previous_interval`, `new_interval`, `reviewed_at`.
   - `UNIQUE (user_id, idempotency_key)` prevents double-logging offline replay retries.
6. **Transactional Query Functions**:
   - `hybridSearchItems({ userId, query, queryEmbedding, tag, limit, offset })`: RRF (`k = 60`) merging FTS (`websearch_to_tsquery` + `ts_rank_cd`), `pg_trgm`, and `halfvec` cosine similarity; degrades gracefully to FTS+trigram when `queryEmbedding` is `null` or Gemini fails.
   - `getRelatedItems({ userId, itemId, limit })`: Top-5 cosine-nearest non-deleted items sharing user ownership; falls back to tag overlap if embedding is `pending`.
   - `submitReviewTx({ userId, itemId, quality, idempotencyKey })`: Atomic SM-2 update + `review_logs` insert inside one SQL transaction (`quality: 1` -> Forgot -> `new`/`practicing`; `3` -> Hard; `5` -> Fresh -> `confident` once `repetitions >= 3 && interval >= 7`).
   - `getTrackerStats({ userId, timezone })`: Accurate 365-day daily review/capture heatmap in user timezone, active/longest streak, due count, mastery breakdown, and **Stale Topics** (`last_reviewed_at < NOW() - INTERVAL '30 days'` OR missed `next_review_at` + dormant 30+ days).

---

## 5. Backend API (`apps/api` -> bundled `api/index.mjs`)

- **Framework**: `Hono` (`new Hono().basePath('/api')`) + `handle(app)` from `hono/vercel`, exporting `AppType` for typed client calls (`hc<AppType>`).
- **Monorepo Bundling Fix**: `tsup` compiles `apps/api/src/vercel.ts` + `@recallstack/db` + `@recallstack/shared` into a clean self-contained `api/index.mjs` so Vercel serverless deploys never fail on unpublished workspace TS files.
- **Auth & Security**:
  - `GET/POST /api/auth/*`: Better Auth handler (`emailAndPassword` + `bearer()` plugin + trusted `CORS_ORIGIN` / Capacitor `https://localhost` / `capacitor://localhost`).
  - Dual auth middleware: validates cookie session (with strict `Origin` check on mutating cookie requests) or `Authorization: Bearer <token>`.
  - Sliding in-memory / rate-limited middleware per user/IP on auth, search, and AI embedding routes.
- **Routes**:
  - `GET /api/health` (DB ping + latency)
  - `GET/POST /api/items`, `GET/PATCH/DELETE /api/items/:id` (soft-delete + optimistic `version` check + idempotent `client_id`), `GET /api/items/:id/related`
  - `GET /api/search?q=&tag=&limit=&offset=`
  - `GET /api/review/due`, `POST /api/review/:id`
  - `GET /api/tracker/stats?tz=`
  - `GET /api/export?format=json|markdown` (`attachment` header + clean zip/markdown bundle or JSON snapshot)

---

## 6. Unified Frontend (`apps/app` — Vite + React 19 + Tailwind v4 + GSAP 3 + Capacitor 8.5+)

- **Responsive Navigation Shell**:
  - Desktop (`>= 768px`): Persistent minimalist left rail (`Home`, `Vault`, `Search`, `Review`, `Tracker`, `Security`) + top `Ctrl+K` Command Trigger + `#0A0A0A` canvas (`100dvh`).
  - Mobile / Android (`< 768px`): Safe-area-aware header (`--sat`) + bottom navigation bar (`--sab`, 44px+ touch targets) + crisp flat `#FF512E` Floating Quick-Capture `+` button.
- **Screens & Features**:
  1. **Home & Quick Capture**: `Ctrl+K` desktop command palette (`cmdk`) & Android bottom sheet supporting raw `> hint <tag>: <text>` parsing OR quick title/tag/code toggle; writes locally in `<50ms` + displays live sync pill (`Synced` / `Pending Offline Sync` / `Syncing`). Also houses **Today's 5-Minute Review** summary widget + **Stale Alerts** + **Recent Hints**.
  2. **Vault (`/vault`)**: Fast filter tabs (`All`, `Hints`, `Notes`, `Stale`), tag chips, GSAP `Flip` card transitions, instant 1-click copy on code snippets & quick hints.
  3. **Deep Note Editor & Viewer (`/notes/:id`, `/notes/new`)**: Split Markdown write/preview + monospace syntax-highlighted code snippet block + tag editor + **Top-5 Auto-Related Items** sidebar (`halfvec` similarity or tag fallback).
  4. **Hybrid Search (`/search`)**: Instant local fuzzy/prefix match over local SQLite/IndexedDB cache merged seamlessly with remote RRF hybrid search results (highlights why/how matched: `Semantic`, `Keyword`, `Tag`).
  5. **Daily Review Deck (`/review`)**: Tactile SM-2 card deck (`Space` / tap to reveal answer -> `1` Forgot `#EF4444`, `2` Hard `#F59E0B`, `3` Fresh `#22C55E`) with snappy GSAP card transitions and offline-resilient idempotent review queue.
  6. **Learning-Curve Tracker (`/tracker`)**: Custom clean SVG **365-day GitHub-style activity heatmap**, current & longest streak (`tabular-nums`), mastery distribution bar (`new` / `practicing` / `confident`), and actionable **Stale 30+ Days** topic list linking straight into a quick refresh.
  7. **Auth & Security Settings (`/settings`)**: Sign in / sign up / sign out, export JSON & Markdown vault backup, Android Biometric Lock toggle (`@capgo/capacitor-native-biometric` Keystore token binding + error code `21` biometric invalidation handling), Android `FLAG_SECURE` privacy screen toggle (`@capgo/capacitor-privacy-screen`), Web-only Service Worker registration guard (`!Capacitor.isNativePlatform()`).

---

## 7. Capacitor Android Hardening & GitHub Actions CI

- **Capacitor Configuration (`capacitor.config.ts`)**: `appId: 'dev.recallstack.app'`, `webDir: 'dist'`, `SystemBars` (`insetsHandling: 'css'`), zero `server.url` in production, clean `allowNavigation` restricted to HTTPS API domain.
- **Android Native Security**:
  - `AndroidManifest.xml`: `android:usesCleartextTraffic="false"`, `android:allowBackup="false"`, minimal permissions (`INTERNET`, `USE_BIOMETRIC`).
  - `android/app/build.gradle`: `minifyEnabled true`, `shrinkResources false` (or verified safe), `proguard-android-optimize.txt` + Capacitor `@interface com.getcapacitor.**` keep rules in `proguard-rules.pro`.
- **GitHub Actions**:
  - `.github/workflows/ci.yml`: Runs on push/PR -> pnpm install -> typecheck -> Vitest tests -> web & API builds -> `@capgo/capgo-sec` scan -> `impeccable detect` check.
  - `.github/workflows/android-build.yml`: Runs on push/PR/dispatch -> sets up Node + Java 21 Temurin -> builds Vite app -> `npx cap sync android` -> `./gradlew assembleDebug` & `./gradlew assembleRelease` (signed with CI/debug keystore so R8 shrinking & `mapping.txt` are verified every build) + uploads APK artifacts.

---

## 8. Execution & Verification Criteria

1. `packages/shared` built TDD-first with Vitest (`sm2`, `hint-parser`, `validation`, `sync` queue reducers).
2. `packages/db` schema, SQL migrations (`0001_extensions_and_triggers.sql`, `0002_rpc_and_indexes.sql`), and query builders typechecked and tested.
3. `apps/api` Hono endpoints + Better Auth + Gemini embedding mock/LRU + fallback search tested via Vitest (`app.request(...)` contract & security tests) and bundled cleanly via `tsup` (`api/index.mjs`).
4. `apps/app` UI unit/component tests + production Vite build (`apps/app/dist`) + Playwright headless browser rendering/interaction verification + visual screenshot check against non-AI-slop design rules.
5. Security & Design scans: `npx @capgo/capgo-sec@latest scan --ci` and `npx impeccable detect apps/app/src/`.
6. Walkthrough artifact documenting exact commands run and observed verification outputs.
