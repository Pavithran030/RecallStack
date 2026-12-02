---
name: RecallStack — Botanical Field Folio
description: An unboxed, hairline-ruled field notebook and spaced recall workspace blending deep pine navigation with sunlit chalk paper and editorial serif titles.
colors:
  pine-rail: "#14362B"
  pine-deep: "#0E271E"
  warm-chalk: "#F5F5F0"
  pure-sheet: "#FFFFFF"
  soft-sage: "#E8EEE9"
  ochre-horizon: "#FFF7EB"
  ochre-ink: "#8A4206"
  ochre-border: "#E9C896"
  forest-ink: "#14221B"
  botanical-slate: "#4F5D55"
  hairline-rule: "#DFDFD6"
  pine-charcoal: "#111413"
  pine-sheet-dark: "#181C1A"
  rail-dark: "#0D1A15"
  sage-emerald: "#6EE7B7"
  dark-ink: "#F2F4F0"
  dark-muted: "#B0BDB5"
  dark-rule: "#2A332E"
typography:
  display:
    fontFamily: "'Literata Variable', 'Literata', Georgia, serif"
    fontSize: "1.875rem"
    fontWeight: 600
    lineHeight: 1.18
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "'Literata Variable', 'Literata', Georgia, serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.28
    letterSpacing: "-0.015em"
  title:
    fontFamily: "'Hanken Grotesk Variable', 'Hanken Grotesk', system-ui, sans-serif"
    fontSize: "0.9875rem"
    fontWeight: 600
    lineHeight: 1.35
  subheading:
    fontFamily: "'Literata Variable', 'Literata', Georgia, serif"
    fontSize: "1.15rem"
    fontWeight: 600
    lineHeight: 1.32
  body:
    fontFamily: "'Hanken Grotesk Variable', 'Hanken Grotesk', system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.62
  label:
    fontFamily: "'Hanken Grotesk Variable', 'Hanken Grotesk', system-ui, sans-serif"
    fontSize: "0.84375rem"
    fontWeight: 500
    lineHeight: 1.55
  caption:
    fontFamily: "'Hanken Grotesk Variable', 'Hanken Grotesk', system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.4
  mono:
    fontFamily: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace"
    fontSize: "0.84375rem"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  chip: "6px"
  surface: "8px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.pine-rail}"
    textColor: "{colors.pure-sheet}"
    rounded: "{rounded.surface}"
    padding: "8px 16px"
    height: "40px"
  rail-cta:
    backgroundColor: "{colors.warm-chalk}"
    textColor: "{colors.forest-ink}"
    rounded: "{rounded.surface}"
    padding: "8px 16px"
    height: "42px"
  sheet-surface:
    backgroundColor: "{colors.pure-sheet}"
    textColor: "{colors.forest-ink}"
    rounded: "{rounded.surface}"
    padding: "20px"
  horizon-panel:
    backgroundColor: "{colors.ochre-horizon}"
    textColor: "{colors.forest-ink}"
    rounded: "{rounded.surface}"
    padding: "20px"
  filter-chip-active:
    backgroundColor: "{colors.pine-rail}"
    textColor: "{colors.pure-sheet}"
    rounded: "{rounded.chip}"
    padding: "4px 10px"
  formatting-toolbar:
    backgroundColor: "{colors.soft-sage}"
    textColor: "{colors.forest-ink}"
    rounded: "{rounded.surface}"
    padding: "2px 4px"
---

# Design System: RecallStack — Botanical Field Folio

## Overview

**Creative North Star: "The Botanical Field Folio"**

RecallStack treats everyday notes, interactive checklists, book highlights, study flashcards, and technical references like pages in a durable field journal. Rather than enclosing every fragment inside shadowed dashboard cards, screens layer a grounded deep botanical pine workspace rail beside sunlit warm-chalk canvas space structured by crisp 1px horizontal hairlines.

This visual language works equally well in bright study environments and evening reading sessions. Light mode anchors the reader in warm paper and forest-charcoal ink, while dark mode shifts smoothly into pine-charcoal surfaces accented with high-contrast emerald sage so late-night recall feels restorative rather than clinical.

- **Key Characteristics:**
  - Deep botanical pine sidebar rail framing a calm warm-chalk workspace canvas
  - Warm editorial serif headings (`Literata Variable`) paired cleanly with humane grotesk UI prose (`Hanken Grotesk Variable`)
  - Flat paper hierarchy built with `1px` hairline rules and muted sage surface tints instead of drop shadows
  - Warm ochre tints reserved strictly for spaced-review readiness and pinned favorites
  - Zero decorative eyebrows, stacked uniform card grids, or developer-only visual jargon

## Colors

Light mode pairs warm herbarium paper with high-contrast pine navigation; dark mode shifts surfaces onto pine-charcoal illuminated by sage emerald and golden amber.

### Primary
- **Pine Rail** (`{colors.pine-rail}`): Primary action buttons in light mode, persistent desktop workspace sidebar, active filter pills, and focus outlines.
- **Pine Deep** (`{colors.pine-deep}`): Hover and deep structural border anchor inside the workspace rail.
- **Sage Emerald** (`{colors.sage-emerald}`): High-contrast primary CTA background, active navigation highlight, and heatmap intensity accent in dark mode.

### Secondary
- **Ochre Horizon** (`{colors.ochre-horizon}`): Warm paper tint applied strictly to the active "Due for Review" workspace plate when items await recall.
- **Ochre Ink** (`{colors.ochre-ink}`): Foreground icon and status text for pinned notes and urgent recall badges.
- **Ochre Border** (`{colors.ochre-border}`): Perimeter hairline around the active review horizon plate.

### Neutral
- **Warm Chalk** (`{colors.warm-chalk}`): Main light viewport ground (`background.default`) and high-contrast CTA fill inside the dark pine sidebar.
- **Pure Sheet** (`{colors.pure-sheet}`): Elevated light reading sheets, inline composer, and modal paper backgrounds.
- **Soft Sage** (`{colors.soft-sage}`): Restrained surface tint for Markdown formatting toolbars, collection pills, code references, and empty heatmap cells.
- **Forest Ink** (`{colors.forest-ink}`): Primary body and display ink on light surfaces (~14:1 contrast on chalk).
- **Botanical Slate** (`{colors.botanical-slate}`): Secondary descriptions, timestamps, and field labels (`>= 6.4:1` contrast).
- **Hairline Rule** (`{colors.hairline-rule}`): `1px` dividers, input borders, and ledger column separators.
- **Pine Charcoal** (`{colors.pine-charcoal}`), **Pine Sheet Dark** (`{colors.pine-sheet-dark}`), **Rail Dark** (`{colors.rail-dark}`), **Dark Ink** (`{colors.dark-ink}`), **Dark Muted** (`{colors.dark-muted}`), **Dark Rule** (`{colors.dark-rule}`): Complete dark-mode tonal counterpart across sheets, navigation, rules, and body ink.

**The Scoped Accent Rule.** Reserve saturated ochre (`{colors.ochre-horizon}` / `{colors.ochre-ink}`) solely for spaced-repetition readiness and pin state; keep writing and reading surfaces quiet monochrome chalk and pine.

**The Token Separation Rule.** Define raw hex colors exclusively inside [theme.ts](file:///E:/Projects/RecallStack/apps/app/src/theme/theme.ts) and [app.css](file:///E:/Projects/RecallStack/apps/app/src/theme/app.css); feature components consume only `theme.vars` or `--rs-*` custom properties.

## Typography

**Display Font:** `Literata Variable` (fallback `Literata`, `Georgia`, serif)
**Body Font:** `Hanken Grotesk Variable` (fallback `Hanken Grotesk`, `system-ui`, sans-serif)
**Code / Reference Font:** `JetBrains Mono Variable` (scoped strictly to `.code-reference` blocks)

**Character:** Literary serif headings establish editorial gravity for note titles and view headers while open, crisp grotesk body ink keeps long checklists, study notes, and filter rows effortless to scan.

### Hierarchy
- **Display (`h1`)** (600 weight, `1.875rem` / 30px, `1.18` line-height, `-0.02em` tracking): Page titles (`Today`, `Library`, `Progress`, `Settings`), reading note headlines, and active recall prompts.
- **Headline (`h2`)** (600 weight, `1.25rem` / 20px, `1.28` line-height, `-0.015em` tracking): Workspace sections (`Pinned & Recent Notes`, `Due for Review`, `12-Week Activity`, `Mastery Breakdown`) and brand mark (`RecallStack`).
- **Title (`h3`)** (600 weight, `0.9875rem` / 15.8px, `1.35` line-height): Sidebar subsection labels and secondary widget headers (`Active Checklists`, `Related Notes`).
- **Body (`body1`)** (400 weight, `0.9375rem` / 15px, `1.62` line-height): Reading measure capped at `68ch` inside [ItemPage.tsx](file:///E:/Projects/RecallStack/apps/app/src/features/item/ItemPage.tsx) for comfortable prose and checklist scanning.
- **Label (`body2` / `caption`)** (500 weight, `0.84375rem` / 13.5px, `1.55` line-height): Summaries, chip labels, timestamps, and `.tabular-nums` numeric counters (task counts, streaks, intervals).

**The No-Monospace-Chrome Rule.** Monospace glyphs apply strictly inside `.code-reference` formula/snippet blocks and never appear on navigation tags, timestamps, streak pills, or counts.

**The Heading Autonomy Rule.** Headings speak on their own without tracked uppercase eyebrow kickers stacked above them.

## Layout

Desktop (`md+`, `>= 900px`) fixes a `248px` left pine workspace rail alongside a scrollable `maxWidth="lg"` sunlit canvas. `TodayPage` uses an asymmetric `12`-column CSS/MUI Grid (`8` primary composer and ruled notes column paired beside `4` due-horizon and checklist tracker column with `24px` gutter).

Mobile (`< 900px`) collapses the sidebar into a sticky `56px` pine top `AppBar` with safe-area padding (`.safe-top`), a fixed bottom `BottomNavigation` bar (`.safe-bottom`), and generous vertical container padding (`pb: 12` / `96px`). Single-surface screens (`Review`, `Progress`, `Settings`) align comfortably within centered reading widths (`640px`–`740px` for focused review; full `lg` container for Progress ledger and Settings).

## Elevation & Depth

Surfaces are completely flat (`elevation={0}`, zero ambient blur shadows). Separation between canvas paper and elevated reading/editor sheets is conveyed cleanly through crisp `1px` perimeter hairlines (`{colors.hairline-rule}` / `{colors.dark-rule}`), vertical/horizontal dividers inside single ledger containers (`ProgressPage`), and gentle value shifts (`{colors.warm-chalk}` -> `{colors.pure-sheet}` -> `{colors.soft-sage}`).

**The Flat-By-Default Rule.** Sheets rest directly on the chalk ground at `elevation: 0` with `1px` rules; depth shifts only via subtle surface tint or `2px` focus rings on interaction.

## Shapes

- **Paper Sheets & Buttons:** Crisp `8px` corners (`{rounded.surface}`) balanced between rigid ledger boxes and soft friendly pills.
- **Filter Chips & Badges:** Compact `6px` radius (`{rounded.chip}`) keeping multiple inline template or `#tag` tokens visually quiet.
- **Tactile Feedback & Browser Chrome:** Styled `::selection` with soft sage fill, crisp `2px` `:focus-visible` pine/emerald rings, thin `8px` rounded scrollbars, and disabled chip background fade transitions (`border-color 120ms ease-out`) so rapid filter switches never flash intermediate low-contrast states.

## Components

### Buttons
Minimal, grounded actions prioritizing clear labels and generous hit height (`minHeight: 40px`, `42px` in sidebar CTA, `48px`–`52px` in Review).
- **Shape:** Gently crisp rectangular edges (`8px` radius).
- **Primary:** Solid `{colors.pine-rail}` fill with crisp white ink in light mode (`{colors.sage-emerald}` with `#081812` ink in dark mode), zero elevation.
- **Hover / Focus:** Clean opacity or deep-pine tint shift paired with explicit `2px solid` `:focus-visible` outline (`offset: 2px`).
- **Secondary / Ghost:** Outlined `1px` `{colors.hairline-rule}` framing or low-emphasis text buttons; destructive delete actions sit isolated in open whitespace away from primary save/edit controls.

### Chips
Quiet rectangular pill markers used for template presets, collection indicators, checklist progress (`2/5 done`), and Library filter controls.
- **Style:** `6px` corners (`{rounded.chip}`), `1px` divider border when inactive, `{colors.pine-rail}` solid fill when active filter.
- **State:** Instant state transitions on text/background pair (`border-color 120ms ease-out`) to preserve `>= 4.5:1` WCAG AA contrast continuously on toggle; interactive chips never nest inside outer `ListItemButton` controls.

### Containers & Ruled Lists
Unboxed editorial rows and single unified containers replace stacked card grids.
- **Corner Style:** `8px` outer radius on composer/editor paper sheets; flat `0px` inner rows.
- **Background:** Elevated `{colors.pure-sheet}` (light) or `{colors.pine-sheet-dark}` (dark), with `{colors.ochre-horizon}` reserved for Due for Review.
- **Border & Dividers:** `1px solid` rules separate list items (`Pinned & Recent Notes`, `Library`, `Active Checklists`) and the 3-column `Progress` summary strip inside one shared container.

### Formatting Toolbar & Inputs
Lightweight Markdown editing strip directly integrated with everyday notes and checklists.
- **Style:** Anchored strip tinted `{colors.soft-sage}` housing 7 square icon buttons (`36px x 36px`) for heading, bold, italic, `- [ ]` checklist, bullet list, blockquote, and optional reference block.
- **Fields:** Standard outlined MUI text fields and free-solo `Collection` autocomplete matching active notebook names.

### Navigation
High-contrast dark botanical sidebar anchored cleanly against open canvas space.
- **Desktop (`248px`):** `{colors.pine-rail}` background, chalk-filled `+ New Note (Ctrl+K)` top button, 4 core views (`Today`, `Library`, `Progress`, `Settings`), hairline divider into dynamic `Notebooks` (`Pinned` + Collections with right-aligned `.tabular-nums` counts), and bottom sync/library mode footer.
- **Mobile:** Pine `AppBar` top strip (`56px`) paired with bottom 4-tab bar and subtle contextual `+` FAB hidden on Today `/` (where the composer sits inline) and Review `/review`.

## Do's and Don'ts

### Do:
- **Do** preserve `1px` hairline rules and asymmetric `8:4` workspace proportions on desktop rather than boxing every note row into individual cards.
- **Do** apply `.tabular-nums` on every numeric streak, checklist counter (`2/5`), review count, and notebook count.
- **Do** isolate potentially destructive buttons (`Delete note`) in open whitespace at the bottom of the reading sheet rather than alongside `Edit`.
- **Do** keep starter notes, placeholders, and templates domain-agnostic across everyday life, study, reading, work, and optional technical reference.

### Don't:
- **Don't** place tracked uppercase eyebrow kickers above headings.
- **Don't** render multiple clickable `Chip` elements inside a `ListItemButton` (violates WCAG `nested-interactive`).
- **Don't** show empty `Code Snippet` or `Language` fields by default on casual notes; keep reference blocks behind an opt-in collapse toggle unless the `Reference` template is selected or content already exists.
- **Don't** use raw hex colors inside feature `.tsx` components—add semantic CSS variables or MUI palette tokens centrally in `theme.ts` and `app.css`.
