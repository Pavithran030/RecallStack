# RecallStack — Environment & Deployment Guide

This guide covers configuring `.env` variables, provisioning **Neon Postgres & Auth**, running the stack locally, deploying Web + API to **Vercel**, and building **Android APKs** via GitHub Actions CI.

---

## Part 1: Step-by-Step `.env` Configuration

### Step 1: Create `.env` from `.env.example` first
From the project root (`E:\Projects\RecallStack`) in PowerShell:

```powershell
Copy-Item .env.example .env
```

*(Creating `.env` **before** running `neon deploy` ensures `neon deploy` merges Neon environment variables directly into `.env` rather than creating a separate `.env.local`.)*

---

### Step 2: Populate `DATABASE_URL` (Neon Postgres)

**Option A — Using Neon CLI (recommended since `.neon` is already linked):**
1. Authenticate in an interactive terminal:
   ```powershell
   neon login
   ```
2. Provision services from [neon.ts](./neon.ts) and pull env vars into `.env`:
   ```powershell
   neon deploy
   ```
   *(You can also fetch the pooled connection string manually with `neon connection-string --pooled`.)*

**Option B — Copy manually from Neon Console:**
1. Open the Neon Console → Org `org-super-bar-82973340` → Project `spring-bonus-15285990` → Branch `production`.
2. Click **Connect**, select **Pooled connection**, copy the URI, and set:
   ```env
   DATABASE_URL=postgresql://<user>:<password>@<endpoint>-pooler.<region>.aws.neon.tech/<db>?sslmode=require
   ```
   > **Tip**: Keep the `-pooler` URL for `DATABASE_URL` in API runtime; if schema migrations ever hit pooler restrictions, temporarily supply the direct (non-`-pooler`) URL when running `pnpm db:migrate`.

---

### Step 3: Generate `BETTER_AUTH_SECRET`
[apps/api/src/auth.ts](./apps/api/src/auth.ts) enforces a minimum length of 16 characters (use 32+ random bytes). Generate a strong secret in PowerShell with Node:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Paste the result into `.env`:
```env
BETTER_AUTH_SECRET=<paste-generated-base64-secret>
```

---

### Step 4: Set `BETTER_AUTH_URL`
Controls Better Auth callback URLs and whether HTTPS-only secure cookies are enabled:

- **Local development** (matches [apps/api/src/dev.ts](./apps/api/src/dev.ts) port `8787`):
  ```env
  BETTER_AUTH_URL=http://localhost:8787
  ```
- **Production (Vercel)** *(set in Vercel Environment Variables, not local `.env`)*:
  ```env
  BETTER_AUTH_URL=https://your-project.vercel.app
  ```

---

### Step 5: Set `GEMINI_API_KEY` (Server-Side Only)
Used by [apps/api/src/embeddings.ts](./apps/api/src/embeddings.ts) (`gemini-embedding-001`, 768 dimensions) for semantic vector indexing and Top-5 Related Notes:

1. Create an API key in [Google AI Studio](https://aistudio.google.com/apikey).
2. Add it to `.env` **without** a `VITE_` prefix so it never enters Web or Android bundles:
   ```env
   GEMINI_API_KEY=AIzaSy...
   ```
   *(Optional during initial local testing: leaving `GEMINI_API_KEY` blank degrades search cleanly to PostgreSQL FTS + trigram keyword fallback.)*

---

### Step 6: Set `TRUSTED_ORIGINS`
Comma-separated origins permitted by Better Auth, CORS, and the CSRF `Origin` check in [apps/api/src/app.ts](./apps/api/src/app.ts):

- **Local dev `.env`**:
  ```env
  TRUSTED_ORIGINS=http://localhost:5173,https://localhost,capacitor://localhost
  ```
- **Production (Vercel)**:
  ```env
  TRUSTED_ORIGINS=https://your-project.vercel.app,https://localhost,capacitor://localhost
  ```
  *(Note: `https://localhost` and `capacitor://localhost` allow Capacitor Android WebView origins to authenticate via Bearer tokens against your Vercel backend.)*

---

### Step 7: Set `VITE_API_BASE_URL`
Read at frontend build time by [apps/app/src/data/api-client.ts](./apps/app/src/data/api-client.ts):

- **Local dev & Vercel Web deployment**: Leave empty (`VITE_API_BASE_URL=`) so requests use same-origin `/api/*` (proxied to `:8787` locally via [vite.config.ts](./apps/app/vite.config.ts) and handled by [vercel.json](./vercel.json) on Vercel).
- **Android APK CI builds** *(set in GitHub Repo → Settings → Variables → Actions)*:
  ```env
  VITE_API_BASE_URL=https://your-project.vercel.app
  ```
  *(RecallStack does not store any device-local note database. Both Web and Android APK connect strictly to your live Neon Postgres backend, so signing in with the same email accesses the exact same cloud library across devices.)*

### Step 8: Public Email Signup & Verified APK App Links
- **Open Email Signup (`ALLOW_PUBLIC_SIGNUP`)**: Defaults to enabled when `INVITE_CODE` is unset so Web and Android APK users can register fresh email accounts with Terms & Privacy consent. Set `ALLOW_PUBLIC_SIGNUP=false` (optionally with `INVITE_CODE`) if you ever want an invite-only private instance.
- **Verified Digital Asset Links (`ANDROID_SHA256_FINGERPRINT`)**: Set to the SHA-256 certificate digest of your Android release keystore (`AA:BB:CC:...`) so `https://your-project.vercel.app/.well-known/assetlinks.json` publishes verified App Links metadata for `dev.recallstack.app`.

---

### Complete Example `.env` (Local Full-Stack)

```env
# Database (Neon Serverless Postgres)
DATABASE_URL=postgresql://neondb_owner:yourpass@ep-example-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require

# Self-Hosted Better Auth
BETTER_AUTH_SECRET=k8x9P2vQ...your-32-byte-base64-secret...==
BETTER_AUTH_URL=http://localhost:8787

# Gemini Embeddings (Server-only)
GEMINI_API_KEY=AIzaSyYourGeminiApiKeyHere

# Allowed CORS / CSRF Origins
TRUSTED_ORIGINS=http://localhost:5173,https://localhost,capacitor://localhost

# Frontend API Base (empty locally and on Vercel Web)
VITE_API_BASE_URL=
```

---

### Step 8: Load Root `.env` Locally & Run Database Migrations
[packages/db/src/migrate.ts](./packages/db/src/migrate.ts), [packages/db/drizzle.config.ts](./packages/db/drizzle.config.ts), and [apps/api/src/dev.ts](./apps/api/src/dev.ts) read `process.env.*` directly while executing inside their workspace subdirectories (`packages/db` and `apps/api`), so Node does not automatically load root `.env`.

Load `.env` into your PowerShell session before migrating or launching the local API:

```powershell
Get-Content .env | ForEach-Object {
  if ($_ -match '^\s*([^#=]+?)\s*=\s*(.*)\s*$') {
    [Environment]::SetEnvironmentVariable($matches[1], $matches[2], 'Process')
  }
}

pnpm db:migrate
pnpm dev:api
```

In a second terminal:
```powershell
pnpm dev:app
```

---

## Part 2: Production Deployment Targets

### 1. Database & Auth → **Neon**
- Config files: [neon.ts](./neon.ts) and `.neon` (Org `org-super-bar-82973340`, Project `spring-bonus-15285990`, Branch `production`).
- Run `neon login` → `neon deploy` → `pnpm db:migrate` (with `DATABASE_URL` exported) to apply Drizzle tables, `pgvector` / `pg_trgm` extensions, weighted FTS triggers, and `submit_review_tx`.

### 2. Web App + API Backend → **Vercel**
Configured in [vercel.json](./vercel.json) (`apps/app/dist` static output + `/api/*` rewritten to `api/index.mjs`):

1. Connect the GitHub repository to a Vercel project (Root Directory: `.`).
2. Add Production/Preview Environment Variables in Vercel:
   - `DATABASE_URL` (Neon pooled URL)
   - `BETTER_AUTH_SECRET`
   - `BETTER_AUTH_URL` (`https://<your-vercel-domain>`)
   - `GEMINI_API_KEY`
   - `TRUSTED_ORIGINS` (`https://<your-vercel-domain>,https://localhost,capacitor://localhost`)
   - Leave `VITE_API_BASE_URL` unset on Vercel.
3. Deploy and verify readiness at `https://<your-vercel-domain>/api/health`.

### 3. Verified & Signed Android APK → **GitHub Actions CI**
Configured in [.github/workflows/android-build.yml](./.github/workflows/android-build.yml) and [.github/workflows/android-release.yml](./.github/workflows/android-release.yml):

1. Push the repository to GitHub (`main` branch).
2. In GitHub **Settings → Secrets and variables → Actions**:
   - **Variable** `VITE_API_BASE_URL` = `https://<your-vercel-domain>` *(must be `https://`, without trailing slash)*.
   - **Secrets** (recommended for verified trusted APK releases & upgrades):
     - `ANDROID_KEYSTORE_BASE64`: base64 of your persistent `.keystore` (`[Convert]::ToBase64String([IO.File]::ReadAllBytes("recallstack-release.keystore"))`)
     - `ANDROID_KEYSTORE_PASSWORD`
     - `ANDROID_KEY_ALIAS`
     - `ANDROID_KEY_PASSWORD`
3. Trigger or tag a release (`v*`) to publish `recallstack-release.apk`, SHA-256 checksum `recallstack-release.apk.sha256`, and verify APK certificates (`apksigner verify`).
4. Copy the SHA-256 certificate digest printed by `apksigner` / `keytool -list -v` into Vercel's `ANDROID_SHA256_FINGERPRINT` variable so `/.well-known/assetlinks.json` serves your verified certificate. For zero-warning Android Play Protect distribution outside developer testing, enroll your signing key / upload AAB via Google Play Console.
