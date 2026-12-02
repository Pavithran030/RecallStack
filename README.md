# RecallStack

> **Capture fast. Retain permanently.**  
> An offline-first, cross-platform (**Web PWA + Android in one codebase**) notes, interactive checklist, notebook, and spaced-repetition studio (**SM-2 & FSRS-6**) built for everyday ideas, study, reading, work, and optional technical reference.

---

## Table of Contents

1. [Core Capabilities](#core-capabilities)
2. [Architecture](#architecture)
3. [Monorepo Structure](#monorepo-structure)
4. [Tech Stack](#tech-stack)
5. [Guide to Run Locally](#guide-to-run-locally)
6. [Deployment & Android Release](#deployment--android-release)
7. [Verification Commands](#verification-commands)

---

## Core Capabilities

- **Quick Capture & Templates (`Ctrl+K` / Mobile `+` Button)**: Capture notes, interactive `- [ ]` checklists, book highlights, study cards, meeting notes, and optional reference blocks with live Markdown formatting, collection organization, pins, and optional **Private** isolation.
- **Offline-First Storage & Sync v2**: Persists immediately to IndexedDB on Web and encrypted SQLCipher (`@capgo/capacitor-fast-sql` + Keystore key) on Android, syncing incrementally via push batches, cursor pull with deleted tombstones, and 3-way conflict resolution.
- **Hybrid Search (FTS + Trigram + Vector RRF)**: Combines weighted PostgreSQL `'english'` + `'simple'` Full-Text Search, `pg_trgm` similarity, and `768`-dimension Gemini `halfvec` embeddings via Reciprocal Rank Fusion (`semanticDegraded` automatic fallback when AI is offline or omitted).
- **Spaced Repetition (`SM-2` & `FSRS-6`)**: Focused distraction-free review deck (`Space` show answer; `1` Again, `2` Hard, `3` Good) showing predicted intervals for both SM-2 and FSRS-6 schedulers.
- **Progress & Notebooks**: Pin notes, filter by notebook Collection or Checklists, track daily streaks, view a 12-week SVG activity heatmap, mastery distribution (`new`, `practicing`, `relearning`, `confident`), and overdue queue (`> 14 days`).
- **Hardened Security**: Invite-only sign-up guard, Postgres-backed rate limits, Origin CSRF protection on cookie mutations, regex secret scanning before Gemini calls, account hard deletion (`DELETE /api/account`), Android `FLAG_SECURE` runtime toggle, and loopback-only Android `network_security_config.xml`.

---

## Architecture

See [docs/architecture.md](./docs/architecture.md) and architecture decision records in [docs/adr/](./docs/adr/).

---

## Monorepo Structure

```text
RecallStack/
├── apps/
│   ├── api/                 # Hono API, Better Auth setup, Gemini embeddings, tsup bundler -> api/index.mjs
│   └── app/                 # Unified Web PWA + Capacitor Android Material UI v9 app
│       └── android/         # Hardened Capacitor Android native project (R8, Keystore, FLAG_SECURE)
├── packages/
│   ├── db/                  # Drizzle schema, Neon HTTP client, custom SQL triggers & RPC migrations
│   └── shared/              # Pure domain types, SM-2 + FSRS-6 schedulers, parser, Zod schemas, 3-way merge
├── docs/                    # Architecture guide, ADRs, deployment guide
├── .github/workflows/       # ci.yml (lint/typecheck/test/build/capsec) + android-release.yml (v* APK release)
├── vercel.json              # Vercel static output, /api/* rewrites & strict security headers
└── .env.example             # Environment variable contract
```

---

## Tech Stack

| Category | Technology |
| :--- | :--- |
| **Package Manager** | `pnpm` `12.23.0` workspace (`node >= 22`) |
| **Frontend UI** | React 19, TypeScript 5.9, Vite 8, Material UI v9 (`@mui/material@9.6`, CSS Theme Variables), self-hosted Literata, Hanken Grotesk & JetBrains Mono, `vite-plugin-pwa`, `react-markdown` + `remark-gfm` |
| **Mobile Wrapper & Plugins** | Capacitor 8 (`@capacitor/android`, `@capacitor/app`, `@capacitor/network`, `@capacitor/filesystem`, `@capacitor/share`, `@capgo/capacitor-fast-sql`, `@capgo/capacitor-native-biometric`, `@capgo/capacitor-privacy-screen`) |
| **Local Storage** | IndexedDB (Web), encrypted SQLCipher via `@capgo/capacitor-fast-sql` (Android Keystore key) |
| **Backend API** | Hono `4.13`, Vercel Functions (`@vercel/functions`), bundled with `tsup` |
| **Authentication** | Self-hosted `better-auth` (`emailAndPassword` + `bearer()` plugin) with invite-only default |
| **Database** | Neon Serverless Postgres (`@neondatabase/serverless`), Drizzle ORM (`0.45.x`), `pgvector` (`halfvec(768)`), `pg_trgm` |
| **Embeddings** | Google GenAI (`@google/genai`) `gemini-embedding-001` (`768` dimensions) + daily quota & SHA-256 race guard |
| **Testing & Audits** | Vitest 5, PGlite WASM Postgres, `fake-indexeddb`, `sql.js` WASM SQLite, Testing Library, Playwright Core + Axe, ESLint, `@capgo/capgo-sec` |

---

## Guide to Run Locally

### Prerequisites

- **Node.js** `>= 22.0.0`
- **pnpm** `12.x` (`corepack enable pnpm`)
- Zero Docker required for local dev or tests.

### 1. Install Dependencies

```bash
pnpm install
```

### 2. Standalone Local Vault Mode (Zero Env Vars Needed)

```bash
pnpm dev:app
```

Open `http://localhost:5173`. Starter universal notes (Reading highlights, Kitchen sourdough checklist, Language study cards, Work planning, and Reference formulas) seed locally in IndexedDB.

### 3. Full Stack (Frontend + Hono API + Neon Postgres)

1. Copy `.env.example` to `.env` and populate `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL=http://localhost:8787`, `INVITE_CODE` (or `ALLOW_PUBLIC_SIGNUP`), and optional `GEMINI_API_KEY`.
2. Apply Drizzle migrations (`pgvector`, `pg_trgm`, weighted FTS triggers, `submit_review_tx`, `rate_limits`, `client_errors`):
   ```bash
   pnpm db:migrate
   ```
3. Run both servers (Vite proxies `/api/*` to `:8787`):
   ```bash
   pnpm dev:api
   pnpm dev:app
   ```

---

## Deployment & Android Release

- See [docs/deployment_guide.md](./docs/deployment_guide.md) for Vercel & Neon production setup.
- Pushing a version tag (`git tag v0.2.0 && git push origin v0.2.0`) triggers [.github/workflows/android-release.yml](./.github/workflows/android-release.yml) to assemble an R8-minified APK and attach it to a GitHub Release. Set GitHub Actions variable `VITE_API_BASE_URL` to your production API origin and add optional Android keystore secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) for release signing.

---

## Verification Commands

```bash
pnpm lint        # ESLint + strict Capacitor boundary checks
pnpm typecheck   # TypeScript strict mode across all 4 workspaces
pnpm test        # Shared, PGlite Postgres, API parity, LocalStore (IDB + sql.js), Sync v2 & UI suites
pnpm build       # Builds api/index.mjs + apps/app/dist (PWA)
pnpm cap:sync    # Rebuilds web assets and syncs Capacitor Android plugins
```
