# RecallStack — Redesign, Fix Register & Restructure Plan

> **Based on**: `architecture_and_ui_design.md` (your current spec) + fresh research done on 2026-12-01.
> **Goal**: (1) a simple, minimalist Material UI front end, (2) every loophole/error found in the current design fixed, (3) a phased plan you can execute one session at a time, (4) the skills you need to do it efficiently.
>
> **Honest scope note**: I reviewed your *spec*, not your source code. Every finding below is a defect in the design as written, or a risk that follows directly from it. Items marked **[verify]** depend on how the code actually behaves — check them with the one-line test given before you spend time on the fix.

> **Project constraints (revision 2)**: no Docker anywhere (dev, test, CI, deploy) and only free services. §6.7 gives the concrete shared-data solutions, §6.8 the free, Docker-free stack. Where revision 1 mentioned Testcontainers or paid options, this revision replaces them.

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Research Findings (what is true today)](#2-research-findings-what-is-true-today)
3. [What to Keep](#3-what-to-keep)
4. [Fix Register — Loopholes & Errors](#4-fix-register--loopholes--errors)
5. [New UI: Minimal Material UI Design](#5-new-ui-minimal-material-ui-design)
6. [Target Architecture & Restructure](#6-target-architecture--restructure)
7. [Phased Execution Plan](#7-phased-execution-plan)
8. [Skills You Need (and how to use them)](#8-skills-you-need-and-how-to-use-them)
9. [Definition of Done, Test Plan & Risks](#9-definition-of-done-test-plan--risks)
10. [Appendix — Code & SQL Snippets](#10-appendix--code--sql-snippets)
11. [Sources](#11-sources)

---

## 1. Executive Summary

**Why the current result feels wrong.** The UI spec is a custom dark "engineering workstation": hand-built tokens, Tailwind v4 utility styling, GSAP Flip animation, a bright orange accent, 6 top-level destinations and a Home screen with five competing widgets. Nothing is *broken* about that, but it is a lot of bespoke surface area for one developer to keep consistent, and it gives you no light theme, weak accessibility defaults, and no ready-made components for dialogs, menus, snackbars or inputs.

**What changes**

| Area | Now | New |
| :--- | :--- | :--- |
| UI library | Tailwind v4 + custom CSS tokens + GSAP | **Material UI v9** (`@mui/material`) with one theme file, light + dark |
| Navigation | 6 destinations (Home, Vault, Search, Review, Tracker, Security) | **4 destinations**: Today, Vault (search built in), Progress, Settings |
| Home | 5 widgets | **One action** (capture) + **one number** (cards due) + recent list |
| Look | Dark only, orange accent, 1px hairlines | Neutral surfaces, one calm accent, outlined (flat) components, system light/dark |
| Motion | GSAP + Flip | MUI `Fade` / `Collapse` only, off under `prefers-reduced-motion` |
| Sync | Push-only outbox, `local-<uuid>` → server UUID swap | **Client-generated UUIDv7**, push **and pull** (change feed + tombstones) |
| Review | SM-2, server-stamped time | SM-2 now (fixed), optional **FSRS** (`ts-fsrs`) later |
| Security | Auth rate-limit only; no CSP; plaintext local DB | Per-user limits, CSP, encrypted local DB on Android, input caps |

**The 10 most important fixes** (all detailed in §4)

1. **No pull sync** — other devices never learn about edits/deletes (S-01).
2. **`#tag` parsing corrupts code** — `#include`, `#!/bin/bash`, `#fff` get eaten as tags (P-01).
3. **"Stale" alert is wrong for mastered cards** — a confident card with a 60-day interval is "stale" after 30 days by design (R-01).
4. **Offline reviews are stamped with sync time** — streaks and next-review dates are wrong (R-02).
5. **Optional `expectedVersion`** — silent lost updates (S-03).
6. **Rate limiting only on auth/search** — `POST /items` and `/related` call Gemini and cost you money (SEC-02).
7. **Local database is plaintext** — biometric lock only guards the UI (SEC-05).
8. **Fast SQL's local HTTP protocol vs. your "no cleartext" rule** — may break SQLite on Android (A-01).
9. **Embedding failures are never retried; stale embeddings can overwrite fresh ones** (E-02, E-03).
10. **`/api/health` hits Neon** — an uptime monitor keeps compute awake and burns your free CU-hours (O-01).

---

## 2. Research Findings (what is true today)

| Topic | Finding (as of Dec 2026) | Consequence for RecallStack |
| :--- | :--- | :--- |
| **Material UI** | **v9.0 is the current stable major** (April 2026). v9 removes `GridLegacy`, removes deprecated system props from `Box`/`Stack`/`Typography`, and raises browser targets (Chrome 117, Safari 17). Theme uses CSS variables + `colorSchemes`. A coming release drops Emotion. | Build on v9. Use `Grid` with the `size` prop (no `item`/`xs=`), use `sx` instead of `<Box mt={2}>`. Add a WebView-version check on Android (see A-06). |
| **MUI X** | MUI X pricing/licensing is changing in 2026. | Use **core `@mui/material` only**. Do not depend on MUI X Pro/Premium. Keep your own SVG heatmap. |
| **Capacitor 8** | Requires Node 22+, JDK 21, Android Studio Otter; `minSdk 24`, `targetSdk 36`, AGP 8.13. Edge-to-edge is **forced**; the built-in `SystemBars` plugin + CSS `env()` / `--safe-area-inset-*` replaces margin handling. | Your spec already matches this (Node 22, Java 21, `SystemBars`). Keep it. Plugin majors must match Capacitor major (all plugins `8.x`). |
| **`@capgo/capacitor-fast-sql`** | Native SQLite exposed through a **local HTTP server** (custom protocol, not the normal bridge). Its README tells you to set `usesCleartextTraffic="true"` "if needed". It supports **SQLCipher encryption** (`encrypted`, `encryptionKey`) and has a web mode (sql.js/WASM). | Conflicts with your `usesCleartextTraffic="false"` → A-01. Encryption is available → SEC-05. |
| **Gemini embeddings** | `gemini-embedding-001` is still the text model; `gemini-embedding-2` is the new **multimodal** model (different vector space). `001` supports `output_dimensionality` (768 is a common choice). For dims other than 3072, **normalize** vectors. `task_type` exists (`RETRIEVAL_DOCUMENT`, `RETRIEVAL_QUERY`, …). | Store `embedding_model`; use task types; normalize; never mix models in one column (E-01, E-04). |
| **Neon Free** | Per project: **100 CU-hours/month**, **1 GB storage**; compute **scales to zero after 5 min and that cannot be disabled on Free**; wake-up ≈ a few hundred ms. | Health checks must not touch the DB (O-01). Cap item sizes (SEC-06). |
| **Vercel Hobby** | Function default and max duration is **300 s** with Fluid compute. Hobby is **non-commercial, personal use only**. | Your `maxDuration: 30` is fine. If RecallStack ever goes commercial, move to Pro. |
| **Better Auth + Capacitor** | Documented pattern: add `https://localhost` (Android) / `capacitor://localhost` (iOS) to `trustedOrigins`, use the **bearer** plugin, **expose `set-auth-token`** via CORS. Better Auth already validates `Origin`/`Referer` against `trustedOrigins` and uses Fetch Metadata headers for CSRF. | Your flow matches. Prefer Better Auth's built-in CSRF instead of a second custom Origin check (SEC-04). |
| **Spaced repetition** | **FSRS** (Free Spaced Repetition Scheduler) is the modern open alternative to SM-2; the `ts-fsrs` package implements FSRS v6 and runs in browser/edge. Published benchmarks show it predicts recall far better than SM-2, and SM-2 suffers from "ease hell" (ease only ever drops). | Fix SM-2 now; offer FSRS as an optional Phase 5 (R-04). |

---

## 3. What to Keep

These decisions in your spec are sound — do **not** rewrite them:

- Local-first writes (`<50 ms`) + outbox with coalescing.
- `packages/shared` as the single source of types, validation, SM-2 and parser.
- Idempotency keys (`clientId`, `review idempotencyKey`) and the `submit_review_tx` PL/pgSQL transaction.
- Cookie (web) vs Bearer (Android) split with `set-auth-token` in the Android Keystore.
- Soft deletes + partial indexes; DTO mapper that never leaks `embedding`/`search_vector`.
- Hybrid search with RRF and a graceful no-embedding fallback.
- `.md` / `.json` export; Android hardening (`allowBackup=false`, R8, privacy screen).

---

## 4. Fix Register — Loopholes & Errors

Severity: **P0** = data loss / security / money, fix first · **P1** = wrong behaviour users will notice · **P2** = hardening / polish.

### 4.1 Sync & Data Integrity

| ID | Sev | Problem | Fix |
| :--- | :--- | :--- | :--- |
| **S-01** | P0 | **No pull sync.** The spec only describes pushing the outbox. `GET /api/items` has no `since` cursor and soft-deleted rows are filtered out, so a second device never learns about edits or **deletions**. | Add `GET /api/sync?cursor=` returning changed items **including tombstones** (`deleted_at`), keyset-ordered by `(updated_at, id)`. Client pulls on start, resume, online and after each push. Apply each change idempotently by `(id, version)`. Re-read with a ~5 s overlap window to avoid missing late commits. Soft-delete wipes the content and keeps a tiny tombstone forever (`id`, `version`, `deleted_at`), so nothing ever needs purging. Return `410 CURSOR_INVALID` only for a malformed cursor → full resync. (Full spec §6.7.1, contract §10.4.) |
| **S-02** | P1 | **`local-<uuid>` → Postgres UUID swap** across items *and* every pending outbox row is fragile: open editors, route URLs, review rows and in-flight requests all hold the old id. | **Generate UUIDv7 on the client and use it as the real `id` forever.** Server accepts the client id. Delete the swap logic; keep `clientId` only if you need it for legacy rows. |
| **S-02b** | P1 | If the client supplies ids, user A could submit an id that user B already owns; a `409` would reveal it exists. | Unique `(user_id, id)`; on any id collision return a generic `409 ID_UNAVAILABLE` (no ownership hint). |
| **S-03** | P0 | `expectedVersion?` is **optional** on `PATCH` → omitting it silently overwrites newer data (lost update). | Make it **required**. On `409 VERSION_CONFLICT` return the server copy; the client shows a conflict sheet: *Keep mine / Keep theirs / Save mine as copy*. Coalescing must carry the **base version** of the first queued edit. |
| **S-04** | P1 | Offset pagination (`limit/offset`) on a list that changes underneath → duplicates/gaps. | Keyset pagination `(updated_at DESC, id DESC)`. |
| **S-05** | P1 | "Local Cache reset" / "Sign out" can **discard unsynced outbox rows**. | Block with a dialog showing the pending count; offer *Sync now*, *Export unsynced*, or *Discard anyway* (typed confirmation). |
| **S-06** | P1 | Web IndexedDB can be **evicted** by the browser under storage pressure. | Call `navigator.storage.persist()` after first save; show a one-time notice if denied; surface unsynced count in the UI. |
| **S-07** | P2 | Two local stores (IndexedDB on web, SQLite on Android) = two bug surfaces. | Keep both behind one `LocalStore` interface and run **one shared contract test suite** against both adapters. |

### 4.2 Security

| ID | Sev | Problem | Fix |
| :--- | :--- | :--- | :--- |
| **SEC-01** | P0 | Sign-up is open and each created item triggers a paid Gemini call → anyone can burn your quota. | **Invite-only sign-up** (free, no email provider needed, see §6.8); per-user daily embedding budget (e.g. 500/day); stop embedding when exceeded (items stay searchable by keyword). Email verification only if you later open public sign-up and add a free email tier. |
| **SEC-02** | P0 | Rate limits exist only on `/api/auth/*` and `/api/search`. `POST /items`, `PATCH`, `/related`, `/review`, `/export` are unlimited. | Per-user limits on every route (e.g. writes 120/min, related 30/min, export 5/hour). **[verify]** If `rate-limit.ts` is in-memory, it is **per serverless instance and ineffective** — store counters in Postgres (§10.3) or Better Auth's database storage. |
| **SEC-03** | P1 | No password-reset, account-deletion or data-wipe flow (the `verification` table exists but no email path is specified). | Add `DELETE /api/account` (hard-deletes user, items, logs), and a visible "Delete my data" in Settings. Password reset: admin script (`pnpm admin:reset-password <email>`) for invite-only; email forgot-password only with a free email tier (§6.8). |
| **SEC-04** | P1 | Custom Origin/CSRF check duplicates Better Auth's own. What happens when a cookie-authenticated mutation has **no `Origin`**? | Rely on Better Auth's CSRF + `trustedOrigins`; for your own routes **deny cookie-auth mutations with a missing/untrusted Origin**; set cookies `SameSite=Lax`, `Secure`, `HttpOnly`. Add a test for the missing-Origin case. |
| **SEC-05** | P0 | **Local data is plaintext.** Biometric lock only gates the UI; on a rooted device or backup extraction the SQLite file is readable. | Android: open Fast SQL with `encrypted: true`, key generated once and stored in the Keystore; wipe on repeated auth failure option. Web: document that IndexedDB is not encrypted. |
| **SEC-06** | P1 | No size limits listed → one huge note can fill your 1 GB Neon free storage or time out embeddings. | Zod caps in `packages/shared`: title ≤ 200, content ≤ 50 000 chars, code ≤ 20 000, tags ≤ 20 (each ≤ 32), items per user ≤ 20 000, request body ≤ 256 KB. |
| **SEC-07** | P1 | Only 3 response headers are set; **no CSP**. With a Bearer token reachable from JS (Android) an XSS is serious. | Add CSP, `Permissions-Policy`, HSTS (§10.5). Keep Markdown rendering **without raw HTML** (no `rehype-raw`), allow only `http(s)/mailto` links, add `rel="noopener noreferrer"`. |
| **SEC-08** | P2 | Isolation is enforced only by `WHERE user_id = ?` in app code. | Wrap repository access in a `scoped(userId)` factory so a query without `userId` cannot be written; add a test that greps repository SQL for `user_id`. Optional later: Postgres RLS. |
| **SEC-09** | P2 | `neon.ts` has `auth: true` while you also run your own Better Auth. | **[verify]** Make sure you are not provisioning two auth systems; pick one source of truth. |
| **SEC-10** | P1 | Private notes (and pasted tokens/keys) are sent to a third-party embedding API. | Per-item **"Private (no AI index)"** flag; a pre-embed **secret scanner** (AWS keys, `ghp_…`, `sk-…`, JWTs, private-key blocks) that skips embedding and warns; check the Gemini API terms for how data from your tier is handled and write that in Settings. |

### 4.3 Search, Embeddings & Database

| ID | Sev | Problem | Fix |
| :--- | :--- | :--- | :--- |
| **E-01** | P1 | 768-dim vectors are truncated from the model's 3072 dims but not normalized; no `task_type`. | Normalize (L2) before storing; use `RETRIEVAL_DOCUMENT` for items and `RETRIEVAL_QUERY` for search text. |
| **E-02** | P0 | `waitUntil` embedding has **no retry**. Rows stuck at `failed`/`pending` (cold kill, quota, timeout) never become searchable semantically. | On each `/api/sync` call, `waitUntil` re-embed up to N (e.g. 5) of that user's `pending`/`failed` rows with back-off, honoring the daily budget. No cron required. |
| **E-03** | P1 | **Race:** PATCH while an earlier embed is in flight → the old embedding overwrites the new one. | Write embeddings with `UPDATE … WHERE id=$1 AND embedding_content_hash = $hash` (or `version = $v`). Store the hash of the embedded text. |
| **E-04** | P1 | No record of which model produced a vector; migrating to `gemini-embedding-2` later would silently mix incompatible spaces. | Add `embedding_model` column; re-embed all rows when changing models. |
| **E-05** | P2 | Embedding text = title+tags+content+code with no length guard. | Truncate to the model's input limit before sending (~2 048 tokens). |
| **E-06** | P1 | Trigram index exists only on `title`, but the spec says title/**code** trigram matching → code matches are sequential scans. | Add a partial trigram index on `code_snippet` or drop code from the trigram branch. Check with `EXPLAIN (ANALYZE, BUFFERS)`. |
| **E-07** | P2 | Partial HNSW index is only used if the query repeats the same predicate; HNSW + `WHERE user_id` post-filters and can return too few rows. | Repeat `deleted_at IS NULL AND embedding_status='ready'` literally in the query; enable `hnsw.iterative_scan`. For a personal vault (<~10 k rows) an **exact scan is fast enough — drop HNSW until you need it**. |
| **E-08** | P1 | Custom SQL (`0001`, `0002`) lives outside the Drizzle migration history → drift risk. | Move both into Drizzle **custom migrations** so there is one ordered history; run migrations in CI/deploy, never at request time. |

### 4.4 Review (SM-2) & Tracker

| ID | Sev | Problem | Fix |
| :--- | :--- | :--- | :--- |
| **R-01** | P0 | **Stale = `daysBetween(lastReviewedAt ?? createdAt) ≥ 30`.** A *confident* card with a 60-day interval will always be flagged "stale" — by design it is not due yet. | Redefine: **Neglected = `next_review_at < now() − 14 days`** (overdue by two weeks). Rename the UI to "Overdue". Never-reviewed items are "New", not stale. |
| **R-02** | P0 | `submit_review_tx` uses server `NOW()`. A review done offline on Monday but synced Wednesday is stamped Wednesday → wrong streak, wrong next-review. | Send `reviewedAt` (client clock) in the payload; server clamps it to `[now − 14 days, now]` and uses it for the log, `last_reviewed_at` and interval math. |
| **R-03** | P1 | A forgotten *confident* item drops to mastery `new`, which is misleading; no daily cap, no interval cap, no fuzz. | Add mastery `relearning` (or keep `practicing`); cap new cards/day (e.g. 10) and reviews/session (25 already); cap max interval (e.g. 365 d); add ±5 % fuzz. |
| **R-04** | P2 | SM-2's ease only falls ("ease hell"). | Optional Phase 5: migrate to **FSRS** (`ts-fsrs`), map *Forgot/Hard/Fresh* → *Again/Hard/Good*. Seed existing cards from SM-2 state; keep logs. |
| **R-05** | P1 | Offline replay of a review for an item that was edited/deleted elsewhere is not specified. | Server returns `404`/`409`; the client **drops** that outbox row and refreshes the item (never retries forever). |
| **R-06** | P2 | Define what counts as a streak "event" (capture? review? either?). | Decide and document: recommended = **a day with ≥1 review or ≥1 capture**. |

### 4.5 Parser (Quick Capture)

| ID | Sev | Problem | Fix |
| :--- | :--- | :--- | :--- |
| **P-01** | P0 | Tags are extracted with `#word` — but a developer vault is full of `#include`, `#!/bin/bash`, `color: #fff`, `# comment`. These get stripped from code or turned into tags. | **Only the trailing run of `#tag` tokens at the end of the line is tags.** If the snippet is wrapped in backticks, backticks win and nothing inside is parsed. Tests in §10.6. |
| **P-02** | P1 | `->` appears in real code (`a->b`, `=>` etc.). | Split on the **first ` -> ` (space-delimited)** only; the remainder is code. |
| **P-03** | P2 | Live preview parses on every keystroke. | Debounce 80 ms; memoize. |

### 4.6 Android, Web Platform & Delivery

| ID | Sev | Problem | Fix |
| :--- | :--- | :--- | :--- |
| **A-01** | P0 | Fast SQL talks to a **local HTTP server**; you set cleartext **off** globally. **[verify]** On a real device, run a write+read with the release APK. | If it fails, allow cleartext **only for loopback** via `domain-config` (`localhost`, `127.0.0.1`) in `network_security_config.xml` (§10.5). Confirm the plugin protects its local port with a per-session token. |
| **A-02** | P1 | `PrivacyScreen.enabled: true` in config **and** a Settings toggle → the toggle cannot truly turn it off. | Config default `false`; set at runtime from the saved setting. |
| **A-03** | P1 | The "Release APK" in CI is probably unsigned; Play Store needs a signed **AAB**. | Add signing (keystore in GitHub Secrets), `assembleRelease`, `versionCode = github.run_number`, publish the APK to **GitHub Releases** (free). Build an AAB only if you ever pay for a Play Store account. |
| **A-04** | P1 | No Android **back-button** handling listed. | `@capacitor/app` `backButton` listener: close dialog → pop route → exit on root with double-back. |
| **A-05** | P2 | Hand-written `public/sw.js` risks serving stale builds. | Use `vite-plugin-pwa` (Workbox), exclude `/api/*`, show an "Update available — Reload" `Snackbar`. Keep SW **off** on native (you already do). |
| **A-06** | P1 | MUI v9 targets Chrome 117+. Old Android System WebView builds may fail. | On startup read the WebView version; if below the supported one, show a full-screen "Update Android System WebView" message instead of a blank page. |
| **A-07** | P2 | White text on your orange `#FF512E` is only **≈3.3 : 1** contrast (WCAG AA needs 4.5 : 1 for normal text). | New palette is chosen for ≥ 4.5 : 1 (§5.2). Review/rating states get **text + icon**, not colour alone. |

### 4.7 Operations, CI & Tests

| ID | Sev | Problem | Fix |
| :--- | :--- | :--- | :--- |
| **O-01** | P0 | `GET /api/health` runs `SELECT 1` on Neon. Any uptime monitor pinging it keeps compute awake 24/7 and can exhaust the 100 CU-hours. | `/api/health` = **no DB**; `/api/health?deep=1` = DB check (manual only, rate-limited). |
| **O-02** | P1 | No error tracking, request IDs or structured logs. | Add a request-id middleware + JSON logs; Sentry (free tier) on web, API, and Capacitor. |
| **O-03** | P1 | Test coverage is thin for the risky parts: 2 UI tests, no sync-failure tests, no migration tests, no E2E. | Add: sync-engine tests with failure injection (offline, 409, 5xx, duplicate replay), DB tests on **PGlite (WASM Postgres, no Docker) or a Neon branch**, Playwright E2E for capture → sync → second-device pull → review (§9). |
| **O-04** | P2 | No scheduled backup reminder. | In Settings show "Last export: N days ago" and nudge after 30 days. |
| **O-05** | P2 | CI doesn't gate on bundle size or a11y. | Add `size-limit` budget and `@axe-core/playwright` smoke on each screen. |

---

## 5. New UI: Minimal Material UI Design

### 5.1 Design principles

1. **One primary action per screen.** Today = capture. Vault = find. Review = reveal. Progress = look. Settings = configure.
2. **Content first, chrome last.** Lists, not card grids. No shadows (`elevation 0`), 1 px dividers, generous whitespace (8 px grid, content 16–24 px padding).
3. **One accent colour.** Everything else is neutral. Status uses MUI semantic colours **plus a text label and icon**.
4. **System light/dark**, switchable in Settings (System / Light / Dark).
5. **Boring motion.** `Fade` and `Collapse` ≤ 150 ms; everything respects `prefers-reduced-motion`. No GSAP.
6. **Touch first.** Minimum 44–48 px targets; bottom navigation on phones; full-screen dialogs on phones.
7. **Every screen has four states designed**: loading (Skeleton), empty (icon + one sentence + one button), error (Alert + Retry), offline (small chip, never a blocker).

### 5.2 Theme (one file: `apps/app/src/theme/theme.ts`)

Neutral surfaces + a calm teal accent. Contrast targets: body text ≥ 4.5 : 1, large text/UI ≥ 3 : 1 — **verify the final hexes with a contrast checker** before shipping.

| Token | Light | Dark | Use |
| :--- | :--- | :--- | :--- |
| `background.default` | `#FAFAF9` | `#0F1115` | App canvas |
| `background.paper` | `#FFFFFF` | `#161A20` | Lists, dialogs, cards |
| `divider` | `#E7E5E4` | `#262B33` | The only "border" |
| `text.primary` | `#1C1917` | `#ECEFF4` | Body |
| `text.secondary` | `#57534E` | `#A3ABB8` | Metadata |
| `primary.main` | `#0B6B5D` | `#7DD3C0` | Buttons, active nav, focus ring |
| `primary.contrastText` | `#FFFFFF` | `#06231D` | Text on primary (≈6 : 1 on light) |
| `success / warning / error` | MUI defaults, darkened for light mode | MUI defaults | Confident / Practicing / Overdue-Forgot |
| Mono font | `JetBrains Mono Variable` | same | Code, tags, shortcuts |
| Sans font | `Inter Variable` | same | Everything else |

Self-host fonts with `@fontsource-variable/inter` and `@fontsource-variable/jetbrains-mono` (no external requests; works offline in Capacitor). The full `theme.ts` is in **§10.1**.

### 5.3 Information architecture (6 → 4 destinations)

```mermaid
flowchart LR
  Today["Today (capture + due + recent)"] -->|"Start review"| Review["Review (full screen, no nav)"]
  Today -->|"tap item"| Item["Item (read / edit / related)"]
  Vault["Vault (search + filters + list)"] --> Item
  Progress["Progress (streak, heatmap, mastery, overdue)"] --> Vault
  Settings["Settings (account, appearance, data, security)"]
  FAB["Quick capture (Ctrl/Cmd+K or FAB)"] -.-> Today
```

| Old screen | New home |
| :--- | :--- |
| Home dashboard | **Today** (simplified) |
| Search | Search field at the top of **Vault**; `Ctrl/Cmd+K` palette still works anywhere |
| Review | Full-screen route `/review` (bottom nav hidden) launched from Today |
| Tracker | **Progress** |
| Security / Sync | **Settings** |
| Note detail & editor | `/item/:id` (read mode default; Edit toggles) |

### 5.4 Layout shell

```text
DESKTOP (≥ 900px)                                  PHONE (< 900px)
+-----------+--------------------------------+     +-------------------------------+
| RecallStack|                               |     | Today                  [sync] |  <- AppBar (flat)
| ---------- |   <Container maxWidth="md">   |     +-------------------------------+
| Today      |        page content           |     |                               |
| Vault      |                               |     |        page content           |
| Progress   |                               |     |                               |
| ---------- |                               |     |                         ( + ) |  <- Fab
| Settings   |                               |     +-------------------------------+
| ● Synced   |                               |     | Today | Vault | Progress | ⚙  |  <- BottomNavigation
+-----------+--------------------------------+     +-------------------------------+
```

- Desktop: permanent `Drawer` (220 px, `variant="permanent"`), `Container maxWidth="md"` for readable line length.
- Phone: `BottomNavigation` (4 items) + `Fab` for capture. Safe areas via `padding-bottom: env(safe-area-inset-bottom)` (Capacitor 8 `SystemBars` inset CSS variables).
- Breakpoint switch with `useMediaQuery(theme.breakpoints.up('md'))`.

### 5.5 Screens

**Today** — answers "what do I do now?"

```text
Good evening                                   (Typography h5)
+--------------------------------------------------+
| >_  Quick add…  "hint git: undo commit -> `git…` |  (TextField, live chips below)
+--------------------------------------------------+
  [HINT] [#git] [#cli]                               (Chip row, appears while typing)

+--------------------------------------------------+
| 3 cards due                       [ Start review ]|  (Paper variant="outlined")
| 🔥 3-day streak                                   |
+--------------------------------------------------+
Recent                                       View all
 ▸ Undo last commit keep staged     HINT  · 2d
 ▸ pgvector halfvec(768)            NOTE  · 1d
```
The "overdue" `Alert` (severity `info`) appears **only** when overdue items exist.

**Vault** — `TextField` (search icon, clear button) → filter `Chip`s (`All · Hints · Notes · Overdue`) → tag chips (horizontal scroll, top 12) → `List` of `ListItemButton` rows. Virtualize beyond ~200 rows. Result rows show a small match-reason `Chip` only while a query is active.

**Item** — Header (title, type, mastery `Chip`), `Tabs` *Read / Edit* (replaces split preview), Markdown view, code in a flat monospace `Paper` with a copy `IconButton`. **Related (Top 5)**: right column on desktop, `Accordion` under content on phone.

**Review** — no navigation, `LinearProgress` on top, one `Card variant="outlined"`:
1. Prompt + `Reveal answer` (`Space`).
2. After reveal: answer, then three full-width `Button`s: **Forgot** (`error`, icon), **Hard** (`warning`), **Fresh** (`success`) — each shows next interval ("1 d", "3 d", "6 d") as secondary text. Keys `1/2/3`.
3. Done state: "Queue clear" + `Back to Today`.

**Progress** — three KPI numbers (Streak, Longest, Due), heatmap (your SVG, themed with `theme.vars.palette.primary.*` shades + a visible legend), mastery bar (one stacked bar with text counts under it), **Overdue** list.

**Settings** — `List` with `ListSubheader` sections: *Account & sync* (status, pending count, Sync now), *Appearance* (System/Light/Dark `ToggleButtonGroup`), *Data* (Export `.md`/`.json`, last export date), *Security (Android)* (biometric, privacy screen, local encryption status), *Danger zone* (Delete local cache, Delete account).

### 5.6 Component map

| Need | MUI component |
| :--- | :--- |
| App canvas / reset | `ThemeProvider`, `CssBaseline` |
| Navigation | `Drawer`, `List`, `BottomNavigation`, `AppBar` (flat) |
| Quick capture | `Dialog` (`fullScreen` on phone), `TextField`, `Chip`, `Fab` |
| Lists & rows | `List`, `ListItemButton`, `ListItemText`, `Divider`, `Skeleton` |
| Filters | `Chip` (clickable), `ToggleButtonGroup`, `Tabs` |
| Surfaces | `Paper variant="outlined"`, `Card variant="outlined"` |
| Feedback | `Snackbar`, `Alert`, `LinearProgress`, `CircularProgress` |
| Forms (Settings/Auth) | `TextField`, `Switch`, `Button`, `FormControlLabel` |
| Overlays | `Dialog`, `Menu`, `Tooltip`, `Drawer` (bottom, anchor) |
| Layout | `Container`, `Stack`, `Grid` (v2 `size` prop), `Box sx` |
| Icons | `@mui/icons-material` — **path imports** (`@mui/icons-material/Add`) only |

### 5.7 Removing the old stack (strangler migration)

1. Add `ThemeProvider` + `CssBaseline`; keep Tailwind running; enable MUI's CSS-layer option per MUI's Tailwind v4 guide so both coexist **temporarily**.
2. Build the new `AppShell` and migrate **one screen at a time** (order in §7, Phase 3).
3. When the last screen is migrated: delete Tailwind, `app.css` tokens, GSAP and `motion.ts`, then turn the CSS-layer option off.
4. Rules for new code: no raw hex colours (use `theme.vars.palette.*`), no `<Box mt={2}>` system props (v9 removed them → use `sx`), no Grid `item`/`xs=` props, no barrel imports from `@mui/icons-material`.

---

## 6. Target Architecture & Restructure

### 6.1 Principles

- **UI reads only from the local store.** React components never call `fetch` for items. They subscribe to `LocalStore` through hooks. The **sync engine is the only code that talks to the items API.** (Search and Related may call the API directly, with local fallback.)
- **Client ids are real ids** (UUIDv7).
- **Server is dumb and strict**: validate, authorize, version-check, persist, return the change feed.
- **Everything risky lives in `packages/shared`** (parser, sync contracts, SM-2/FSRS) with exhaustive unit tests.

### 6.2 Repository layout

```text
packages/
  shared/      types, zod schemas (with size caps), parser, scheduler (sm2 | fsrs), sync contracts, id (uuidv7)
  db/          drizzle schema + ONE ordered migration history (custom SQL included), queries, mappers
apps/
  api/         hono app: routes/{items,sync,review,search,tracker,export,account,health}.ts,
               middleware/{auth,csrf,rate-limit,request-id,errors}.ts, services/{embeddings,secrets-scan}.ts
  app/
    src/
      app/           providers (Theme, Router, Query?, Snackbar), routes, error boundary
      theme/         theme.ts, tokens, fonts
      features/
        capture/     QuickCapture dialog, parser preview
        vault/       VaultPage, ItemRow, filters
        item/        ItemPage, MarkdownView, CodeBlock, Related
        review/      ReviewPage, useReviewSession
        progress/    ProgressPage, Heatmap, MasteryBar
        settings/    SettingsPage + sections
      data/
        local-store/ LocalStore interface + idb adapter + sqlite adapter + contract tests
        sync/        engine, outbox, coalescer, pull, conflict resolver
        api-client.ts
      platform/      native.ts (isNative, back button, biometrics, privacy screen, webview check), sw.ts
.github/workflows/   ci.yml, android-release.yml
docs/                architecture.md (this plan's outcome), adr/ (decisions), deployment_guide.md
```

### 6.3 Sync v2 (push + pull)

```mermaid
sequenceDiagram
  participant UI
  participant Store as LocalStore
  participant Eng as Sync Engine
  participant API as Hono API
  participant DB as Neon
  UI->>Store: write(item, id=uuidv7)  (<50 ms)
  Store->>Eng: enqueue(create/update/delete + baseVersion)
  Eng->>API: POST /api/sync/push  [mutations, idempotent]
  API->>DB: apply in one tx, version checks
  API-->>Eng: results[] (ok | conflict + server copy)
  Eng->>API: GET /api/sync/pull?cursor=...
  API->>DB: SELECT changed incl. tombstones, keyset
  API-->>Eng: changes[], nextCursor
  Eng->>Store: apply idempotently by (id, version)
  Store-->>UI: subscription fires
  API-)DB: waitUntil: embed pending items (budgeted, hash-guarded)
```

Rules: back-off 1 s → 60 s; trigger on start, resume, `online`, after each local write (debounced 500 ms) and every 5 min while foregrounded; a mutation that returns `4xx` (except `409`/`429`) is **dropped and logged**, never retried forever.

### 6.4 API changes

| Endpoint | Change |
| :--- | :--- |
| `POST /api/sync/push` | **New.** Batch of mutations (`create`, `update`, `delete`, `review`) each with `mutationId` (idempotency) and `baseVersion`. Returns per-mutation result. |
| `GET /api/sync/pull?cursor=&limit=` | **New.** Change feed incl. tombstones; `410 CURSOR_TOO_OLD` → full resync. |
| `PATCH /api/items/:id` | `expectedVersion` **required**. |
| `POST /api/review/:id` | Adds `reviewedAt` (clamped server-side). |
| `GET /api/tracker/stats` | "stale" → "overdue" definition (R-01). |
| `GET /api/health` | No DB. `?deep=1` checks DB. |
| `DELETE /api/account` | **New.** Hard delete. |
| `POST /api/auth/forgot-password` | **Optional**, only with a free email tier (§6.8); otherwise the admin reset script. |
| All routes | Per-user rate limit, request-id, body-size cap, uniform error shape `{ error: { code, message, requestId } }`. |

### 6.5 Database migration set (new, ordered)

1. `0003_client_ids_and_sync` — unique `(user_id, id)`, `items_user_changes_idx (user_id, updated_at, id)` (**includes** deleted rows), `private boolean`; the delete path now also blanks `title/content/code_snippet/tags/embedding`.
2. `0004_embeddings_v2` — `embedding_model`, `embedding_content_hash`, `embedding_attempts`, `embedding_budget` usage table.
3. `0005_review_v2` — `reviewed_at` parameter in `submit_review_tx`, `relearning` mastery, overdue index.
4. `0006_rate_limits` — `rate_limits(key, window_start, count)`.
5. `0007_trgm_code` (optional) — partial trigram index on `code_snippet`.

SQL for these is in **§10.2–10.3**.

### 6.6 One codebase, two platforms, shared data — verdict and fixes

**Verdict: the architecture is right, the "shared data" half was under-specified.** One `apps/app` React build wrapped by Capacitor for Android, one Hono API, one Neon database, one `packages/shared` contract is the correct way to get one codebase on two platforms. What was missing is everything that makes the *data* actually behave as one dataset across a browser and a phone.

| Requirement | Defined in the old spec? | Status after this plan |
| :--- | :--- | :--- |
| Single UI codebase (web + Android) | Yes (`apps/app` + Capacitor) | Keep |
| Single backend + database | Yes | Keep |
| Shared types/validation/logic | Yes (`packages/shared`) | Keep |
| Same account on both platforms | Partly (cookie vs Bearer) | OK, add parity test (X-01) |
| Edits on A appear on B | **No** (push-only) | S-01 pull sync |
| Deletes on A appear on B | **No** (no tombstones) | S-01 |
| Same item identity on both | Fragile (`local-<uuid>` swap) | S-02 client UUIDv7 |
| Conflicting edits on both | **No** client flow | S-03 conflict sheet |
| Old installed APK vs newer API | **Not defined** | X-02 |
| Local DB schema upgrades (IndexedDB / SQLite) | **Not defined** | X-03 |
| Platform-only features without `if (android)` everywhere | Partly | X-04 |
| Same behaviour in both local stores | Not tested | S-07 contract tests |

New items found while checking this requirement:

| ID | Sev | Problem | Fix |
| :--- | :--- | :--- | :--- |
| **X-01** | P1 | Web uses a cookie and relative `/api`; Android uses a Bearer token and an absolute `VITE_API_BASE_URL`. If the two paths diverge, the same user gets different results per platform. | One `api-client.ts` with a single `request()` function; an `AuthStrategy` (`cookie` \| `bearer`) is injected at startup by `platform/native.ts`. Add one integration test that runs the **same** push/pull scenario with each strategy. |
| **X-02** | P0 | **Version skew.** A phone running last month's APK talks to today's API (APKs update slowly, web updates instantly). A changed payload or `409` rule can corrupt data or crash old clients. | Send `X-Client-Version` and `X-Schema-Version` on every request. API keeps the sync contract **backward compatible for at least 2 releases**, and returns `426 UPGRADE_REQUIRED` below a minimum version; the app shows a blocking "Update the app" screen (read-only mode still allowed). |
| **X-03** | P0 | Local schemas (IndexedDB stores, SQLite tables) have no migration story. A new app version opening an old local DB can lose the unsynced outbox. | `local_meta.schema_version` in both adapters; forward-only numbered local migrations run **before** the sync engine starts; the outbox is migrated, never dropped; a migration test opens a fixture DB created by the previous version. |
| **X-04** | P2 | Platform checks (`isNativePlatform()`) scattered across components make the "one codebase" drift into two. | All platform differences live behind one `PlatformCapabilities` interface in `platform/` (`storage`, `authStrategy`, `biometrics`, `privacyScreen`, `backButton`, `fileExport`). UI code never imports Capacitor directly; unsupported features return `false` and Settings hides them. |
| **X-05** | P1 | File export/download works differently on web (anchor download) and Android WebView (needs Filesystem + Share). | `fileExport.save(name, blob)` capability: web = download, Android = `@capacitor/filesystem` + `@capacitor/share`. Test both. |
| **X-06** | P2 | Both platforms must show the same sync state. | One `useSyncStatus()` hook (synced / syncing / offline / error / N pending) used by the shell on both platforms. |

**Acceptance test for this requirement (add to Phase 2 and Phase 6):**
1. Create an item on web while signed in. It appears on the Android build within one sync cycle with the **same id**.
2. Edit it on Android while offline, edit it on web, reconnect: the conflict sheet appears and both versions survive.
3. Delete on web. It disappears from Android after the next pull.
4. Install the previous APK against the new API: it either keeps working or shows the update screen, never corrupts data.

### 6.7 Implementation specs for the six shared-data fixes

Everything here is plain TypeScript/SQL: no Docker, no paid service. Build it in the order shown; each item has its own tests.

#### 6.7.1 Pull sync + tombstones (fixes S-01)

**Rule: deleting wipes the content and keeps a tiny tombstone forever.** On `DELETE`, the server sets `deleted_at = now()`, `version = version + 1` and blanks `title`, `content`, `code_snippet`, `tags`, `embedding`. A tombstone is ~100 bytes, so nothing ever needs purging, other devices can always learn about the delete, and the deleted text is really gone.

Server query (one round trip, keyset paging, includes tombstones):

```sql
SELECT id, type, title, content, code_snippet, language, tags, mastery_level,
       easiness_factor, interval, repetitions, next_review_at, last_reviewed_at,
       version, deleted_at, created_at, updated_at
FROM items
WHERE user_id = $1
  AND (updated_at, id) > ($2::timestamptz, $3::uuid)   -- decoded cursor
ORDER BY updated_at, id
LIMIT $4;                                               -- send limit + 1 to compute hasMore
```

- **Cursor** = base64url of `{ "u": "<ISO updated_at>", "i": "<uuid>" }`. First sync uses `u = 1970-01-01`, `i = 00000000-0000-0000-0000-000000000000`.
- **Overlap**: on the *first page of each pull* the client sends `overlap=5` and the server subtracts 5 s from `u`. This catches rows that committed slightly late. Duplicates are harmless because apply is idempotent.
- A malformed cursor returns `410 CURSOR_INVALID` and the client does a full pull.

Client apply algorithm (never overwrites an unsynced local edit):

```ts
export async function pull(store: LocalStore, api: SyncApi) {
  let cursor = await store.getMeta('pullCursor');           // null on first run
  let first = true;
  for (;;) {
    const res = await api.pull({ cursor, overlap: first ? 5 : 0, limit: 100 });
    first = false;
    await store.transaction(async (tx) => {
      for (const { item, deleted } of res.changes) {
        const local = await tx.getItem(item.id);
        if (local && local.version >= item.version) continue;   // already have this or newer
        if (await tx.hasPendingMutation(item.id)) {             // user has unsynced edits
          await tx.saveServerCopy(item.id, item);               // keep for conflict resolution
          continue;                                             // push will return 409 -> §6.7.3
        }
        if (deleted) await tx.removeItem(item.id);
        else await tx.putItem({ ...item, syncState: 'synced' });
      }
      await tx.setMeta('pullCursor', res.nextCursor);           // advance only after the batch applied
    });
    cursor = res.nextCursor;
    if (!res.hasMore) break;
  }
}
```

Sync loop order: **push outbox → pull → push again if pull produced conflicts-free rebases**. Triggers: app start, resume, `online`, 500 ms after a local write, and every 5 min while foregrounded.

#### 6.7.2 One client-generated id for life (fixes S-02, S-02b)

`packages/shared/src/id.ts`:

```ts
export function uuidv7(): string {
  const ts = BigInt(Date.now());
  const r = crypto.getRandomValues(new Uint8Array(10));
  const b = new Uint8Array(16);
  b[0] = Number((ts >> 40n) & 0xffn); b[1] = Number((ts >> 32n) & 0xffn);
  b[2] = Number((ts >> 24n) & 0xffn); b[3] = Number((ts >> 16n) & 0xffn);
  b[4] = Number((ts >> 8n) & 0xffn);  b[5] = Number(ts & 0xffn);
  b[6] = 0x70 | (r[0] & 0x0f);        // version 7
  b[7] = r[1];
  b[8] = 0x80 | (r[2] & 0x3f);        // RFC 4122 variant
  b.set(r.subarray(3), 9);            // 7 random bytes -> positions 9..15
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
```

Server create (idempotent, no ownership leak):

```sql
INSERT INTO items (id, user_id, type, title, content, code_snippet, language, tags)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
ON CONFLICT (id) DO NOTHING
RETURNING *;
-- no row returned:
--   SELECT user_id FROM items WHERE id = $1;
--   same user  -> it is a replay: return the existing row (200)
--   other user -> 409 ID_UNAVAILABLE   (generic message, never says "owned by someone else")
```

Existing databases: rows already have server UUIDs (v4) — v4 and v7 coexist, no server migration. Only the **local** `local-<uuid>` ids need converting; that is local migration #2 in §6.7.5.

#### 6.7.3 Conflict handling (fixes S-03)

An `update` mutation in the outbox stores the base it was made against:

```ts
type UpdateMutation = {
  mutationId: string; kind: 'update'; id: string;
  baseVersion: number;
  baseFields: Partial<Item>;   // values of ONLY the touched fields at base time
  patch: Partial<Item>;        // my new values
};
```

On `status: 'conflict'` the server returns its current copy. The client runs **three-way auto-merge first, UI only if needed**:

```ts
export function autoMerge(m: UpdateMutation, server: Item) {
  const keep: Partial<Item> = {};      // fields safe to apply on top of server
  const clash: string[] = [];          // fields changed on both sides
  for (const f of Object.keys(m.patch) as (keyof Item)[]) {
    const serverChanged = !deepEqual(server[f], m.baseFields[f]);
    if (!serverChanged) keep[f] = m.patch[f];                      // server untouched -> take mine
    else if (deepEqual(server[f], m.patch[f])) continue;           // both made the same change
    else if (f === 'tags') keep.tags = mergeSets(m.baseFields.tags, m.patch.tags, server.tags);
    else clash.push(f as string);
  }
  return { keep, clash };
}
```

- `clash` empty → silently **rebase**: new mutation with `baseVersion = server.version`, `patch = keep`; save the server copy locally. User sees nothing.
- `clash` not empty → write a row to `local_conflicts` (`itemId, mine, server, baseFields, createdAt`), show a **Conflict** `Chip` on the item and open the sheet.

The three buttons (all implemented in `resolveConflict()`):

| Button | What happens |
| :--- | :--- |
| **Keep mine** | Enqueue `update` with `baseVersion = server.version`, `patch = mine`; local item = server + mine; delete the conflict row. |
| **Keep theirs** | Drop my outbox mutation; `putItem(server)`; delete the conflict row. |
| **Save mine as copy** | `putItem(server)` for the original; create a **new** item `uuidv7()` = server base + my patch, title suffixed ` (conflict copy)`; enqueue `create`; delete the conflict row. |

Delete-vs-edit cases: *server deleted, I edited* → "Restore my version" (re-create with a new id) / "Accept deletion". *I deleted, server edited* → "Delete anyway" (rebase on new version) / "Keep theirs".

UI: MUI `Dialog` (`fullScreen` on phones) with a two-column field diff (Mine | Theirs; stacked on phone) and the three buttons. Conflicts are **never** auto-resolved by overwriting, and the outbox row stays until the user chooses.

#### 6.7.4 App-version skew (fixes X-02)

Free and simple: an integer **sync protocol** version plus a display version.

Client sends on every request (set once in `api-client.ts`):

```
X-Client-Version: 1.4.0        (from package.json via Vite define)
X-Client-Platform: android|web
X-Sync-Protocol: 2              (integer, bumped only on breaking contract changes)
```

Server middleware (Hono):

```ts
const CURRENT_PROTOCOL = 2;
const MIN_PROTOCOL = 1;                     // raise only after the newest APK is >= 2 releases old
app.use('/api/*', async (c, next) => {
  if (c.req.path === '/api/health' || c.req.path === '/api/meta') return next();
  const p = Number(c.req.header('x-sync-protocol') ?? CURRENT_PROTOCOL);
  if (p < MIN_PROTOCOL) {
    return c.json({ error: { code: 'UPGRADE_REQUIRED', message: 'Please update the app',
                             minProtocol: MIN_PROTOCOL } }, 426);
  }
  await next();
});
```

Rules:
1. **Additive only**: new optional fields and new endpoints don't bump the protocol. Clients ignore unknown fields (Zod `.strip()` on responses).
2. A breaking change = ship the new endpoint beside the old one (`/api/sync/v2/...`), keep the old for **two releases**, then raise `MIN_PROTOCOL`.
3. **Deploy order**: API first (compatible), clients after. Web and API deploy together on Vercel, so only the APK can lag.
4. **Fixture test in CI**: keep recorded requests from the previous release in `packages/shared/fixtures/protocol-<n-1>/*.json` and replay them against the current API.

Client on `426`: pause the sync engine (the outbox is kept untouched), show a full-screen **Update required** screen with the update button and "Continue offline" (edits still queue). Sync resumes automatically after the update.

**Free APK update path (no Play Store):** the release workflow (§6.8) publishes the signed APK to **GitHub Releases**. On start and once a day the app calls `https://api.github.com/repos/<you>/<repo>/releases/latest` (unauthenticated, rate-limited per IP — fine for one user), compares `tag_name` to its own version and shows an **Update available** `Snackbar` that opens the APK URL. Add `https://api.github.com` to the CSP `connect-src`. Android will ask the user to allow installs from the browser once.

#### 6.7.5 Local database migrations that never drop the outbox (fixes X-03)

One runner, two adapters:

```ts
export type LocalMigration = { version: number; name: string; up: (db: LocalDb) => Promise<void> };

export const migrations: LocalMigration[] = [
  { version: 1, name: 'baseline',            up: async () => {} },
  { version: 2, name: 'client-uuidv7-ids',   up: convertLocalIdsToUuidv7 }, // rewrites items + outbox + conflicts
  { version: 3, name: 'sync-meta-conflicts', up: addPullCursorAndConflicts },
];

export async function runLocalMigrations(db: LocalDb) {
  const current = await db.getSchemaVersion();      // IDB: our own meta record; SQLite: PRAGMA user_version
  const target = migrations[migrations.length - 1].version;
  if (current > target) throw new LocalDowngradeError();   // data is newer than this app -> "Update required" screen
  const pending = migrations.filter((m) => m.version > current);
  if (pending.length === 0) return;

  await db.writeRescueSnapshot();                   // JSON of outbox + unsynced items, kept until next success
  for (const m of pending) {
    await db.transaction(async () => {              // each step is atomic with its version bump
      await m.up(db);
      await db.setSchemaVersion(m.version);
    });
  }
}
```

Rules:
- **Forward-only, numbered, atomic.** Never edit a shipped migration; add a new one.
- **Never delete outbox rows.** A migration may rewrite them (e.g. ids), never drop them.
- Run **before** the sync engine and before any screen reads data; show a splash while it runs.
- Failure → **Recovery screen**: *Export rescue JSON*, *Retry*, *Reset local data (typed confirmation)*. The rescue snapshot means unsynced work is never silently lost.
- IndexedDB nuance: use `openDB(name, version, { upgrade })` **only** to add stores/indexes (the upgrade transaction auto-closes on non-IDB awaits). Do data-rewriting migrations after open, in a normal transaction, driven by your own `local_meta.schema_version`.
- Migration #2 (`convertLocalIdsToUuidv7`): for each item whose id starts with `local-`, generate `uuidv7()`, rewrite `items.id`, every outbox payload that references it, and `local_conflicts`; keep a `legacy_id` column for one release so a half-finished sync can still be reconciled by `clientId`.

Tests (no Docker, no native builds): seed a **fixture database per released version** — `fake-indexeddb` for the web adapter, **`sql.js`** (SQLite compiled to WASM) for the SQLite adapter — run `runLocalMigrations`, assert: every item and outbox row survived, ids converted, no duplicates, and running it a second time changes nothing.

#### 6.7.6 One platform interface, zero `if (android)` in UI (fixes X-01, X-04, X-05)

```ts
// src/platform/types.ts
export interface AuthStrategy {
  init(): Promise<void>;
  fetch(input: RequestInfo, init?: RequestInit): Promise<Response>;  // adds cookie OR bearer
  onResponse(res: Response): Promise<void>;                          // captures set-auth-token on Android
  signOut(): Promise<void>;
}

export interface PlatformCapabilities {
  kind: 'web' | 'android';
  appVersion: string;
  apiBaseUrl: string;                                  // '' on web (same origin), absolute on Android
  auth: AuthStrategy;
  openLocalDb(): Promise<LocalDb>;                     // IndexedDB | Fast SQL (encrypted)
  biometrics: { available(): Promise<boolean>; verify(): Promise<boolean> } | null;
  privacyScreen: { set(on: boolean): Promise<void> } | null;
  fileExport: { save(name: string, blob: Blob): Promise<void> };
  onBackButton(handler: () => boolean): () => void;    // returns unsubscribe; no-op on web
  openExternal(url: string): Promise<void>;
}
```

- `platform/web.ts`: cookie strategy (`credentials: 'include'`), IndexedDB adapter, `biometrics = null`, `privacyScreen = null`, `fileExport` = `<a download>`.
- `platform/android.ts`: bearer strategy (token in Keystore via `@capgo/capacitor-native-biometric`, sent as `Authorization: Bearer …`, captured from `set-auth-token`), Fast SQL adapter, `fileExport` = `@capacitor/filesystem` write to cache + `@capacitor/share`.
- `platform/index.ts` exports `createPlatform()` which **dynamically imports** the right file, so Capacitor code is not in the web bundle. `PlatformProvider` + `usePlatform()` expose it.
- The UI asks **capabilities**, not platforms: Settings renders the *Security* section only when `platform.biometrics !== null`.
- `api-client.ts` has exactly one `request()` that calls `platform.auth.fetch(apiBaseUrl + path)`.

Enforce it with ESLint so the codebase cannot drift:

```js
// eslint.config.js (flat config)
{ files: ['src/**/*.{ts,tsx}'], ignores: ['src/platform/**'],
  rules: { 'no-restricted-imports': ['error', { patterns: [
    { group: ['@capacitor/*', '@capgo/*'], message: 'Import Capacitor only inside src/platform/**' } ] }] } }
```

**Parity test (X-01)**: one integration suite, parameterised over `['cookie', 'bearer']`, runs the same scenario (sign in → create → push → pull → edit → conflict → delete) against the Hono app **in-process** with `app.request()` — no network, no Docker.

### 6.8 Free-only, Docker-free stack

> Rule for this project: **no Docker anywhere, no paid service, no payment card on any account.** Free plans then pause instead of billing you.

| Layer | Choice | Free limits (checked Dec 2026 — re-check before relying) | Notes |
| :--- | :--- | :--- | :--- |
| Source + CI | GitHub | Actions are free and unlimited for **public** repos on standard runners. Private repos on GitHub Free get 2,000 Linux minutes/month. | Android builds only on **version tags** or manual run; cache Gradle/pnpm. |
| Web + API hosting | Vercel Hobby | Free, **non-commercial/personal use only**; functions up to 300 s | Use the free `*.vercel.app` domain. Add it to `trustedOrigins`. |
| Database | Neon Free | 100 CU-hours and 1 GB per project; scales to zero after 5 min | **Branches share the project's CU-hours** — keep test branches short-lived. |
| Auth | Better Auth inside your Hono API | No fee | Sign-up **invite-only** (`disableSignUp` or an invite-code check — confirm the option name in the docs). |
| Email | **None needed** for a personal app | — | Password reset = admin script `pnpm admin:reset-password <email>`. If you ever need email: Resend Free is 3,000/month and **100/day** with 1 verified domain (a domain you own); another free tier such as Brevo is an option — verify limits. |
| Embeddings | Gemini API free tier | Quotas set in Google AI Studio | Check how free-tier data is used (SEC-10); keep the **Private** flag and the daily budget (SEC-01). |
| Android build | GitHub-hosted `ubuntu-latest` | Java/Android SDK are preinstalled; no Docker | Locally use Android Studio. Test on a **real phone** (no emulator in CI). |
| APK distribution | **GitHub Releases** | Free | Play Store needs a paid developer registration — skip it. In-app update check in §6.7.4. |
| Error tracking | Vercel function logs + a `client_errors` table | Free | `POST /api/log` (rate-limited, 2 KB cap) writes to Neon; purge rows older than 7 days on each write. Sentry's free tier is an optional upgrade — verify its limits first. |
| Uptime monitor | **None** | — | A monitor would keep Neon awake (O-01). |
| Local dev | `pnpm dev` = Vite + Hono dev server + a **Neon dev branch** | — | Or run everything against PGlite (below). |
| DB tests | **PGlite** (`@electric-sql/pglite`, Postgres compiled to WASM) | Free, runs in Node, no Docker | **[verify]** that your pinned version supports `pg_trgm` and `halfvec`; if not, run only those few tests against a short-lived Neon branch and delete the branch after each run. |

**Free-tier guardrails (all already in the fix register):** no-DB health check (O-01), item and payload caps vs the 1 GB DB (SEC-06), daily embedding budget (SEC-01), build Android only on tags, delete CI Neon branches.

**Android release workflow (sketch)** — `.github/workflows/android-release.yml`, triggered by `push: tags: ['v*']`:

```yaml
jobs:
  apk:
    runs-on: ubuntu-latest
    permissions: { contents: write }
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: pnpm }
      - uses: actions/setup-java@v4
        with: { distribution: temurin, java-version: 21, cache: gradle }
      - run: pnpm install --frozen-lockfile
      - run: pnpm build:app && npx cap sync android
        env: { VITE_API_BASE_URL: ${{ vars.VITE_API_BASE_URL }} }
      - run: echo "$KEYSTORE_B64" | base64 -d > apps/app/android/release.keystore
        env: { KEYSTORE_B64: ${{ secrets.KEYSTORE_B64 }} }
      - run: cd apps/app/android && ./gradlew assembleRelease
        env:
          KEYSTORE_PATH: ${{ github.workspace }}/apps/app/android/release.keystore
          KEYSTORE_PASSWORD: ${{ secrets.KEYSTORE_PASSWORD }}
          KEY_ALIAS: ${{ secrets.KEY_ALIAS }}
          KEY_PASSWORD: ${{ secrets.KEY_PASSWORD }}
      - run: gh release create "$GITHUB_REF_NAME" apps/app/android/app/build/outputs/apk/release/*.apk --generate-notes
        env: { GH_TOKEN: ${{ github.token }} }
```

`build.gradle` signing config reads the same environment variables:

```gradle
signingConfigs {
  release {
    storeFile file(System.getenv("KEYSTORE_PATH") ?: "release.keystore")
    storePassword System.getenv("KEYSTORE_PASSWORD")
    keyAlias System.getenv("KEY_ALIAS")
    keyPassword System.getenv("KEY_PASSWORD")
  }
}
buildTypes { release { signingConfig signingConfigs.release } }
```

Create the keystore once: `keytool -genkeypair -v -storetype PKCS12 -keystore release.keystore -alias recallstack -keyalg RSA -keysize 2048 -validity 10000`, then store it as the base64 secret. **Back the keystore up somewhere safe** — if you lose it, every installed copy must be uninstalled before a new build can be installed over it.

---

## 7. Phased Execution Plan

Rough effort is for **one developer, part-time**. Do **one phase per working session / per AI-assistant conversation**, merge each to `main` behind a passing CI.

| Phase | Goal | Effort |
| :--- | :--- | :--- |
| **0** Safety net | Tests + branch before touching anything | 1 d |
| **1** P0 fixes (no UI change) | Close money/security/data-loss holes | 3–4 d |
| **2** Sync v2 | Client ids, push + pull, conflicts | 5–6 d |
| **3** Material UI | New shell, theme, 5 screens | 8–10 d |
| **4** Search & embeddings | Retry, guard, normalize, indexes | 3 d |
| **5** Review quality | R-fixes; optional FSRS | 3 d (+3 d FSRS) |
| **6** Android & delivery | Encrypted DB, signing, back button, PWA | 3 d |
| **7** Polish & observability | a11y, perf, logging, docs | 3 d |

### Phase 0 — Safety net (1 d)
- [ ] Create branch `redesign/v2`; tag current `main` as `v1-baseline`.
- [ ] Take a Neon **branch** of production as a backup; add a PGlite test harness (no Docker) and, only for extension-heavy tests, a short-lived Neon test branch (`DATABASE_URL_TEST`).
- [ ] Write **characterization tests** for the current parser, SM-2 and API contract (so refactors can't silently change behaviour).
- [ ] Add the `LocalStore` **contract test suite** skeleton (run against idb adapter first).
- **Done when**: `pnpm typecheck && pnpm test && pnpm build` green; baseline tag exists.

### Phase 1 — P0 fixes (3–4 d) — *fixes O-01, SEC-01, SEC-02, SEC-05 (start), SEC-06, SEC-07, S-03 (server), P-01, P-02*
- [ ] `/api/health` no-DB; `?deep=1` DB (O-01).
- [ ] Zod size caps in `packages/shared` (SEC-06).
- [ ] Postgres-backed rate limiter + limits on every route (SEC-02, §10.3).
- [ ] Invite-only sign-up (public sign-up disabled, admin script creates users); daily embed budget (SEC-01).
- [ ] CSP + headers in `vercel.json` and `index.html` meta (SEC-07).
- [ ] New parser rules + tests (P-01, P-02, §10.6).
- [ ] Make `expectedVersion` required server-side (S-03); update client to always send base version.
- **Done when**: new tests pass; manual abuse test (loop 500 `POST /items`) returns `429`; parser cases in §10.6 all pass.

### Phase 2 — Sync v2 (5–6 d) — *fixes S-01, S-02, S-02b, S-03, S-04, S-05, S-06, S-07, R-05, X-01, X-02, X-03, X-06*
- [ ] UUIDv7 id generator in `shared`; remove `local-*` swap code and its tests (specs for S-01…S-03, X-01…X-03: §6.7).
- [ ] Migration `0003`; `/api/sync/push` + `/api/sync/pull`; delete path wipes content and keeps a permanent tiny tombstone (no purge job).
- [ ] Sync engine: push → pull loop, overlap window, idempotent apply, drop-on-4xx.
- [ ] Conflict resolver UI contract (data only; UI in Phase 3).
- [ ] Sign-out / cache-reset guard (S-05); `navigator.storage.persist()` (S-06).
- [ ] Contract tests: idb **and** sqlite adapters pass the same suite (S-07).
- [ ] Failure-injection tests: offline, 5xx, duplicate replay, 409, invalid cursor.
- [ ] `X-Client-Version` / `X-Schema-Version` headers + `426` handling; local schema migrations with a fixture test (X-02, X-03).
- **Done when**: the four-step shared-data acceptance test in §6.6 passes; Playwright test with **two browser contexts** shows create/edit/delete propagating both ways; no data loss when killing the network mid-sync.

### Phase 3 — Material UI (8–10 d) — *fixes A-07; implements §5*
Order (each step ends with the screen fully migrated and tested):
1. [ ] Install `@mui/material@9`, `@emotion/react`, `@emotion/styled`, `@mui/icons-material@9`, fonts. `theme.ts` + `ThemeProvider` + `CssBaseline` (+ temporary CSS-layer coexistence).
2. [ ] `AppShell` (Drawer / BottomNavigation / Fab), routes, error boundary, `Snackbar` provider.
3. [ ] **Settings** (lowest risk) — includes appearance toggle.
4. [ ] **Vault** + `ItemRow` + search field + filters.
5. [ ] **Item** (read/edit tabs, Markdown, CodeBlock, Related, conflict sheet).
6. [ ] **QuickCapture** dialog + parser preview chips + `Ctrl/Cmd+K`.
7. [ ] **Today**.
8. [ ] **Review** (full-screen) .
9. [ ] **Progress** (themed heatmap + legend + overdue list).
10. [ ] Delete Tailwind, GSAP, `motion.ts`, old CSS; remove CSS-layer coexistence.
- **Done when**: every route has loading/empty/error states; keyboard-only run-through works; axe has 0 critical issues; light and dark both verified at 390×844 and 1280×800.

### Phase 4 — Search & embeddings (3 d) — *fixes E-01…E-08, SEC-10*
- [ ] Migration `0004`; normalize + task types; `embedding_model`; content-hash guard.
- [ ] Retry-on-sync with budget; secret scanner + "Private" flag.
- [ ] Move custom SQL into Drizzle custom migrations (E-08); verify plans with `EXPLAIN ANALYZE`.
- [ ] Decide HNSW vs exact scan by measured latency (E-07).
- **Done when**: killing the function mid-embed leaves rows that get fixed on the next sync; a stale write cannot overwrite a newer embedding (test).

### Phase 5 — Review quality (3 d, +3 d optional FSRS) — *fixes R-01, R-02, R-03, R-05, R-06*
- [ ] `reviewedAt` in payload + clamped in `submit_review_tx` (migration `0005`).
- [ ] Overdue definition + UI rename; mastery `relearning`; new-card/day cap; interval cap; fuzz.
- [ ] **Optional**: `ts-fsrs` behind a `Scheduler` interface (`sm2` | `fsrs`), per-user switch, seed from SM-2.
- **Done when**: offline review replayed two days later keeps the original day in the heatmap and streak.

### Phase 6 — Android & delivery (3 d) — *fixes A-01…A-06, SEC-05, X-04, X-05*
- [ ] Verify Fast SQL on a **release** APK (A-01); add loopback `domain-config` only if needed.
- [ ] Encrypted DB + Keystore key (SEC-05); privacy-screen default off + runtime toggle (A-02).
- [ ] Signed release APK + versionCode, published to GitHub Releases on a version tag, in-app update check (A-03, §6.7.4, §6.8); back-button handler (A-04).
- [ ] `vite-plugin-pwa` with update prompt (A-05); WebView version guard (A-06).
- **Done when**: install release build on a real phone → capture offline → airplane-mode off → item appears on web; DB file is unreadable without the key.

### Phase 7 — Polish & observability (3 d) — *fixes O-02…O-05, SEC-03, SEC-04, SEC-08, SEC-09*
- [ ] Request-id + JSON logs; Sentry web/API/Android.
- [ ] Admin password-reset script, `DELETE /api/account`, "Delete my data".
- [ ] CI: size-limit, axe-playwright, DB tests on PGlite (Neon branch only for extension tests; delete it after each run).
- [ ] Write `docs/architecture.md` (replace the old spec) + ADRs for: client UUIDv7, MUI v9, pull sync, HNSW decision, FSRS decision.
- **Done when**: you can answer "what happened to request X?" from logs; a fresh clone → running app in < 15 min following the README.

---

## 8. Skills You Need (and how to use them)

### 8.1 Technical skills, ranked by how much they unblock

| # | Skill | Level needed | Used in | What "good enough" looks like |
| :-- | :--- | :--- | :--- | :--- |
| 1 | **TypeScript + React 19** | Intermediate+ | All UI, shared package | Typed props/hooks, error boundaries, Suspense, custom hooks over `LocalStore` |
| 2 | **Material UI v9 theming** | Working | Phase 3 | `createTheme` with `cssVariables` + `colorSchemes`; `sx`, `styled`, `slotProps`; `Grid` `size` API; component `defaultProps`/`styleOverrides`; `useMediaQuery` |
| 3 | **Offline-first sync design** | Strong (hardest skill here) | Phase 2 | Outbox, idempotency keys, version-based conflict detection, tombstones, keyset cursors, retry/back-off, failure-injection testing |
| 4 | **PostgreSQL deep-dive** | Working+ | Phases 2, 4, 5 | Partial/GIN/trigram/HNSW indexes, `EXPLAIN (ANALYZE, BUFFERS)`, PL/pgSQL, keyset pagination, transactional upserts |
| 5 | **Drizzle migrations discipline** | Working | Phases 2, 4, 5 | One ordered history, custom SQL migrations, migrations run in CI/deploy only |
| 6 | **API security (Hono, Better Auth, Zod)** | Working+ | Phases 1, 7 | CSRF/CORS/trusted origins, bearer vs cookie, per-user rate limiting, input caps, CSP, threat-modelling a route in 10 minutes |
| 7 | **Capacitor 8 + Android tooling** | Working | Phase 6 | Gradle/AGP, signing/AAB, `network_security_config`, SystemBars & insets, Keystore, SQLCipher, device debugging via `chrome://inspect` |
| 8 | **Testing strategy** | Working+ | Every phase | Vitest, Testing Library, **Playwright (two-context sync test)**, MSW, `fake-indexeddb`, `sql.js`, PGlite or Neon branches, contract tests |
| 9 | **Accessibility (WCAG 2.2 AA)** | Working | Phase 3 | Contrast, focus order, labels, 44–48 px targets, screen-reader pass with TalkBack, `axe` in CI |
| 10 | **Embeddings & retrieval basics** | Basic+ | Phase 4 | Task types, L2 normalization, model/version tracking, RRF, when exact scan beats HNSW |
| 11 | **Spaced repetition (SM-2 → FSRS)** | Basic | Phase 5 | Why ease-hell happens; difficulty/stability/retrievability; mapping 3 buttons to FSRS grades |
| 12 | **PWA / Workbox** | Basic | Phase 6 | Precache, runtime caching exclusions, update prompt |
| 13 | **CI/CD + secrets (GitHub Actions)** | Working | Phases 0, 6, 7 | Caching, matrix, secrets for signing, artifact upload, required checks |
| 14 | **Observability** | Basic | Phase 7 | Request IDs, structured logs, Sentry release/source maps |
| 15 | **Visual design basics** | Basic | Phase 3 | 8 px grid, type scale, contrast, restraint with colour — the theme file does most of this for you |

**Soft skills that save the most time**: writing **acceptance criteria before code**, **small PRs** (one Fix ID per PR), **ADRs** (5-line decision notes), reading query plans instead of guessing.

### 8.2 Suggested learning order (if you have a gap)
Offline-first sync (#3) → Postgres indexes/`EXPLAIN` (#4) → MUI theming (#2) → Playwright (#8) → Android release/signing (#7). Skip FSRS theory until Phase 5.

### 8.3 Working efficiently with an AI coding assistant

1. **Give it this file plus one phase only.** Paste the phase section and the Fix IDs it covers; ask it to restate the acceptance criteria first.
2. **Tests first.** Ask for the failing test (e.g. the parser cases in §10.6), then the fix.
3. **One Fix ID per prompt/PR.** Reference IDs (`S-01`, `P-01`) so history stays traceable.
4. **Make it verify, not assume**: "run the typecheck/tests", "show the `EXPLAIN` output", "list which files you changed".
5. **For UI work**, give it `theme.ts` (§10.1) and the screen wireframe from §5.5, and forbid raw hex colours and system props.
6. **Review security-sensitive diffs yourself** (auth, rate limiting, SQL, CSP) — ask the assistant to explain each change and what could go wrong.
7. **Never paste secrets** (API keys, DB URLs, keystores) into prompts.

---

## 9. Definition of Done, Test Plan & Risks

### 9.1 Global Definition of Done (per PR)
- Typecheck, unit tests and build pass; no new `any` / `@ts-ignore` without a comment.
- New behaviour has a test; each fixed bug has a regression test named after its Fix ID.
- UI: loading/empty/error/offline states, keyboard path, light + dark, 390 px and 1280 px.
- Security-relevant change: added/updated a negative test (unauthorized, over-limit, missing Origin).
- Docs/ADR updated if a decision changed.

### 9.2 Test pyramid for this app

| Layer | Tool | Must cover |
| :--- | :--- | :--- |
| Unit | Vitest | parser (§10.6), scheduler, coalescer, id generator, zod caps |
| Contract | Vitest | `LocalStore` adapters (idb + sqlite) share one suite |
| Integration (API) | Vitest + PGlite / Neon test branch (no Docker) | auth isolation, `409`, idempotent replay, rate limit, review tx with `reviewedAt` clamp, sync pull with tombstones |
| Integration (UI) | Testing Library + MSW | capture dialog, conflict sheet, review flow |
| E2E | Playwright | **two contexts**: A creates/edits/deletes → B sees it; offline capture then reconnect; sign-out guard with pending outbox |
| Accessibility | `@axe-core/playwright` | every route, both themes |
| Device | Real Android phone | release APK: encrypted DB, back button, offline capture, edge-to-edge |

### 9.3 Risk register

| Risk | Likelihood | Mitigation |
| :--- | :--- | :--- |
| Sync v2 is the biggest rewrite; bugs = data loss | Medium | Phase 0 baseline tag, Neon branch backup, export before migrating, failure-injection tests, ship behind a feature flag |
| MUI v9 is new; docs/examples may still show v7 APIs | Medium | Follow the v9 upgrade guide; avoid deprecated/removed APIs (system props, `GridLegacy`, `item` Grid prop) |
| Fast SQL local-HTTP + cleartext rule | Medium | Test on a release APK early (Phase 6 step 1 can be pulled forward) |
| Old Android WebView vs MUI v9 browser targets | Low–Med | Startup version guard (A-06) |
| Free-tier limits (Neon 1 GB / 100 CU-h, Gemini quota) | Medium | Caps (SEC-06), budgets (SEC-01), no-DB health (O-01) |
| Scope creep (FSRS, RLS, iOS) | High | They are explicitly **optional**; do them only after Phase 7 |

### 9.4 Open questions for you (answer before Phase 1)
1. **Who is the audience** — just you, or public sign-up? (Decides SEC-01: invite-only vs email verification.)
2. ~~Play Store?~~ **Resolved by the free-only rule:** sideloaded APK via GitHub Releases (the Play Store needs a paid developer registration).
3. **Any commercial intent?** Vercel Hobby is non-commercial; Gemini/Neon free tiers have limits.

---

## 10. Appendix — Code & SQL Snippets

> Snippets are starting points. Check names against the MUI v9 docs and your installed versions.

### 10.1 `theme.ts` (MUI v9, light + dark, flat & minimal)

```ts
import { createTheme } from '@mui/material/styles';

export const theme = createTheme({
  cssVariables: { colorSchemeSelector: 'class' },
  colorSchemes: {
    light: {
      palette: {
        primary: { main: '#0B6B5D', contrastText: '#FFFFFF' },
        background: { default: '#FAFAF9', paper: '#FFFFFF' },
        text: { primary: '#1C1917', secondary: '#57534E' },
        divider: '#E7E5E4',
      },
    },
    dark: {
      palette: {
        primary: { main: '#7DD3C0', contrastText: '#06231D' },
        background: { default: '#0F1115', paper: '#161A20' },
        text: { primary: '#ECEFF4', secondary: '#A3ABB8' },
        divider: '#262B33',
      },
    },
  },
  shape: { borderRadius: 10 },
  typography: {
    fontFamily: '"Inter Variable", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    h4: { fontWeight: 650, letterSpacing: '-0.01em' },
    h5: { fontWeight: 650 },
    button: { textTransform: 'none', fontWeight: 600 },
  },
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: { root: { minHeight: 44 } },
    },
    MuiPaper: { defaultProps: { elevation: 0 } },
    MuiCard: { defaultProps: { variant: 'outlined' } },
    MuiAppBar: { defaultProps: { elevation: 0, color: 'inherit' } },
    MuiChip: { styleOverrides: { root: { fontWeight: 500 } } },
    MuiTextField: { defaultProps: { size: 'medium', fullWidth: true } },
    MuiListItemButton: { styleOverrides: { root: { minHeight: 48 } } },
    MuiFab: { defaultProps: { color: 'primary' } },
  },
});

// Monospace helper (use via sx={{ fontFamily: 'var(--font-mono)' }} or a styled() wrapper)
export const monoFont = '"JetBrains Mono Variable", ui-monospace, "SF Mono", Menlo, monospace';
```

Provider setup:

```tsx
import { ThemeProvider } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import { theme } from './theme/theme';

<ThemeProvider theme={theme} defaultMode="system">
  <CssBaseline enableColorScheme />
  <App />
</ThemeProvider>
```

Reading colours in styles (works with CSS variables): `sx={{ color: (t) => t.vars.palette.text.secondary }}`.

### 10.2 SQL — sync, embeddings, review (migrations `0003`–`0005`)

```sql
-- 0003_client_ids_and_sync.sql
CREATE UNIQUE INDEX IF NOT EXISTS items_user_id_uidx ON items (user_id, id);
-- change feed index: intentionally NOT partial, tombstones must be visible
CREATE INDEX IF NOT EXISTS items_user_changes_idx ON items (user_id, updated_at, id);
ALTER TABLE items ADD COLUMN IF NOT EXISTS private boolean NOT NULL DEFAULT false;

-- 0004_embeddings_v2.sql
ALTER TABLE items
  ADD COLUMN IF NOT EXISTS embedding_model text,
  ADD COLUMN IF NOT EXISTS embedding_content_hash text,
  ADD COLUMN IF NOT EXISTS embedding_attempts integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS embedding_usage (
  user_id text NOT NULL,
  day date NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);

-- hash-guarded embedding write (E-03): only applies if the text is still the same
-- UPDATE items SET embedding = $vec::halfvec(768), embedding_status = 'ready',
--   embedding_model = $model, embedding_attempts = 0
-- WHERE id = $id AND user_id = $uid AND embedding_content_hash = $hash;

-- 0005_review_v2.sql  (signature change: add p_reviewed_at)
-- Inside submit_review_tx:
--   v_at := LEAST(GREATEST(p_reviewed_at, now() - interval '14 days'), now());
--   use v_at for review_logs.reviewed_at, items.last_reviewed_at and next_review_at = v_at + interval
CREATE INDEX IF NOT EXISTS items_user_overdue_idx
  ON items (user_id, next_review_at) WHERE deleted_at IS NULL;

-- Overdue ("neglected") definition replacing "stale" (R-01)
-- SELECT ... FROM items
-- WHERE user_id = $1 AND deleted_at IS NULL
--   AND next_review_at < now() - interval '14 days';
```

### 10.3 Postgres rate limiter (works on serverless, no extra service)

```sql
-- 0006_rate_limits.sql
CREATE TABLE IF NOT EXISTS rate_limits (
  key text NOT NULL,
  window_start timestamptz NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (key, window_start)
);

-- per request (one round trip):
INSERT INTO rate_limits (key, window_start, count)
VALUES ($1, date_trunc('minute', now()), 1)
ON CONFLICT (key, window_start)
DO UPDATE SET count = rate_limits.count + 1
RETURNING count;
-- if count > limit => 429 with Retry-After. Purge rows older than 1 day occasionally.
```

Key shape: `u:<userId>:<route-group>` for authenticated routes, `ip:<ip>:auth` for sign-in/sign-up.

### 10.4 Sync contract (put in `packages/shared/src/sync.ts`)

```ts
// GET /api/sync/pull?cursor=<opaque>&limit=100
type PullResponse = {
  changes: Array<{ item: RecallItem; deleted: boolean }>; // tombstones have deleted=true
  nextCursor: string;   // base64 of {updatedAt, id}
  hasMore: boolean;
};
// 410 { error: { code: 'CURSOR_INVALID' } } -> client wipes synced rows and does a full pull

// POST /api/sync/push
type Mutation =
  | { mutationId: string; kind: 'create'; item: NewItem /* includes client uuidv7 id */ }
  | { mutationId: string; kind: 'update'; id: string; baseVersion: number; patch: ItemPatch }
  | { mutationId: string; kind: 'delete'; id: string; baseVersion: number }
  | { mutationId: string; kind: 'review'; id: string; quality: 1 | 3 | 5; reviewedAt: string };

type PushResult =
  | { mutationId: string; status: 'ok'; item?: RecallItem }
  | { mutationId: string; status: 'conflict'; server: RecallItem }   // client shows resolver
  | { mutationId: string; status: 'rejected'; code: string };        // client drops it
```

Client apply rule: `if (incoming.version > local.version || local missing) write(incoming)`; deletes win only if `incoming.version >= local.version`.

### 10.5 Config snippets

**CSP + headers (`vercel.json` → `headers`)** — Emotion injects `<style>` tags, so styles need `'unsafe-inline'`; scripts stay strict:

```json
{ "key": "Content-Security-Policy",
  "value": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://YOUR-API-DOMAIN https://api.github.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" },
{ "key": "Strict-Transport-Security", "value": "max-age=31536000; includeSubDomains" },
{ "key": "Permissions-Policy", "value": "camera=(), microphone=(), geolocation=()" }
```
(`api.github.com` is only for the in-app APK update check, §6.7.4.) Also add the same CSP as a `<meta http-equiv>` in `index.html` so the **Capacitor-served** build is covered (the Vercel header doesn't apply to the local WebView).

**Loopback-only cleartext (only if A-01 test fails)** — `res/xml/network_security_config.xml`:

```xml
<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors><certificates src="system" /></trust-anchors>
  </base-config>
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">localhost</domain>
    <domain includeSubdomains="false">127.0.0.1</domain>
  </domain-config>
</network-security-config>
```

**Better Auth / CORS checklist**: `trustedOrigins` includes your web origin, `https://localhost` (Android) and, if you ever ship iOS, `capacitor://localhost`; CORS exposes `set-auth-token`; cookies `HttpOnly; Secure; SameSite=Lax`.

### 10.6 Parser — required test cases (P-01, P-02)

Grammar: `> [hint|note] [topic:] description -> code #tag #tag` where **only the trailing run of `#tag` tokens is tags**; backticked code is never parsed.

| Input | Expected |
| :--- | :--- |
| `> hint git: undo commit -> git reset --soft HEAD~1 #git #cli` | code `git reset --soft HEAD~1`, tags `git, cli` |
| `> hint c: include header -> #include <stdio.h> #c` | code `#include <stdio.h>`, tags `c` |
| `> hint sh: shebang -> #!/bin/bash #linux` | code `#!/bin/bash`, tags `linux` |
| `> hint css: red -> color: #f00; #css` | code `color: #f00;`, tags `css` |
| ``> hint css: red -> `color: #f00 #fff` #css`` | code `color: #f00 #fff` (backticks win), tags `css` |
| `> hint php: arrow -> $a->b() #php` | split on first ` -> ` only; code `$a->b()`, tags `php` |
| `> hint no code here #todo` | no code, tags `todo` |
| `> note long text with # in the middle` | no tags |
| `#tag` uppercase / duplicates | lower-cased, de-duplicated, max 20 tags |

### 10.7 Review button labels (accessibility, A-07)

| Button | Key | Colour | Icon | Secondary text |
| :--- | :--- | :--- | :--- | :--- |
| Forgot | `1` | `error` | `ReplayOutlined` | next interval (`1 d`) |
| Hard | `2` | `warning` | `RemoveOutlined` | next interval |
| Fresh | `3` | `success` | `CheckOutlined` | next interval |

---

## 11. Sources

- Material UI — upgrade to v9: https://mui.com/material-ui/migration/upgrade-to-v9/ · versions & release schedule: https://mui.com/versions · v9 announcement: https://mui.com/blog/introducing-material-ui-v9 · v7 upgrade/CSS variables: https://mui.com/material-ui/migration/upgrade-to-v7
- Capacitor 8 update guide: https://capacitorjs.com/docs/next/updating/8-0 · announcement: https://ionic.io/blog/announcing-capacitor-8
- `@capgo/capacitor-fast-sql`: https://github.com/Cap-go/capacitor-fast-sql · docs: https://capgo.app/docs/plugins/fast-sql/
- Gemini embeddings: https://ai.google.dev/gemini-api/docs/embeddings · Vertex text embeddings: https://docs.cloud.google.com/vertex-ai/generative-ai/docs/embeddings/get-text-embeddings
- Neon Free plan & limits: https://neon.com/docs/introduction/limits · https://neon.com/faqs/managed-postgres-databases-free-tier
- Vercel Hobby plan: https://vercel.com/docs/plans/hobby · Fluid compute limits: https://vercel.com/changelog/higher-defaults-and-limits-for-vercel-functions-running-fluid-compute
- Better Auth security: https://better-auth.com/docs/beta/reference/security · Better Auth in Capacitor: https://capgo.app/blog/how-to-use-better-auth-in-capacitor-apps/
- FSRS / `ts-fsrs`: https://github.com/open-spaced-repetition/ts-fsrs · FSRS ecosystem: https://github.com/open-spaced-repetition/awesome-fsrs

*End of document.*
