# RWS v2 · DESIGN.md (direction C, "Meridian")

Phase 2 (Origami Play) is the source of truth for tokens, motion, marketing copy and page structure. See [DESIGN-v2.md](./DESIGN-v2.md). This file remains the Meridian contract for rules that DESIGN-v2 does not replace.

Source: `/workspace/rws-design-directions/C/` (landing.html, search.html, styles.css), picked by Manzar in Dec 2026.
This file is the contract. Components read **tokens only**; a raw hex, px font size or ad-hoc shadow in a component is a review failure.

Character: bold, global, calm. Big confident display type, a cool mineral canvas, ink-black structure, one cobalt accent used sparingly. The signature visual is the **"roles that fit your hours" ruler** (a 24-hour track showing when a role needs you).

---

## 1. Typography

| Token | Value | Use |
|---|---|---|
| `--font-display` | `'Bricolage Grotesque', system-ui, sans-serif` (variable 200–800) | h1–h3, big numbers, state titles |
| `--font-body` | `'Figtree', system-ui, sans-serif` (variable 300–900) | everything else |

Self-host both as `woff2` latin subsets with `font-display: swap`; preload only the display file used above the fold. No Google Fonts request at runtime.

**Type scale** (rem, 16px root):

| Token | rem | px | Line height | Weight | Use |
|---|---|---|---|---|---|
| `--fs-xs` | 0.8125 | 13 | 1.45 | 600–700 | labels, meta, legends, tags |
| `--fs-sm` | 0.9375 | 15 | 1.5 | 400–700 | buttons, inputs, list meta, nav |
| `--fs-md` | 1.0625 | 17 | 1.6 | 400 | body text (default) |
| `--fs-lg` | 1.375 | 22 | 1.25 | 700 | card titles, state titles |
| `--fs-xl` | 2 | 32 | 1.1 | 700–800 | section heads (app), detail pay |
| `--fs-2xl` | 3.5 | 56 | 1.0 | 800 | marketing section heads |
| `--fs-hero` | 5.5 | 88 | 0.94 | 800 | landing h1 only (4.25rem ≤1200px, 3.25rem ≤640px) |

Rules: display headings `letter-spacing: -0.03em` (hero `-0.05em`), `text-wrap: balance`; body `text-wrap: pretty`, max 68ch. Pay, counts and dates use `font-variant-numeric: tabular-nums`. Never set text below 13px. App zone never uses `--fs-2xl` or `--fs-hero`.

## 2. Spacing grid (4/8px)

| Token | px | Typical use |
|---|---|---|
| `--s1` | 4 | icon gaps, hairline offsets |
| `--s2` | 8 | chip gaps, label→input |
| `--s3` | 12 | inside compact rows |
| `--s4` | 16 | card padding (mobile), list gaps |
| `--s5` | 24 | card padding (desktop), form gaps |
| `--s6` | 32 | panel padding, header gap |
| `--s7` | 48 | section inner gap |
| `--s8` | 72 | section padding (app/mobile marketing) |
| `--s9` | 104 | marketing section padding (desktop) |

Layout: `.wrap` = `min(1280px, 100% - 64px)`; app shell `min(1360px, 100% - 48px)`; ≤640px both `100% - 32px`. Breakpoints: 1200 (single-column hero, filters 2-up), 900 (stacked grids, filters behind a `<details>` toggle), 640 (mobile). Header height 76px; `scroll-padding-top: 88px`.

## 3. Radii, borders, shadows

| Token | Value | Use |
|---|---|---|
| `--r` | 10px | buttons, inputs, selects, small cards |
| `--r-lg` | 20px | panels, search bar, job cards, detail panel |
| `--r-pill` | 999px | nav items, filter pills, tags |
| `--bw` | 1.5px | standard border (structure is drawn with borders, not shadows) |
| `--shadow-pop` | `0 8px 24px rgb(15 27 45 / .12), 0 1px 2px rgb(15 27 45 / .08)` | popovers, menus, toasts **only** |
| `--shadow-none` | `none` | everything else |

Meridian is a **flat, bordered** system. Cards and panels get a border, never a drop shadow. No glassmorphism, no blur backgrounds.

## 4. Colour tokens (semantic CSS variables)

```css
:root {
  /* surfaces */
  --bg-canvas:        #F3F5F4;  /* page background */
  --bg-surface:       #FBFCFB;  /* cards, panels, inputs on tint */
  --bg-sunken:        #E7EBE9;  /* skeletons, selected nav, wells */
  --bg-tint:          #E1E7FA;  /* accent-tinted highlight (free-hours band, selected row) */
  --bg-inverse:       #0F1B2D;  /* footer, inverse hover on quiet buttons */

  /* borders */
  --border-subtle:    #D5DAD8;  /* dividers, card outlines (decorative only, 1.29:1) */
  --border-control:   #7A8582;  /* NEW: input/select/checkbox outlines, 3.48:1 on canvas (WCAG 1.4.11) */
  --border-strong:    #9AA4A1;  /* pill outlines (paired with text label) */
  --border-ink:       #0F1B2D;  /* hero search, hours panel, primary structure */

  /* text */
  --text-primary:     #0F1B2D;
  --text-secondary:   #434E5F;
  --text-muted:       #5A6576;  /* min 13px; 4.78:1 worst case on tint */
  --text-on-accent:   #FFFFFF;
  --text-on-inverse:  #F3F5F4;

  /* action + status */
  --accent-action:        #2444CC;  /* primary buttons, links, focus of attention */
  --accent-action-hover:  #1A34A6;
  --positive:             #1F6B4A;  /* "Checked" stamp, pay stated */
  --positive-tint:        #E3F1EA;
  --warning:              #8A5300;  /* "pay not stated", needs-recheck */
  --warning-tint:         #FBF1DE;
  --negative:             #B42318;  /* errors, rejected, scam flags (admin) */
  --negative-tint:        #FBEAE8;
  --focus:                #0F1B2D;  /* 3px outline, 2px offset */
}
```

Status colours (`--positive`, `--warning`, `--negative` and tints) are additions to direction C so the error/vetting states have tokens; they were contrast-checked below.

**Accent budget:** cobalt (`--accent-action` + `--bg-tint`) covers **≤ 10% of any viewport**. One primary button per view region. Links in body copy use the accent; nav, tags and filters stay ink/neutral. Never fill a section background with cobalt.

**Dark mode:** not in the MVP. Tokens are named so a `[data-theme=dark]` block can be added later without touching components.

## 5. AA contrast notes (computed 12 Dec 2026)

| Pair | Ratio | Verdict |
|---|---|---|
| `--text-primary` on canvas / surface / sunken / tint | 15.8 / 16.8 / 14.4 / 14.0 | AAA |
| `--text-secondary` on canvas / surface / tint | 7.7 / 8.2 / 6.8 | AAA body |
| `--text-muted` on canvas / surface / sunken / tint | 5.4 / 5.7 / 4.9 / 4.8 | AA (keep ≥13px) |
| `--accent-action` text on canvas / surface / tint | 6.9 / 7.4 / 6.1 | AA |
| white on `--accent-action` / hover | 7.6 / 10.1 | AAA |
| `--positive` on canvas / its tint | 5.9 / 5.5 | AA |
| `--warning` on canvas / its tint | 5.8 / 5.7 | AA |
| `--negative` on canvas / its tint | 6.0 / 5.7 | AA |
| `--border-control` vs canvas / surface | 3.5 / 3.7 | passes 3:1 non-text |
| `--border-strong` vs canvas | 2.3 | **decorative only**: a pill must also carry a text label or fill change |
| `--border-subtle` vs canvas | 1.3 | **decorative only**: never the sole boundary of an input |

Fix vs the sample: the C sample drew input borders with `--border-subtle` (1.29:1). The build uses `--border-control`. Focus ring is always 3px `--focus` with 2px offset, never removed. Colour is never the only signal: "pay not stated" has text, "Checked" has a tick + word.

## 6. Components (one structural base, tokens only)

Base: hand-built Astro components + React islands styled with these tokens (CSS modules or a Tailwind theme that maps 1:1 to the variables). Radix primitives (headless) allowed for popover, dialog, tabs, toast; no styled UI kit mixed in.

| Component | Zone | Notes from direction C |
|---|---|---|
| `SiteHeader` / `Nav` | both | sticky, 76px, canvas bg, bottom `--border-subtle`; `aria-current` item gets `--bg-sunken` pill; mobile nav scrolls horizontally |
| `Button` (`primary`, `quiet`, `ghost`) | both | min-height 48px (44px in dense app rows), `--r`, 1.5px border, `:active scale(.97)` |
| `TextLink` | both | accent, 2px underline, offset 5px |
| `SearchBar` | both | surface, 1.5px ink border, `--r-lg`, keyword + work-type + country; stacks on mobile |
| `FilterPanel` (`FilterPill`, `Select`, `Toggle`, `CountryPicker`) | app | URL-synced state; collapses into `<details>` ≤900px |
| `JobCard` (`mark`, `title`, `meta`, `pay`, `tags`, `posted`) | app | grid 44px mark / main / pay; pay right-aligned tabular; title clamps to 2 lines |
| `PayFigure` | app | `amount unit` or "Pay not stated" in `--warning` (full-time only) |
| `CheckedPanel` | app | list of vetting checks with tick icons, verdict date, "How we vet" link |
| `HoursRuler` | marketing + role page | 24h track, free-hours band in `--bg-tint` with accent edges; role bars ink; "any time" dashed |
| `JobDetail` | app | sticky side panel ≥1200px, own page on mobile; big pay (`--fs-xl`); Apply-on-source primary button + source attribution |
| `CompanyMark` | app | monogram tile from company initials (no scraped logos) |
| `ReferralProgramCard` | app | kind tag, payout text verbatim, "checked on <date>", disclosure label, terms link |
| `DisclosureLabel` | app | fixed text: "RWS may earn a fee if you join through this link, at no cost to you" |
| `AlertForm` | both | email + interests + Turnstile; inline success state |
| `ChannelButtons` | both | Telegram, WhatsApp (outline buttons, icon + label) |
| `MatchWizard` (`CvDrop`, `QuestionStep`, `ProfileEditor`, `MatchList`) | app | all client-side; "Your CV never leaves this device" note always visible |
| `StateBlock` (`loading`, `empty`, `error`, `success`) | both | icon 28px accent, title `--fs-lg`, text, actions |
| `Skeleton` (`row`, `card`, `detail`) | app | `--bg-sunken`, sized to the real component |
| `Toast` | app | bottom-centre, `--shadow-pop`, auto-dismiss 4s, `role=status` |
| `AdminTable`, `ReviewCard`, `KeyHint` | admin | dense rows, keyboard-first (A approve, E edit, R reject, J/K move) |
| `SiteFooter` | both | inverse block, big display line, link columns |
| `Breadcrumbs` | app | for role, company, category pages (feeds BreadcrumbList) |

Icons: one outline set (Lucide), 1.75px stroke, 20px default, `currentColor`. No emoji as UI.

## 7. Motion: two zones

Global: honour `prefers-reduced-motion: reduce` by removing all animation and transition (the C stylesheet's global rule stays). Easing token `--ease: cubic-bezier(.2,.8,.2,1)` (ease-out). **Never** `ease` or `ease-in`. Durations: `--dur-1: 120ms` (state change), `--dur-2: 180ms` (popover), `--dur-3: 600–900ms` (marketing only).

**App zone** (`/jobs`, role/company/referral pages, `/match`, `/alerts`, `/admin`):
- Anything clicked often (filters, pills, tabs, rows, nav, pagination, keyboard shortcuts): **no animation**, or colour/border transitions ≤ 120ms. No layout or transform animation on list updates.
- Buttons: `:active { transform: scale(.97) }`, no transition on transform.
- Popovers/menus: scale from `.93` (never 0), `transform-origin` at the trigger corner, opacity + scale, 140ms in / 100ms out.
- Toasts: 140ms fade + 8px rise. Skeleton: static (no shimmer).
- No scroll-linked effects, no parallax, no WebGL.

**Marketing zone** (`/`, `/how-we-vet`, `/how-we-make-money`):
- One light motion moment in the MVP: the HoursRuler bars grow from the left (`scaleX` 0→1, 900ms `--ease`, staggered 80ms, starts after first paint), as in direction C.
- Optional later: at most 2–3 WebGL contexts per page, lazy-mounted when in view, paused off-screen, with a static image fallback. Not in the MVP.
- Reduced motion: bars render at full width immediately; no reveal, no stagger.
- Motion must never delay LCP text or the search bar becoming usable.

## 8. The five UI states (every view)

| State | Rule | Meridian pattern |
|---|---|---|
| Loading | skeleton matches final layout exactly (CLS < 0.05); appears only after 150ms | `Skeleton` rows: 44px mark, two lines, pay block |
| Empty | explains why + one actionable next step | "No roles match these filters" + "Clear filters" + "Get alerts for this search" |
| Error | human message, retry, no raw DB/stack text; keeps entered input | `StateBlock` error with "Try again" and a report link |
| Long text | tested with 120-char titles, 60-char company names, 12 tags, 5-figure pay ranges | titles clamp 2 lines, company 1 line with ellipsis + `title` attr, tags wrap, pay never wraps |
| Success | instant, optimistic where safe; confirms what happened next | "Check your inbox to confirm", "Copied", "Approved · next role" |

Plus: offline/slow (static pages still render from edge cache), expired role (410 page with similar live roles), "pay not stated" (full-time only).

## 9. Banned patterns

- Purple, violet or blue-to-purple gradients; any gradient used as a section background; gradient text.
- Fake countdowns, "only 3 spots left", fake live counters, invented stats or testimonials.
- Pulsing/blinking dots or "live" badges (the vetting queue is not live data).
- Stock photos of people, stock avatars, AI-generated faces, scraped company logos.
- Glassmorphism, backdrop blur, neon glows, drop shadows on cards.
- Emoji as icons; more than one icon set.
- Centered-everything layouts with three identical feature cards; bento grids in the app zone.
- Carousels for job lists; infinite scroll without a URL (use paginated, linkable pages).
- Dark patterns: pre-ticked consent, hidden unsubscribe, gating listings behind signup (also a Remotive terms breach).
- Accent outside its 10% budget; raw hex/px in components; text under 13px; removing focus outlines.
- Animation in the app zone beyond §7.

## 10. Accessibility and quality bars

WCAG 2.2 AA. Touch targets ≥ 44×44px on mobile. Skip link. Every form field has a visible label. Live regions for result counts (`aria-live=polite`) and toasts. Keyboard: full admin flow without a mouse. No horizontal overflow at 390px. Lighthouse mobile: Performance ≥ 90, Accessibility 100, SEO 100 on `/` and `/jobs`. LCP < 2.5s, CLS < 0.05, INP < 200ms on a mid-range phone profile.
