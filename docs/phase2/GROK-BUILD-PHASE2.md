# GROK BUILD — RWS v2 Phase 2 ("Origami Play")

Paste everything below the line into Grok Build as one prompt. Prepared 15 Dec 2026 by RWS Product Team for Manzar Imam.

---

You are implementing Phase 2 of Remote Work Syndicate (RWS) v2: the "Origami Play" design and motion system. Work like a careful senior engineer on a production codebase, not a demo.

## 0. Repo, branch and assets
- Repo: `connectwithmanzar/rws-v2`. Branch: **`build/v2`** (HEAD at the time of writing: `2c47334`, "fix: 44px hits, full-width mobile nav, and breadcrumb slashes"). Commit and push only to `build/v2`. Draft PR #1 (build/v2 → main) already exists; each push runs CI and the Preview workflow, which comments the preview URL on PR #1.
- Stack: Astro 7 + React 19 islands (`@astrojs/react`), `@astrojs/cloudflare` on Cloudflare Workers, pnpm 10, Node 22. Styles are plain CSS in `src/styles/*.css` with tokens in `src/styles/tokens.css`.
- Design assets are in the attached zip `rws-phase2-handoff.zip` (Manzar uploads it with this prompt). Unzip its contents into `docs/phase2/` on `build/v2` and commit them as docs only:
  ```bash
  mkdir -p docs/phase2 && unzip -o rws-phase2-handoff.zip -d docs/phase2
  ```
  Logo animation decision: use **A, dot drop** (final, confirmed by Manzar).
  Contents and where each piece goes:
  | Asset (docs/phase2/…) | Destination in repo | Notes |
  |---|---|---|
  | `DESIGN-v2.md` | `docs/DESIGN-v2.md` (move) | **The spec. Source of truth for tokens, motion, copy and page structure.** Link it from `docs/DESIGN.md`. |
  | `tokens.css` | `src/styles/tokens.css` (replace) | Same token names as today plus additions. |
  | `character/character.svg` | `src/components/marketing/character/character.svg` | The SVG character (fallback and reduced-motion version). |
  | `character/prototype-app.js` | reference only, port to TS | Working controller for the character, day story, drawn line and scripted chat. |
  | `prototype-c/` (index.html, base.css, theme.css, app.js) | stays in `docs/phase2/prototype-c/`, reference only | The approved visual. Live: https://rws-proto-c.manzar298.workers.dev |
  | `shots/*.png` | stays in `docs/phase2/shots/` | Approved screenshots at 1440 / 390 / reduced motion. |
  | `character.riv` (only if present) | `public/character.riv` | Not included at launch (Rive is "later"). Code must work with or without it. |
  | `palettes.py` | `docs/phase2/palettes.py` | Contrast checker for the palette. |
  | `rive-source/` | stays in `docs/phase2/rive-source/` | Rive CLI project (RML) that builds `character.riv`. Do not build it in CI; it needs a Rive login. |
  | `logo/` | see the "Logo" section below | Final logo: mark, lockups, favicons, og-image, animations. Usage in `logo/LOGO-USAGE.md`. |
  If the branch is missing, stop and report "handoff branch not found". Do not invent the assets.

## 1. Read first
1. `docs/DESIGN.md` (current Meridian rules) and `docs/phase2/DESIGN-v2.md` (new spec) in full.
2. `src/styles/tokens.css`, `base.css`, `marketing.css`, `src/pages/index.astro`, `how-we-vet.astro`, `src/lib/seo/sitemap.ts`, `SiteHeader.astro`, `SiteFooter.astro`; `src/components/marketing/*`; `tests/e2e/*`.
3. Open `docs/phase2/prototype-c/index.html` locally (or the live URL) and compare with the shots.

## 2. Two zones (non-negotiable)
- **Marketing zone** = `/` and `/how-we-vet` only. Referral programmes are **internal only** and leave the public site (Step 0b). Full Origami treatment: tinted sections, dog-ear cards, the character, scroll story, drawn line, scripted AI search, reveals.
- **App zone** = `/jobs`, `/jobs/[slug]`, `/match`, `/alerts`, `/companies/*`, programmatic list pages, `/report`, `/admin/*`. Restyle **through tokens only** (new colours, fonts and radii arrive via `tokens.css`). No new layouts, no illustrations, no dog-ears, no springs, no scroll-linked effects. Any transition on frequently clicked UI ≤ 150 ms (`--dur-1`). Supporting colours only as small category tags. Fix any contrast regressions the token swap causes.

## 3. Build order
### Step 0b — Take referral programmes off the public site (data stays)
Manzar's call: referral programmes are for internal use, not for visitors.
- Remove every public link: the "Referral programs" item in `SiteHeader.astro` nav, the footer link in `SiteFooter.astro`, the `ReferralTeaser` on `/` (delete the component and its import), the "Browse referral programs" link on `/how-we-make-money`, and the `/referral-programs` link on `/affiliate-disclosure`. Reword any copy there that points visitors to a referral directory. Keep the disclosure pages accurate.
- Public routes `/referral-programs`, `/referral-programs/[slug]` and `/go/ref/[id]` must return **404** (set `Astro.response.status = 404` and render the 404 page, or delete the page files). Optional alternative: move the directory view behind `/admin` using the existing admin auth. Do not invent a new auth scheme.
- Sitemaps and SEO: remove `/referral-programs` and every `/referral-programs/<slug>` entry from `src/lib/seo/sitemap.ts` (static list and `loadPublishedReferralPrograms` loop). Drop that import if it becomes unused. No canonical tag, breadcrumb or JSON-LD may point to a referral URL. Add `Disallow: /go/` to robots only if it isn't already covered.
- **Do NOT delete or alter any referral data, tables, columns, migrations, seed data, `src/lib/referrals/*` services, admin referral tabs or `/api/admin/referrals/*`.** Only the public exposure goes.
- Tests to update, not weaken:
  - `tests/e2e/referrals.spec.ts`: keep the admin publish flow. Change the public assertions so `/referral-programs`, a slug page and `/go/ref/<id>` return 404, and add a check that the header and footer have no referral link.
  - `tests/e2e/a11y.spec.ts`: remove the two referral URLs from the page list.
  - `tests/unit/api-public-routes.test.ts`: the `/go/ref/[id]` cases now expect 404 (or remove the import if the route file is deleted, with a test that the path 404s in e2e).
  - `tests/unit/referral-sort.test.ts`: keep the data and sort logic tests. Only change click-tracking expectations if `/go/ref` is gone.
  - Sitemap and canonical tests (`tests/unit/jobs-match-seo.test.ts`, `tests/unit/seo.test.ts`, `tests/e2e/seo.spec.ts`): assert the sitemap has **no** `/referral-programs` URL, and that canonicals for `/` and `/how-we-vet` are unchanged.
- Commit: `feat(privacy): take referral programmes off the public site (data kept)`.

### Step 1 — Tokens and fonts
- Replace `src/styles/tokens.css` with `docs/phase2/tokens.css`.
- Add `@fontsource-variable/sora` (devDependency, OFL); copy its latin woff2 to `public/fonts/sora-latin.woff2`; add the `@font-face` in `base.css` (wght 100 800, swap); preload only Sora in `Base.astro`. Remove Bricolage from preload (keep the file until nothing references it).
- Grep for hard-coded Meridian hex values (`#2444cc`, `#0f1b2d`, `#f3f5f4`, `rgb(15 27 45`…) in `src/` and replace them with tokens.
- Run the whole app at 1440 and 390 and fix anything the swap broke. Commit: `feat(design): origami play tokens and Sora`.

### Step 2 — Marketing components (Astro, static-first)
Create under `src/components/marketing/`, following DESIGN-v2.md §10 for structure and **final copy (use it verbatim)**:
`HeroOrigami.astro` (search form is the existing search: GET `/jobs?q=…&type=…`, keep its behaviour), `DayStory.astro` + `StoryScene*.astro`, `AiConcept.astro`, `VetChecklist.astro`, `CloseBand.astro`, `PaperCard.astro` (dog-ear via `clip-path` + fold triangle, `--fold`). Put marketing CSS in `src/styles/marketing.css`.
- Every section renders complete, readable HTML with **no JS**. Islands enhance; they never own content.
- Keep the existing landing data (`loadLandingSnapshot`, preview `?state=loading|empty|error|long|success`) working; LatestRoles/AlertsBlock stay, restyled, placed after how we vet.
- Honesty rules: sample job cards say "Sample"; the AI section shows its honest note; no invented stats, testimonials, logos or counts.

### Step 3 — Islands (React, lazy)
All in `src/components/marketing/islands/`, written in TypeScript, no animation libraries (the prototype's springs are ~40 lines; port them). One shared rAF ticker module (`src/lib/motion/ticker.ts`) that sleeps when idle, and `src/lib/motion/spring.ts` with the presets from DESIGN-v2.md §3 (look 420/38/1, limb 170/20/1, hop 260/13/1, lean 140/18/1).
1. **`CharacterGuide.tsx`** (`client:idle`), wraps the hero character and the speech bubble. **Launch decision: ship the SVG character. Rive is "later"** and no `character.riv` is included now, but build the .riv slot and fallback exactly as below so dropping the file into `public/` later needs no code change.
   - On mount: if `matchMedia('(prefers-reduced-motion: reduce)')` is false **and** `HEAD /character.riv` returns 200, dynamically `import('@rive-app/canvas')` (add as a dependency, MIT; never in the initial bundle), render a single `<canvas>` with the same box size as the SVG (no CLS), load `/character.riv`, artboard `Character`, state machine `Guide`, inputs `lookX`/`lookY` (number 0–100), `wave`/`point`/`celebrate` (triggers), `isTyping` (boolean). If any of these is missing or loading throws, log once with `console.info` and fall back.
   - Fallback (and the default when no .riv): the inline SVG (`character.svg`) driven by the ported controller: idle + blink, pupils follow a fine pointer, wave on load (600 ms), point at the search input (atan2 from the shoulder) on search hover/focus and after 6 s idle (return after 4 s), bubble text on typing, celebrate hop + sparks on submit. Ticker sleeps when settled.
   - Reduced motion: no Rive, no blink, no hop, no auto-point loop; poses snap; the bubble text still changes. Coarse pointer: no cursor tracking.
   - Bubble is `aria-live="polite"`; the character is `aria-hidden`. Bubble copy from DESIGN-v2.md §6 H3.
   - Pause Rive and the ticker when the hero leaves the viewport (IntersectionObserver) and on `visibilitychange`.
2. **`DayStory` enhancer** (`client:visible`): adds `.scrub` to the server-rendered stacked chapters only when motion is allowed; sticky stage in a 420 vh track (380 vh ≤ 900 px); scroll progress → clock keyframes and chapter index (see prototype `hourAt`/`renderDay`); passive scroll listener coalesced into rAF; only transform/opacity/one CSS variable per frame.
3. **`DrawnLine`** (E2): story rail path and the page thread (≥ 1400 px only), `pathLength="1"` + dashoffset from `--draw`, `vector-effect: non-scaling-stroke`, stroke `--accent-action`. Reduced motion: fully drawn, static.
4. **`AiConcept.tsx`** (`client:visible`): the scripted chat from the prototype (suggestion chips, free text, parsed filter chips, 2 sample cards from a fixed pool). **No network calls, no LLM.** Always-visible honest note: "This is a scripted concept, no AI runs on this page. In the real version, AI only suggests; a person approves every listing before it goes public." Each reply ends with a "See matching roles" link to `/jobs?…` built from the parsed filters. Chat log `aria-live="polite"`.
5. **Section reveal**: one tiny IntersectionObserver script (12 px rise + fade, `--dur-reveal`, once). None under reduced motion.

### Step 4 — Pages
- `/`: hero → day story → AI concept → how we vet → latest roles → alerts → close band → footer (DESIGN-v2.md §10.1).
- `/how-we-vet`: §10.3 (pipeline with the drawn line, five checks, what we do not do, report link, about block).
- Keep all existing SEO (metadata, JSON-LD, sitemaps, canonical) and security headers intact.

### Step 5 — Tests (Playwright, `tests/e2e/phase2-motion.spec.ts`) and unit tests
- **Reduced motion**: context `reducedMotion: 'reduce'` on `/`: day story has no `.scrub`, all 4 chapters visible; no `canvas` for the character (SVG present); drawn lines fully drawn; AI concept reply appears; screenshot attached.
- **390 px**: viewport 390×844 (`isMobile`, `hasTouch`) on `/`, `/how-we-vet`, `/jobs`: `document.documentElement.scrollWidth <= 390`; every visible `a, button, input, select` ≥ 44 px tall (match the existing 44 px rule).
- **No overflow at 1440** on the same pages.
- **No console errors** on those pages (warnings allowed only for the Rive fallback info).
- **Character**: without `/character.riv` the SVG renders and hovering the search sets `data-state="point"`; with a stubbed 404 the island does not throw.
- **Honesty**: the AI section contains "scripted concept"; every sample card contains "Sample"; no page in the public build contains a link to `/referral-programs` or `/go/ref/`.
- **a11y**: extend the existing axe test to the three marketing pages (no serious/critical violations).
- Unit (vitest): spring settles for each preset; story `hourAt` keyframes; AI concept parser maps the two suggestion chips to the expected filters.
- Update existing e2e/unit tests only where the copy or structure intentionally changed (`home.spec.ts`, `tests/unit/landing.test.ts`, plus the referral-related tests listed in Step 0b); never delete a test to make CI pass, never weaken an assertion without saying why in the commit message.

## 4. Performance budget
- LCP < 2.5 s on Lighthouse mobile (Moto G Power profile) for `/` and `/how-we-vet`; the LCP element is the hero h1 text, never the character or a canvas. CLS < 0.05, TBT < 200 ms. Target ≥ 90 performance, 100 accessibility (prototype scored 99/100, LCP 1.6 s).
- Motion JS lazy: islands hydrate `client:idle`/`client:visible`; total marketing island JS ≤ 15 KB gzip excluding the Rive runtime; `@rive-app/canvas` only via dynamic import after the .riv HEAD check. No WebGL anywhere (budget is 0 used, hard cap 2 per page if ever added).
- Fonts: self-hosted woff2, `font-display: swap`, preload Sora only.
- Report the Lighthouse numbers for the preview URL.

## 5. Keep CI green
- Before every push run `pnpm qa:all` and `pnpm test:e2e` locally; CI also runs `format:check`, stylelint and gitleaks. Run `pnpm format` before committing.
- Small, reviewable commits (one per step above), conventional messages. If CI fails, fix forward on `build/v2`; do not disable checks, skip hooks, or add `.only`/`.skip`.
- Do not touch `.github/workflows/*`, `wrangler` config, DB migrations, secrets, env files or `.gitleaks.toml`.

## 6. Guardrails
- **Never merge to main**, never push to main, never mark PR #1 ready for review, never force-push or rewrite history on `build/v2`.
- **No DNS changes, no domain changes, no paid services or plan upgrades, no new third-party SaaS.** Free open-source packages only (MIT/OFL/Apache), and only: `@rive-app/canvas`, `@fontsource-variable/sora`.
- Never touch the Cloudflare Workers `night-owl-cafe`, `rws-proto-*` or `rws-motion-gallery`; deploy only through the existing Preview workflow.
- No secrets in code or public env vars. No new API routes for this phase. Do not publish scraped job text; listings link to their source.
- Do not change the vetting, ingest, matching, admin logic or database.
- If something in the spec conflicts with existing behaviour or tests, keep the behaviour, note it, and continue.

## Logo (final, chosen by Manzar on 15 Dec 2026)
The logo is **T24-a, the "bullet r"**: a lowercase r in ink `#1E2340` with a vermillion `#E4572E` dot at its upper left. Use the supplied files exactly as they are. Do not redraw, recolour or re-typeset them. Usage rules are in `docs/phase2/logo/LOGO-USAGE.md`.

| File in `docs/phase2/logo/` | Where it goes | Use |
|---|---|---|
| `favicon.svg`, `favicon.ico` | `public/` | Replace the current favicons. Link both in `Base.astro`. |
| `apple-touch-icon.png` (180) | `public/` | `<link rel="apple-touch-icon" href="/apple-touch-icon.png">` |
| `icon-192.png`, `icon-512.png`, `icon-512-maskable.png` | `public/` | Web app manifest icons, if a manifest exists. Mark the 512 maskable one with `purpose: "maskable"`. |
| `og-image.png` (1200x630) | `public/og-image.png` | Default `og:image` and `twitter:image` on every page that has no page-specific image. Use an absolute URL. |
| `rws-lockup-horizontal.svg` | inline in `SiteHeader.astro` (and the footer if it shows the logo) | Header lockup on light backgrounds. |
| `rws-lockup-horizontal-reversed-transparent.svg` | inline where the header or footer is ink | Reversed lockup on ink backgrounds. |
| `rws-mark.svg` | inline | Mark alone: the static mark in the app zone, and small spaces. |
| `anim/snippets/RwsLogoAnimDrop.astro` | `src/components/marketing/RwsLogoAnimDrop.astro` | Animation A, the dot drop. **Recommended.** |
| `anim/snippets/RwsLogoAnimDraw.astro`, `anim/snippets/RwsLogoAnimNod.astro` | reference only | Alternatives B (draw on) and C (nod). Do not ship them unless Manzar picks one. |
| `anim/snippets/RwsLogoLoader.astro` | optional, app loading states | Looping loader. Use it only while something is loading. |
| `anim/*.svg`, `anim/snippets/*.tsx`, `anim/previews/*.gif` | reference only | Standalone animated SVGs, React versions of the snippets, and GIF previews. |

Rules:
1. **Favicons and og-image**: replace the existing files in `public/` and update the manifest and meta tags as in the table. Check the browser tab and a social preview.
2. **Header lockup**: use `rws-lockup-horizontal.svg` in the site header, inline, with `aria-label="Remote Work Syndicate"` on the link. Height about 32-36 px on desktop and 28 px at 390 px. Keep the clear space in LOGO-USAGE.md.
3. **Animation, landing hero header only**: on the landing page `/` only, the header logo mark may play animation A once on load. Keep the static lockup and swap only the mark for the animated mark, or put `RwsLogoAnimDrop.astro` next to `rws-wordmark.svg`. Play once, no loop. Under `prefers-reduced-motion: reduce` the snippet already shows the static mark; add a test for it. On every other marketing page the header logo is static.
4. **App zone stays static**: search, job lists, job pages and admin use the static `rws-mark.svg` or the static lockup. No logo animation there, except the optional loader while content is loading.
5. Do not add animation libraries. The snippets are CSS/SVG only.
6. If DESIGN-v2.md mentions an older logo or the terracotta `#C45C26` as the logo colour, the files in `docs/phase2/logo/` win for the logo itself.

## 7. Finish line
When all steps are done, CI is green on the final commit and the Preview workflow has posted a URL on PR #1: **report back the final commit SHA, the preview URL, Lighthouse mobile scores (performance, accessibility, LCP) for the three marketing pages, and any spec deviations. Then stop.** Do not start further work.
