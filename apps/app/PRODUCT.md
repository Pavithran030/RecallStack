# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Everyday learners & general note-takers**: People capturing recipes, errands, checklists, ideas, reading highlights, language vocabulary, travel plans, and life admin across phone and desktop.
- **Students, researchers & knowledge workers**: People organizing structured study notes, lecture summaries, meeting decisions, and citations with spaced-repetition memory reinforcement.
- **Technical practitioners & builders**: People keeping optional reference snippets, formulas, CLI notes, or technical troubleshooting records alongside everyday notes in one workspace.

## Product Purpose

RecallStack unifies fast everyday note-taking with deliberate long-term recall in a single offline-first workspace across Web PWA and Capacitor Android. Users capture quick thoughts, checklists, templates, or long-form notes in seconds, organize them cleanly by collection, template, pin state, and tags, and review anything worth remembering permanently through spaced repetition.

## Positioning

Unlike developer-only snippet managers or passive note apps where information disappears into folders, RecallStack works equally well for common everyday notes and specialized study/reference knowledge while keeping spaced-repetition review, local-first offline speed, and encrypted mobile persistence at the center.

## Operating Context

- **Devices & light**: Desktop monitors in offices/home study, mobile browsers on the go, and Capacitor Android (`dev.recallstack.app`) in both bright daylight and evening dark environments.
- **Workflows**: Quick capture (single bar or `Ctrl+K` / mobile `+`), template-assisted note creation (`Blank Note`, `Study Card`, `Book Highlight`, `Meeting Note`, `Checklist`, `Reference / Code`), interactive checklist ticking directly in notes, pinned/collection browsing with instant local + hybrid server search, distraction-free review deck (`SM-2` and `FSRS-6`), activity/retention progress tracking, and Markdown/JSON backups.

## Capabilities and Constraints

- Keep the **RecallStack** product identity, Neon Postgres + Drizzle schema, Hono Sync v2 push/pull API (`expectedVersion` conflict detection, tombstones, client UUIDv7), Better Auth (invite-only default + cookie on Web + Keystore Bearer on Android), `@capgo/capacitor-fast-sql` encrypted SQLite on Android, IndexedDB on Web, `FLAG_SECURE`, and `gemini-embedding-001` background semantic search with `private` / secret-scan protections.
- Replace all developer-only UI copy, layouts, starter content, and template defaults with universal everyday + specialized workflows (multi-purpose templates, interactive Markdown checklists, clean formatting toolbar, pinned notes, and collections/topics beyond flat tags).
- Complete visual UI redesign removing generic AI-slop templates, identical stacked card borders, and developer-only framing.
- No Docker, no paid services, strict `@capacitor/*`/`@capgo/*` boundary inside `apps/app/src/platform/**`, and strict WCAG AA contrast & Axe accessibility across light and dark viewports.

## Brand Commitments

- Keep **RecallStack** name and Android package ID (`dev.recallstack.app`).
- Keep Material UI v9 (`@mui/material` / `@mui/icons-material`) or cleanly themed tokens compliant with strict TypeScript, ESLint, and accessibility checks.

## Evidence on Hand

- Existing working monorepo at `packages/shared`, `packages/db`, `apps/api`, and `apps/app` with PGlite Postgres, IndexedDB, and `sql.js` tests plus Playwright verification.
- Existing screenshots in artifacts directory reflect the earlier developer-only UI to be replaced.

## Product Principles

1. **Universal first, specialized on demand**: Everyday notes, checklists, and reading highlights feel effortless immediately; study cards, citations, and optional reference/code blocks appear cleanly when needed without cluttering casual notes.
2. **Instant offline capture & zero lock-in**: Every edit, checklist toggle, pin, and review commits locally in milliseconds and exports cleanly to plain Markdown or JSON.
3. **Calm operational clarity**: Interfaces prioritize reading comfort, legible scan hierarchy, predictable back/keyboard navigation, and clear sync/conflict state over decorative clutter.
4. **Private by default**: Users can isolate sensitive personal notes from cloud AI indexing with one switch.

## Accessibility & Inclusion

- WCAG 2.1 AA minimum color contrast (`>= 4.5:1` body text, `>= 3:1` UI graphics) across light and dark color schemes, visible keyboard focus indicators, proper landmark/list semantics (`<ul>`/`<li>`), `>= 44x44px` mobile touch targets, and `prefers-reduced-motion` support.
