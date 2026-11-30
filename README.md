# RecallStack

> **Capture fast. Retain permanently.**  
> A cross-platform (**Web + Android in a single codebase**), local-first personal technical recall vault, spaced-repetition reviewer (SM-2), hybrid semantic + keyword search engine, and 365-day learning tracker.

---

## Table of Contents

1. [Core Capabilities](#core-capabilities)
2. [Architectural Approach & Engineering Decisions](#architectural-approach--engineering-decisions)
3. [Monorepo Structure](#monorepo-structure)
4. [Tech Stack](#tech-stack)
5. [Design System](#design-system)
6. [Guide to Run Locally](#guide-to-run-locally)
7. [Manual Steps Required for Full Production Functionality](#manual-steps-required-for-full-production-functionality)
8. [Verification & Security Commands](#verification--security-commands)

---

## Core Capabilities

- **3-Second Quick Hints (`Ctrl+K` / Mobile `+` Bottom Sheet)**: Type structured or natural hints such as `> hint git: undo commit keep staged -> git reset --soft HEAD~1 #cli`. Automatic tag normalization, command snippet extraction, and 1-click clipboard copy.
- **Deep Notes & Auto-Related Sidebar**: Split Markdown editor and high-contrast viewer (`react-markdown` + `remark-gfm`) with syntax-colored monospace code blocks and a **Top-5 Related Notes** sidebar driven by `pgvector` cosine distance (with local tag-overlap fallback offline).
- **Hybrid Search (FTS + Trigram + Vector RRF)**: Merges dual-dictionary PostgreSQL Full-Text Search (`english` + `simple`), `pg_trgm` title/code similarity, and `768`-dimension Gemini embeddings via Reciprocal Rank Fusion (`k = 60`). Degrades cleanly to keyword fallback if Gemini is unconfigured or unreachable, paired with instant `<10ms` local cache filtering.
- **5-Minute Daily Refresh (SM-2 Spaced Repetition)**: Focused flashcard deck (`Space` to reveal; `1` Forgot, `2` Hard, `3` Fresh) powered by deterministic SM-2 intervals (`easiness_factor`, `interval`, `repetitions`) and atomic idempotent DB updates (`submit_review_tx`).
- **Learning-Curve Tracker**: 365-day GitHub-style SVG contribution heatmap, current/longest streak metrics, mastery breakdown (`new` → `practicing` → `confident`), and **Stale 30+ Days** dormant topic detection.
- **Local-First & Offline Resilient**: Writes persist immediately to IndexedDB (`idb`) on Web and SQLite (`@capgo/capacitor-fast-sql`) on Android, then replay idempotently via an outbox queue (`client_id`, `idempotency_key`, optimistic `version`) on network reconnect or app resume.
- **Mobile & API Security**: Server-only secrets (`GEMINI_API_KEY`, `DATABASE_URL`), CSRF `Origin` checks on cookie mutations, hardware-backed Android Keystore token protection with biometric invalidation recovery, Android `FLAG_SECURE`, `network_security_config.xml` (`cleartextTrafficPermitted="false"`), R8 Release shrinking (`minifyEnabled true`), and a Web-only Service Worker guard.

---

## Architectural Approach & Engineering Decisions

```text
┌───────────────────────────────────────────────────────────────────────────┐
│ Unified Frontend (apps/app) — Vite 8 + React 19 + Tailwind v4 + GSAP 3   │
│  ├── Web Browser SPA/PWA ──► IndexedDB (idb) + Web-only Service Worker   │
│  └── Capacitor 8.6 Android ► SQLite (@capgo/capacitor-fast-sql) + Keystore│
└──────────────────────────────┬────────────────────────────────────────────┘
                               │ Local-First Outbox (<50ms local write)
                               │ HttpOnly Cookie (Web) / Bearer Token (Android)
                               ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ Hono Serverless API (apps/api -> api/index.mjs on Vercel Functions)       │
│  ├── Self-Hosted Better Auth (/api/auth/*) + CSRF Origin + Rate Limiter  │
│  ├── Async @vercel/functions waitUntil() -> Gemini 768d Embeddings       │
│  └── Hybrid RRF Search, Atomic SM-2 Review RPC, Stats & MD/JSON Export   │
└──────────────────────────────┬────────────────────────────────────────────┘
                               │ @neondatabase/serverless (HTTP) + Drizzle
                               ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ Neon Serverless Postgres (packages/db)                                    │
│  ├── Auth Tables (user, session, account, verification)                   │
│  └── Vault Tables (items [halfvec(768), weighted tsvector], review_logs) │
└───────────────────────────────────────────────────────────────────────────┘
```

### Key Architectural Choices

1. **Single-Codebase Web + Android (`Vite + React 19 + Capacitor 8.6.3`)**:
   Instead of maintaining two separate UIs (Next.js + React Native/Expo), a single responsive React + Tailwind CSS v4 + GSAP 3 app serves desktop browsers (`Ctrl+K` sidebar shell) and Android devices (`SystemBars` CSS edge-to-edge, bottom nav, FAB bottom sheet, hardware back-button handler) from one source tree.
2. **Local-First Outbox Neutralizing Neon Free Cold Wakes**:
   Neon Free suspends idle computes after 5 minutes and wakes in ~300–500ms. Because every Quick Hint capture and SM-2 review commits locally first (`<50ms`) and flushes asynchronously through a coalesced idempotent outbox, the 3-second Quick Hint promise holds even on cold wakes or in airplane mode.
3. **Async `waitUntil` Embeddings + Keyword Fallback**:
   `POST /api/items` writes the item and triggers Postgres weighted FTS synchronously, then dispatches `gemini-embedding-001` (`768` dims) inside `@vercel/functions` `waitUntil(...)` while tracking `embedding_status` (`pending` | `ready` | `failed`). Search degrades seamlessly to FTS + `pg_trgm` whenever embeddings are absent.
4. **Compact `halfvec(768)` + Dual `'english'` / `'simple'` Search Vector**:
   Storing 768-dim embeddings as `halfvec(768)` with a partial HNSW index (`WHERE embedding IS NOT NULL AND deleted_at IS NULL`) halves vector memory/storage overhead on Neon Free (`1 GB`), while combining `'english'` (stemming prose) and `'simple'` (exact CLI flags like `--soft` or error identifiers) avoids losing technical terms during indexing.
5. **Stateless Neon HTTP + Atomic PL/pgSQL Reviews**:
   Using `@neondatabase/serverless` HTTP in Vercel Functions keeps cold starts fast and connectionless, while `submit_review_tx(...)` performs row locking, SM-2 calculation, idempotent `review_logs` insertion, and version bumping in a single HTTP round-trip.

---

## Monorepo Structure

```text
RecallStack/
├── apps/
│   ├── api/                 # Hono API, Better Auth setup, Gemini embeddings, tsup bundler -> api/index.mjs
│   └── app/                 # Unified Web + Capacitor Android React app
│       └── android/         # Hardened Capacitor Android native project (R8, Keystore, FLAG_SECURE)
├── packages/
│   ├── db/                  # Drizzle schema, Neon HTTP client, custom SQL triggers & RPC migrations
│   └── shared/              # Pure domain types, SM-2 calculator, > hint parser, Zod schemas, sync coalescing
├── api/                     # Built single-file Vercel serverless function (generated on pnpm build:api)
├── .github/workflows/
│   ├── ci.yml               # Typecheck, Vitest suites, API + Web builds, Vercel bundle check, Capsec scan
│   └── android-build.yml    # Java 21 + Gradle Debug & R8-minified Release APK CI build + artifacts
├── neon.ts                  # Neon declarative project config (linked to production branch)
├── vercel.json              # Vercel static output + /api/* serverless routing + security headers
└── .env.example             # Environment variable contract
```

---

## Tech Stack

| Category | Technology |
| :--- | :--- |
| **Package Manager** | `pnpm` `12.23.0` workspace (`node >= 22`) |
| **Frontend** | React 19, TypeScript 5.9, Vite 8 (Rolldown), Tailwind CSS v4, `cmdk`, `lucide-react`, `react-markdown` + `remark-gfm` |
| **Animation** | GSAP 3 (`gsap`, `@gsap/react`, `Flip`) with `gsap.matchMedia()` respecting `prefers-reduced-motion` |
| **Mobile Wrapper & Plugins** | Capacitor `8.6.3` (`@capacitor/android`, `@capacitor/app`, `@capacitor/network`, `@capgo/capacitor-fast-sql`, `@capgo/capacitor-native-biometric`, `@capgo/capacitor-privacy-screen`) |
| **Local Storage** | IndexedDB via `idb` (Web), SQLite WAL via `@capgo/capacitor-fast-sql` (Android) |
| **Backend API** | Hono `4.13`, Vercel Functions (`@vercel/functions`), bundled with `tsup` |
| **Authentication** | Self-hosted `better-auth` (`emailAndPassword` + `bearer()` plugin); `neon.ts` also declares `auth: true` |
| **Database** | Neon Serverless Postgres (`@neondatabase/serverless`), Drizzle ORM (`0.45.x`), `pgvector` (`halfvec(768)`), `pg_trgm` |
| **Embeddings** | Google GenAI (`@google/genai`) `gemini-embedding-001` (`768` dimensions) + LRU cache |
| **Testing & Audits** | Vitest 5, Testing Library + JSDOM, Playwright Core, `@capgo/capgo-sec`, `impeccable` |

---

## Design System

RecallStack uses a flat, high-contrast engineering interface inspired by terminal tooling:

- **Palette**: Canvas `#0A0A0A`, Surface `#121212`, Elevated `#181818`, Hairline Border `#242424`, Warm Orange Accent `#FF512E`, Technical Blue `#58A6FF`, Text `#F2F2F2` / `#A3A3A3` / `#666666`, Status `#22C55E` / `#F59E0B` / `#EF4444`.
- **Typography**: `Inter` (`tabular-nums` on counters) paired with `JetBrains Mono` (`> hint` inputs, code blocks, tags, keyboard shortcuts).
- **Motion**: Crisp `100–160ms` `power2.out` GSAP transitions with zero bounce/elastic easing, zero ambient blurs, zero gradients, and zero sparkle/AI clutter.

---

## Guide to Run Locally

### Prerequisites

- **Node.js** `>= 22.0.0`
- **pnpm** `12.x` (`corepack enable pnpm` or `corepack pnpm ...`)

### 1. Install Dependencies

```bash
pnpm install
```

### 2. Run in Instant Local Vault Mode (Frontend Only — Zero Env Vars Needed)

RecallStack seeds an editable local IndexedDB workspace (`idb`) automatically when launched standalone, so you can immediately use Quick Hints, Deep Notes, Hybrid Search (local mode), the SM-2 Review Deck, and the 365-day Tracker:

```bash
pnpm dev:app
```

Open `http://localhost:5173`.

### 3. Run the Full Stack (Frontend + Local Hono API + Neon DB)

1. Copy the environment template or pull variables from Neon (see [Manual Steps](#manual-steps-required-for-full-production-functionality)):
   ```bash
   cp .env.example .env
   ```
2. Ensure `.env` has valid `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL=http://localhost:8787`, and `GEMINI_API_KEY`.
3. Push SQL schema, `pgvector`/`pg_trgm` extensions, weighted FTS trigger, and `submit_review_tx` RPC to Neon:
   ```bash
   pnpm db:migrate
   ```
4. Start both the Hono API server (`http://localhost:8787`) and the Vite dev server (`http://localhost:5173`, which proxies `/api/*` to `:8787`):
   ```bash
   pnpm dev:api
   pnpm dev:app
   ```

---

## Manual Steps Required for Full Production Functionality

Complete these manual setup steps to connect live cloud services, deploy the web app/API, and build production Android APKs:

### 1. Complete Neon Authentication, Provisioning & Schema Migration
`neon init` has already linked the repository to Neon (`org-super-bar-82973340`, project `spring-bonus-15285990`, branch `production`) in `.neon` and [neon.ts](./neon.ts). Complete provisioning from your interactive terminal:

1. **Authenticate Neon CLI**:
   ```bash
   neon login
   ```
   *(Finish signing in via the browser window that opens.)*
2. **Provision Neon services & pull environment variables**:
   ```bash
   neon deploy
   ```
   This provisions Postgres / Auth declared in `neon.ts` and writes connection strings into `.env.local` (or `.env`).
3. **Verify `.env` contains required backend secrets**:
   Ensure `DATABASE_URL` (pooled Neon URL for runtime, direct Neon URL when migrating if needed), `BETTER_AUTH_SECRET` (generate a random 32+ char string via `openssl rand -base64 32`), `BETTER_AUTH_URL`, and `TRUSTED_ORIGINS` are populated in `.env`.
   - *Note on Auth Architecture*: The backend in [apps/api/src/auth.ts](./apps/api/src/auth.ts) currently uses **self-hosted Better Auth + Bearer tokens** storing `user`/`session`/`account`/`verification` directly in your Neon DB alongside `items`. Keep Better Auth enabled if you want Android Keystore Bearer authentication on the same Hono origin, or adapt `apps/api/src/auth.ts` if you opt to delegate login solely to Neon Auth (`NEON_AUTH_*`).
4. **Apply database schema, triggers & functions**:
   ```bash
   pnpm db:migrate
   ```
   This enables `vector` and `pg_trgm`, runs Drizzle migrations (`user`, `session`, `account`, `verification`, `items`, `review_logs`), and installs the weighted FTS trigger + atomic `submit_review_tx` PL/pgSQL function.

### 2. Configure Google Gemini API Key (Semantic Search & Auto-Related Notes)
1. Create an API key in [Google AI Studio](https://aistudio.google.com/).
2. Set `GEMINI_API_KEY=<your-key>` strictly on the server (`.env` locally and Vercel Environment Variables in production). **Never** prefix it with `VITE_`.
   - Without this key, RecallStack still saves items and runs keyword + trigram search cleanly; with it enabled, `gemini-embedding-001` populates 768-dim `halfvec` embeddings asynchronously for vector RRF ranking and Top-5 Related Notes.

### 3. Deploy Web Frontend + Serverless API to Vercel
1. Connect the repository to a **Vercel** project (root directory `.`, framework auto-detected / overridden by [vercel.json](./vercel.json)).
2. Add the following **Production / Preview Environment Variables** in Vercel Project Settings:
   - `DATABASE_URL`: Your Neon pooled Postgres connection string (`...-pooler...sslmode=require`)
   - `BETTER_AUTH_SECRET`: 32+ character random secret
   - `BETTER_AUTH_URL`: `https://<your-vercel-domain>`
   - `GEMINI_API_KEY`: Server-side Gemini key
   - `TRUSTED_ORIGINS`: `https://<your-vercel-domain>,https://localhost,capacitor://localhost`
   - `VITE_API_BASE_URL`: Leave empty/unset on Vercel so the web app uses same-origin `/api/*` requests.
3. Trigger a Vercel deploy. Verify health at `https://<your-vercel-domain>/api/health`.

### 4. Build & Distribute Android APKs via GitHub Actions CI
Android builds run cleanly in GitHub Actions via [.github/workflows/android-build.yml](./.github/workflows/android-build.yml):

1. Push the repository to GitHub (`main` branch).
2. In GitHub **Settings → Secrets and variables → Actions → Variables**, add:
   - `VITE_API_BASE_URL` = `https://<your-vercel-domain>` *(Critical: without this, the installed Android APK points `/api/*` to local WebView origins instead of your Vercel backend.)*
3. Run the **Android Build (CI)** workflow (automatic on push to `apps/app/**` or `packages/shared/**`, or manual via *Run workflow*).
4. Download `recallstack-android-builds` artifacts containing `app-debug.apk`, R8-minified `app-release.apk`, and `mapping.txt`.
5. **For Google Play Store Releases**: Replace `signingConfig signingConfigs.debug` in [apps/app/android/app/build.gradle](./apps/app/android/app/build.gradle) with a release `signingConfigs.release` block backed by an upload `.jks` keystore stored in GitHub Encrypted Secrets.

---

## Verification & Security Commands

Run the full validation suite from the repository root:

```bash
pnpm typecheck   # Strict TypeScript checks across all 4 workspaces
pnpm test        # Vitest unit, DB, API contract, and UI integration suites
pnpm build       # Bundles Hono API -> api/index.mjs + Vite dist -> apps/app/dist
pnpm cap:sync    # Rebuilds web bundle and syncs native Capacitor Android assets/plugins
```

Additional security & UI quality scans:

```bash
# Capacitor security scan (run from apps/app)
npx --yes @capgo/capgo-sec@latest scan -e "**/assets/public/**,dist/**"

# UI anti-slop & quality detector
npx --yes impeccable detect apps/app/src
```
