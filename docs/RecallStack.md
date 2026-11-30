# RecallStack — Complete Project Specification (Web + Android, Zero-Docker, Security-First)

## 1. Project Overview

**RecallStack** is a personal, cross-platform (Web + Android) note-taking, quick-hint, and learning-curve tracking application. It eliminates **capture friction** (saving 1-line CLI commands, bug fixes, and syntax reminders in under 3 seconds) and **retrieval decay** (resurfacing older concepts via spaced repetition and hybrid search).

### Core Pillars
1. **Dual-Mode Capture:**
   - **Quick Hints:** Title-less, tag-based, 5-second capture via `Ctrl+K` (Web) or a floating `+` Quick Capture sheet (Android).
   - **Deep Notes:** Full Markdown workspace with syntax-highlighted code blocks, architecture notes, and reference links.
2. **Hybrid Search & Auto-Related Notes:** Combines PostgreSQL Full-Text Search (exact CLI flags, error codes) with `pgvector` cosine similarity (meaning) via Reciprocal Rank Fusion (RRF). Automatically lists the top 5 related items inside every note.
3. **5-Minute Daily Refresh (SM-2 Spaced Repetition):** Resurfaces 3–5 due items daily. Rating recall (*Forgot*, *Hard*, *Fresh*) dynamically schedules the next review interval.
4. **Learning-Curve Tracker:** Tracks captures and reviews on a 365-day activity heatmap, categorizes topic maturity (`New` -> `Practicing` -> `Confident`), and flags stale topics untouched for 30+ days.

---

## 2. UI/UX Design Philosophy (Strictly Non-AI Aesthetic)

RecallStack must look and feel like a **precision developer tool / editorial notebook** (similar to Linear, Bear, or GitHub)—never like a generic AI wrapper.

### What to Avoid (Hard Rules)
- **No AI clichés:** Zero sparkle (`✨`) icons, no purple/cyan neon gradients, no glowing borders, no glassmorphism blur cards, and no chat-bubble interfaces.
- **No decorative animations:** Keep transitions snappy (`100ms–150ms` ease-out) and functional.

### Visual System
- **Palette (Flat, High-Contrast Dark Mode — Light Mode Optional):**
  - Canvas Background: `#0A0A0A`
  - Surface / Cards: `#121212`
  - Hairline Borders: `#242424` (1px solid, crisp separation instead of drop shadows)
  - Primary Accent (Streaks, active states, primary buttons): `#FF512E` (solid flat orange, no gradients)
  - Secondary Accent (Links, code tags): `#58A6FF`
  - Text Primary / Secondary / Muted: `#F2F2F2` / `#A3A3A3` / `#666666`
- **Typography:**
  - UI & Headings: `Inter` or system sans-serif (`-apple-system`, `Roboto` on Android)
  - Code Blocks, Hints & Timestamps: `JetBrains Mono` or `Fira Code`
- **Interaction Model:**
  - **Web:** Keyboard-first (`Ctrl+K` command palette for search and `> hint <tag>: <text>` capture).
  - **Android:** Thumb-first bottom navigation (`Home`, `Vault`, `Search`, `Tracker`) with a single-tap Quick Hint bottom sheet.

---

## 3. Shared Monorepo Architecture (Web + Mobile, Zero-Docker)

Use a **pnpm workspace monorepo** so Web (Next.js) and Mobile (Expo / React Native) share the exact same TypeScript types, SM-2 algorithm, validation schemas, and API client—with zero duplicated logic.

```text
recallstack/
├── .github/
│   └── workflows/
│       └── keep-alive.yml          # Pings /api/health every 5 days (prevents Supabase pause)
├── packages/
│   └── shared/                     # Shared code imported by both Web & Mobile
│       ├── src/
│       │   ├── types.ts            # Item, ReviewLog, TrackerStats interfaces
│       │   ├── sm2.ts              # SM-2 spaced repetition algorithm
│       │   ├── validation.ts       # Zod schemas for hints, notes, reviews
│       │   └── api-client.ts       # Typed fetch wrapper (attaches Supabase JWT)
│       └── package.json
├── apps/
│   ├── web/                        # Next.js (App Router) — Web UI + Secure Backend API
│   │   ├── src/
│   │   │   ├── app/
│   │   │   │   ├── api/            # Shared REST API consumed by BOTH Web & Android
│   │   │   │   │   ├── health/route.ts
│   │   │   │   │   ├── items/route.ts
│   │   │   │   │   ├── items/[id]/route.ts
│   │   │   │   │   ├── items/[id]/related/route.ts
│   │   │   │   │   ├── search/route.ts
│   │   │   │   │   ├── review/due/route.ts
│   │   │   │   │   ├── review/[id]/route.ts
│   │   │   │   │   ├── tracker/stats/route.ts
│   │   │   │   │   └── export/route.ts
│   │   │   │   ├── vault/page.tsx
│   │   │   │   ├── notes/[id]/page.tsx
│   │   │   │   ├── tracker/page.tsx
│   │   │   │   ├── login/page.tsx
│   │   │   │   └── page.tsx
│   │   │   ├── components/         # CommandPalette, QuickHintBar, DailyRefreshCard, Heatmap
│   │   │   └── lib/
│   │   │       ├── supabase-server.ts # Verifies Bearer JWT (Mobile) & Cookies (Web)
│   │   │       └── embeddings.ts      # Server-only Gemini embedding call
│   │   └── package.json
│   └── mobile/                     # Expo (React Native) — Android App
│       ├── app/                    # Expo Router screens
│       │   ├── (tabs)/
│       │   │   ├── index.tsx       # Home (Quick Hint + Daily Refresh)
│       │   │   ├── vault.tsx       # Filterable Hints & Notes
│       │   │   ├── search.tsx      # Hybrid Search
│       │   │   └── tracker.tsx     # Heatmap & Stale Topics
│       │   ├── notes/[id].tsx      # Note viewer/editor + Related Notes
│       │   └── login.tsx           # Auth + Biometric unlock
│       ├── lib/
│       │   ├── supabase-mobile.ts  # Supabase client backed by expo-secure-store
│       │   └── security.ts         # Biometric lock & screenshot protection helpers
│       ├── app.json                # Android security config & permissions
│       └── package.json
├── pnpm-workspace.yaml
└── package.json
```

---

## 4. Tech Stack (₹0 Free & Open-Source)

| Layer | Tool | Hosting / Free Tier |
| :--- | :--- | :--- |
| **Web + Shared API** | Next.js (App Router, TypeScript, Tailwind CSS) | **Vercel Hobby** (Git-push auto-deploy, HTTPS) |
| **Mobile App** | Expo (React Native, TypeScript, Expo Router) | **EAS Build Free Tier** or local Android Studio APK/AAB build |
| **Shared Logic** | `pnpm` workspaces + Zod | Local monorepo package (`@recallstack/shared`) |
| **Database & Auth** | PostgreSQL + `pgvector` + Supabase Auth | **Supabase Free** (500 MB DB, strict RLS) |
| **Embeddings** | `gemini-embedding-001` (768 dimensions) | **Google AI Studio Free Tier** (called strictly server-side) |

---

## 5. Security & Privacy Architecture (Android Compliance)

To pass Android security audits (OWASP MASVS, Google Play Protect, and static/dynamic analysis), enforce all of the following rules:

### 1. Zero Secrets in Client / APK Bundles
- **Never** put `GEMINI_API_KEY` or `SUPABASE_SERVICE_ROLE_KEY` in `apps/mobile` or `NEXT_PUBLIC_*` variables.
- The Android app only holds `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, and `EXPO_PUBLIC_API_BASE_URL` (your Vercel HTTPS URL).
- All embedding generation and hybrid search requests go through `apps/web/src/app/api/*`, where the server verifies the user's Supabase JWT before running any operation.

### 2. Hardware-Backed Token Storage (Android Keystore)
- **Never** store Supabase session tokens in `AsyncStorage` (unencrypted SQLite).
- Use **`expo-secure-store`** as the custom storage adapter for Supabase Auth on Android, which encrypts tokens using the **Android Keystore System** (`EncryptedSharedPreferences`).

### 3. Transport & Network Security (TLS 1.3 Only)
- Enforce HTTPS-only communication. In `apps/mobile/app.json`, disable cleartext HTTP traffic (`usesCleartextTraffic: false`).
- All API routes on Vercel automatically serve over HTTPS with HSTS.

### 4. Android OS Hardening & Privacy Controls
- **Disable ADB Backups:** Set `allowBackup: false` in Android config so private notes/tokens cannot be extracted via `adb backup`.
- **Code Obfuscation:** Enable ProGuard / R8 minification (`enableProguardInReleaseBuilds: true`) for Android release builds.
- **Minimal Permissions:** Request **zero** sensitive Android permissions (no location, contacts, camera, or storage access). Only `INTERNET` and optional `USE_BIOMETRIC`.
- **Biometric App Lock & Screen Privacy:**
  - Use `expo-local-authentication` (Fingerprint / Face Unlock) to lock the app when returning from the background.
  - Use `expo-screen-capture` (`usePreventScreenCapture()`) to enable Android's `FLAG_SECURE`, blocking screenshots and hiding app content in the Android Recents switcher.

### 5. Database & API Isolation
- **Strict Row Level Security (RLS):** Enabled on `items` and `review_logs`. Every query is scoped to `auth.uid() = user_id`.
- **Input Validation:** Every API route validates payloads using shared Zod schemas (`@recallstack/shared`) to block malformed inputs and oversized payloads.
- **No Third-Party Trackers:** Zero analytics SDKs, ad networks, or telemetry libraries.

---

## 6. Database Schema, RLS & Hybrid Search RPC

Run this SQL in the **Supabase SQL Editor**:

```sql
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    type VARCHAR(10) NOT NULL CHECK (type IN ('hint', 'note')),
    title TEXT,
    content TEXT NOT NULL,
    tags TEXT[] DEFAULT '{}',
    maturity VARCHAR(15) DEFAULT 'new' CHECK (maturity IN ('new', 'practicing', 'confident')),

    -- Spaced Repetition (SM-2)
    interval_days INT DEFAULT 1,
    ease_factor FLOAT DEFAULT 2.5,
    repetitions INT DEFAULT 0,
    next_review_at TIMESTAMPTZ DEFAULT NOW() + INTERVAL '1 day',
    last_reviewed_at TIMESTAMPTZ,

    -- Hybrid Search
    embedding VECTOR(768),
    search_vector TSVECTOR GENERATED ALWAYS AS (
        to_tsvector('english', coalesce(title, '') || ' ' || content)
    ) STORED,

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE review_logs (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    quality INT NOT NULL CHECK (quality BETWEEN 0 AND 5),
    reviewed_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_items_user_id ON items(user_id);
CREATE INDEX idx_items_next_review ON items(user_id, next_review_at);
CREATE INDEX idx_items_fts ON items USING GIN (search_vector);
CREATE INDEX idx_items_embedding ON items USING hnsw (embedding vector_cosine_ops);
CREATE INDEX idx_review_logs_user_date ON review_logs(user_id, reviewed_at);

-- Strict Row Level Security (RLS)
ALTER TABLE items ENABLE ROW LEVEL SECURITY;
ALTER TABLE review_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own items" ON items
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users manage own review logs" ON review_logs
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Hybrid Search RPC (FTS + pgvector via Reciprocal Rank Fusion)
CREATE OR REPLACE FUNCTION hybrid_search(
    query_text TEXT,
    query_embedding VECTOR(768),
    match_count INT DEFAULT 10,
    rrf_k INT DEFAULT 60
)
RETURNS TABLE (
    id UUID,
    type VARCHAR(10),
    title TEXT,
    content TEXT,
    tags TEXT[],
    maturity VARCHAR(15),
    score FLOAT
)
LANGUAGE sql
SECURITY INVOKER
AS $$ WITH full_text AS ( SELECT id, ROW_NUMBER() OVER (ORDER BY ts_rank_cd(search_vector, websearch_to_tsquery('english', query_text)) DESC) AS rank_ix FROM items WHERE user_id = auth.uid() AND search_vector @@ websearch_to_tsquery('english', query_text) LIMIT match_count * 2 ), semantic AS ( SELECT id, ROW_NUMBER() OVER (ORDER BY embedding <=> query_embedding) AS rank_ix FROM items WHERE user_id = auth.uid() AND embedding IS NOT NULL LIMIT match_count * 2 ) SELECT i.id, i.type, i.title, i.content, i.tags, i.maturity, (COALESCE(1.0 / (rrf_k + ft.rank_ix), 0.0) + COALESCE(1.0 / (rrf_k + s.rank_ix), 0.0))::FLOAT AS score FROM items i LEFT JOIN full_text ft ON i.id = ft.id LEFT JOIN semantic s ON i.id = s.id WHERE ft.id IS NOT NULL OR s.id IS NOT NULL ORDER BY score DESC LIMIT match_count; $$;
```

---

## 7. Shared Core Logic & Auth Bridge

### A. SM-2 Algorithm (`packages/shared/src/sm2.ts`)
Used identically by Web, Mobile, and API routes:

```ts
export interface SM2Input {
  quality: 1 | 3 | 5; // 1: Forgot, 3: Hard, 5: Fresh
  repetitions: number;
  intervalDays: number;
  easeFactor: number;
}

export function calculateSM2({ quality, repetitions, intervalDays, easeFactor }: SM2Input) {
  let nextReps = repetitions;
  let nextInterval = intervalDays;

  if (quality < 3) {
    nextReps = 0;
    nextInterval = 1;
  } else {
    if (repetitions === 0) nextInterval = 1;
    else if (repetitions === 1) nextInterval = 6;
    else nextInterval = Math.round(intervalDays * easeFactor);
    nextReps = repetitions + 1;
  }

  const nextEase = Math.max(
    1.3,
    easeFactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))
  );

  const nextReviewAt = new Date();
  nextReviewAt.setDate(nextReviewAt.getDate() + nextInterval);

  return {
    repetitions: nextReps,
    interval_days: nextInterval,
    ease_factor: Number(nextEase.toFixed(2)),
    next_review_at: nextReviewAt.toISOString(),
  };
}
```

### B. Secure Mobile Auth Storage (`apps/mobile/lib/supabase-mobile.ts`)
Stores JWTs inside Android Keystore via `expo-secure-store`:

```ts
import * as SecureStore from "expo-secure-store";
import { createClient } from "@supabase/supabase-js";

const ExpoSecureStoreAdapter = {
  getItem: (key: string) => SecureStore.getItemAsync(key),
  setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  removeItem: (key: string) => SecureStore.deleteItemAsync(key),
};

export const supabase = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!,
  {
    auth: {
      storage: ExpoSecureStoreAdapter,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  }
);
```

### C. Unified API Auth Helper (`apps/web/src/lib/supabase-server.ts`)
Allows the same Next.js API routes to authenticate both **Web** (HTTP-only cookies) and **Android** (`Authorization: Bearer <access_token>` header) while preserving Supabase RLS:
- If an `Authorization: Bearer <token>` header is present, initialize the Supabase client with that `Authorization` header and verify the user via `supabase.auth.getUser(token)`.
- Otherwise, read the session from HTTP-only cookies via `@supabase/ssr`.
- Reject any unauthenticated request with `401 Unauthorized`.

---

## 8. Environment Variables

### Web & API (`apps/web/.env.local` & Vercel Dashboard)
```env
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<supabase-anon-key>
GEMINI_API_KEY=<google-ai-studio-key>
```

### Mobile (`apps/mobile/.env`)
```env
EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<supabase-anon-key>
EXPO_PUBLIC_API_BASE_URL=https://<your-vercel-app>.vercel.app
```

---

## 9. Step-by-Step Build Roadmap

### Phase 1: Monorepo & Database Setup (Day 1–2)
1. Initialize `pnpm` workspace with `apps/web`, `apps/mobile`, and `packages/shared`.
2. Create the Supabase project, run the SQL schema (Section 6), and enable Email/Password Auth.
3. Build `@recallstack/shared` with `types.ts`, `sm2.ts`, `validation.ts`, and `api-client.ts`.

### Phase 2: Shared API & Web App (Week 1–2)
1. Implement the authenticated Next.js API routes (`/api/items`, `/api/search`, `/api/review/*`, `/api/tracker/stats`, `/api/export`, `/api/health`).
2. Wire server-side `gemini-embedding-001` (768 dims) into `POST /api/items`, `PATCH /api/items/[id]`, and `GET /api/search`.
3. Build the Web UI using the flat, non-AI dark palette:
   - Home Dashboard (Quick Hint Bar + 5-Minute Daily Refresh + 365-Day Heatmap).
   - Global `Ctrl+K` Command Palette (`cmdk`).
   - Vault (`/vault`), Split Note Editor + Related Sidebar (`/notes/[id]`), and Tracker (`/tracker`).

### Phase 3: Android App & Security Hardening (Week 3)
1. Scaffold Expo app in `apps/mobile` with Expo Router, `expo-secure-store`, `expo-local-authentication`, and `expo-screen-capture`.
2. Connect all mobile screens (`Home`, `Vault`, `Search`, `Tracker`, `Note Detail`) to `@recallstack/shared` and your live Vercel API.
3. Configure `apps/mobile/app.json` for Android security (`usesCleartextTraffic: false`, `allowBackup: false`, ProGuard/R8 enabled, minimal permissions).
4. Test biometric lock, screenshot blocking (`FLAG_SECURE`), and token persistence on a physical Android device.

---

## 10. Zero-Docker Deployment & Maintenance

### 1. Deploy Web + Shared API (Vercel)
1. Push the monorepo to GitHub.
2. Import the repository in **Vercel**, set **Root Directory** to `apps/web`, and add the three environment variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `GEMINI_API_KEY`).
3. Deploy. Every `git push origin main` updates both your Web app and the Mobile backend API automatically.

### 2. Build & Install Android App (Free, Zero-Docker)
- **Option A (Cloud Build — EAS Free Tier):**
  ```bash
  cd apps/mobile
  npx eas login
  npx eas build --platform android --profile preview
  ```
  Download the signed `.apk` directly to your phone (or `.aab` if publishing to Google Play).
- **Option B (100% Local Build):**
  ```bash
  cd apps/mobile
  npx expo prebuild --platform android
  cd android && ./gradlew assembleRelease
  ```

### 3. Prevent Supabase 7-Day Inactivity Pause
Add `.github/workflows/keep-alive.yml` to ping `/api/health` every 5 days:

```yaml
name: Keep Supabase Alive

on:
  schedule:
    - cron: '0 0 */5 * *'
  workflow_dispatch:

jobs:
  ping:
    runs-on: ubuntu-latest
    steps:
      - name: Ping Health Endpoint
        run: curl -f https://<your-vercel-app>.vercel.app/api/health
```