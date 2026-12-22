# RWS v2 — DESIGN-v2.md (Phase 2 final: "Origami Play")

Status: **final for build** · 15 Dec 2026 · Manzar picked prototype **C, Origami Play**. Builds on build/v2 `docs/DESIGN.md` (Meridian): token names, spacing grid, type roles and the banned list carry over; values change to C.
Picks: **H3 character guide**, **S3 one remote worker's day**, **E2 scroll-drawn line**, **E11 AI conversational search (scripted concept)**.
Reference prototype: https://rws-proto-c.manzar298.workers.dev (source: /workspace/rws-phase2/handoff/prototype-c). A and B are kept in Appendix A for the record.
Public routes in scope on build/v2: home `/` and `/how-we-vet`. **Referral programmes are internal only** (Manzar, 15 Dec 2026: "it's for us"): no public referral page, teaser, nav, footer link, CTA or sitemap entry. The referral data, tables and migrations stay; admin keeps managing them.

## 1. Two zones

| | Marketing zone | App zone |
|---|---|---|
| Pages | / (home), /how-we-vet, /about | /jobs, /match, filters, job list and detail, saved, admin |
| Motion | Character, scroll-scrubbed story, drawn line, scripted chat, section reveals | None, or ≤150 ms opacity/transform on things clicked often. No springs, no scroll-linking. |
| JS | Motion islands load with client:visible / client:idle and are never in the LCP path | Only what the feature needs |
| WebGL | Budget of 2 (cap 3) contexts per page; **the prototypes use 0** | 0 |
| Colour | Full C palette: tinted sections, supporting colours, coloured illustrations | Neutral canvas and surface, accent only for interactive UI, semantic colours for status. Supporting colours only as small tags. |

Rule of thumb: if a user will click it more than twice per session, it does not animate beyond 150 ms.

## 2. Tokens (CSS variables, build/v2 names)

`src/styles/tokens.css` on build/v2 is replaced by the file below (also at handoff/tokens.css). Every existing name keeps its meaning; new names are additions. Components should keep using the semantic names (`--bg-*`, `--text-*`, `--accent-action`), never raw hex.

| build/v2 token | Meridian (old) | Origami Play (new) |
|---|---|---|
| --font-display | Bricolage Grotesque | Sora |
| --font-body | Figtree | Figtree (unchanged) |
| --bg-canvas / --bg-surface / --bg-sunken | #f3f5f4 / #fbfcfb / #e7ebe9 | #f7f3ea / #fffdf8 / #ece5d6 |
| --bg-tint / --bg-inverse | #e1e7fa / #0f1b2d | #ddf1eb / #1e2340 |
| --border-subtle / -control / -strong / -ink | #d5dad8 / #7a8582 / #9aa4a1 / #0f1b2d | #ddd4c2 / #7d7768 / #a79f8e / #1e2340 |
| --text-primary / -secondary / -muted | #0f1b2d / #434e5f / #5a6576 | #1e2340 / #3d4263 / #585d7a |
| --text-on-accent / --text-on-inverse | #ffffff / #f3f5f4 | #ffffff / #f7f3ea |
| --accent-action / -hover | #2444cc / #1a34a6 | #0e7a66 / #0a5e4e |
| --positive / -tint | #1f6b4a / #e3f1ea | #1f6b4a / #e1f2ea |
| --warning / -tint | #8a5300 / #fbf1de | #8a5300 / #fbefd6 |
| --negative / -tint | #b42318 / #fbeae8 | #b42318 / #fbe7e4 |
| --focus | #0f1b2d | #1e2340 |
| --r / --r-lg | 10px / 20px | 4px / 6px |
| --fs-2xl / --fs-hero | 56 / 88px | 48 / 76px |
| NEW | – | --accent-text, --tint-jade/-vermillion/-mustard/-sakura/-sakura-deep, --brand-vermillion/-mustard/-mustard-shadow/-sakura/-indigo, --r-card, --bw-strong, --fold, --shadow-press, --fs-clock, --display-weight, --display-tracking, --char-*, --ease-in-out, --ease-press, --dur-reveal |

Fonts: self-host `public/fonts/sora-latin.woff2` (from @fontsource-variable/sora, wght 100–800, OFL) next to the existing Figtree file; preload Sora only; `font-display: swap`. Bricolage can be removed once nothing references it.

```css
/* RWS v2 tokens: Phase 2 "Origami Play" (prototype C), final 15 Dec 2026.
   Drop-in replacement for src/styles/tokens.css on build/v2. Existing token names are kept
   with the same meaning; new tokens are additions (marked NEW). AA contrast checked: see docs/DESIGN.md. */
:root {
  /* Typography */
  --font-display: 'Sora', system-ui, sans-serif; /* was Bricolage Grotesque */
  --font-body: 'Figtree', system-ui, sans-serif;
  --display-weight: 700; /* NEW */
  --display-tracking: -0.035em; /* NEW */

  /* Type scale (16px root), unchanged steps */
  --fs-xs: 0.8125rem; /* 13px */
  --fs-sm: 0.9375rem; /* 15px */
  --fs-md: 1.0625rem; /* 17px */
  --fs-lg: 1.375rem; /* 22px */
  --fs-xl: 2rem; /* 32px */
  --fs-2xl: 3rem; /* 48px (was 56) */
  --fs-hero: 4.75rem; /* 76px (was 88) */
  --fs-clock: 5.25rem; /* NEW 84px story clock, tabular-nums */

  /* Spacing grid (4/8px), unchanged */
  --s1: 4px;
  --s2: 8px;
  --s3: 12px;
  --s4: 16px;
  --s5: 24px;
  --s6: 32px;
  --s7: 48px;
  --s8: 72px;
  --s9: 104px;

  /* Layout, unchanged */
  --wrap-max: 1280px;
  --shell-max: 1360px;
  --header-h: 76px;

  /* Radii, borders, shadows: paper is crisp */
  --r: 4px; /* was 10px */
  --r-lg: 6px; /* was 20px */
  --r-card: 2px; /* NEW, used with the dog-ear fold */
  --r-pill: 999px;
  --bw: 1.5px;
  --bw-strong: 2px; /* NEW */
  --fold: 22px; /* NEW dog-ear size on marketing cards */
  --shadow-pop: 0 1px 0 rgb(30 35 64 / 0.06), 0 14px 28px -16px rgb(30 35 64 / 0.35);
  --shadow-press: 0 3px 0 var(--accent-action-hover); /* NEW 3D-press primary button */
  --shadow-none: none;

  /* Surfaces */
  --bg-canvas: #f7f3ea;
  --bg-surface: #fffdf8;
  --bg-sunken: #ece5d6;
  --bg-tint: #ddf1eb; /* jade tint */
  --bg-inverse: #1e2340;

  /* NEW section tints (marketing zone; app zone may use them only for small tags) */
  --tint-jade: #ddf1eb;
  --tint-vermillion: #fce4dc;
  --tint-mustard: #fdf0d2;
  --tint-sakura: #fce9ed;
  --tint-sakura-deep: #f8dde3; /* hero crease */

  /* NEW supporting colours: illustration and decoration only, never body text
     (except indigo, which carries white text at 9.66:1) */
  --brand-vermillion: #e4572e;
  --brand-mustard: #f5c04a;
  --brand-mustard-shadow: #c99522;
  --brand-sakura: #f4b6c2;
  --brand-indigo: #2c3e8c;

  /* Borders */
  --border-subtle: #ddd4c2;
  --border-control: #7d7768; /* 3:1+ on canvas */
  --border-strong: #a79f8e;
  --border-ink: #1e2340;

  /* Text */
  --text-primary: #1e2340;
  --text-secondary: #3d4263;
  --text-muted: #585d7a;
  --text-on-accent: #ffffff;
  --text-on-inverse: #f7f3ea;
  --accent-text: #0a6655; /* NEW: accent-coloured text/links on tints (AA on all tints) */

  /* Action + status */
  --accent-action: #0e7a66; /* jade, ~10% of the screen, interactive UI + the E2 line */
  --accent-action-hover: #0a5e4e;
  --positive: #1f6b4a;
  --positive-tint: #e1f2ea;
  --warning: #8a5300;
  --warning-tint: #fbefd6;
  --negative: #b42318;
  --negative-tint: #fbe7e4;
  --focus: #1e2340;

  /* NEW character palette (CharacterGuide SVG and Rive fallback) */
  --char-body: #e4572e;
  --char-facet-1: #e4572e;
  --char-facet-2: #f07a55;
  --char-facet-3: #c8441f;
  --char-facet-4: #ee6a42;
  --char-facet-5: #b83b1a;
  --char-line: #1e2340;
  --char-limb: #2c3e8c;
  --char-hand: #f5c04a;
  --char-cheek: #f4b6c2;
  --char-badge: #0e7a66;
  --char-mouth: #9c2f14;

  /* Motion. --dur-1/2 are the app-zone ceiling (<=150ms for things clicked often). */
  --ease: cubic-bezier(0.2, 0.8, 0.2, 1);
  --ease-in-out: cubic-bezier(0.65, 0, 0.35, 1); /* NEW */
  --ease-press: cubic-bezier(0.3, 0, 0.5, 1); /* NEW */
  --dur-1: 120ms;
  --dur-2: 180ms; /* marketing only above 150ms */
  --dur-3: 900ms; /* kept for existing uses */
  --dur-reveal: 320ms; /* NEW marketing section reveal, once */
}

@media (max-width: 1200px) {
  :root {
    --fs-hero: 4rem;
  }
}

@media (max-width: 640px) {
  :root {
    --fs-hero: 2.75rem;
    --fs-2xl: 2.125rem;
    --fs-clock: 3.25rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  :root {
    --dur-1: 0ms;
    --dur-2: 0ms;
    --dur-3: 0ms;
    --dur-reveal: 0ms;
  }
}
```

## 3. Motion tokens

### Durations
| Token | ms | Use |
|---|---|---|
| --dur-instant | 0 | reduced motion, app state swaps |
| --dur-1 (was --dur-fast) | 120 | hover, press, focus ring (app zone max is 150) |
| --dur-2 (was --dur-base) | 180 | bubble text swap, chips, menu |
| --dur-reveal (was --dur-slow) | 320 | section reveal (once per element) |
| --dur-story | scroll-linked | story and line, no time duration |

### Easings
| Token | Value | Use |
|---|---|---|
| --ease (was --ease-out) | cubic-bezier(.2,.8,.2,1) | entrances, reveals |
| --ease-in-out | cubic-bezier(.65,0,.35,1) | position moves |
| --ease-press | cubic-bezier(.3,0,.5,1) | button press |
| linear | – | scroll-scrubbed values only (scroll is the easing) |

### Spring presets (semi-implicit Euler; v += (−k(x−t) − c·v)/m · dt, dt capped at 1/30 s)
| Preset | stiffness k | damping c | mass m | Feel | Use |
|---|---|---|---|---|---|
| spring-look | 420 | 38 | 1 | quick, nearly critical | pupils following the cursor |
| spring-limb | 170 | 20 | 1 | soft with a small overshoot | arms: wave, point, rest |
| spring-hop | 260 | 13 | 1 | bouncy | celebrate hop (impulse v = −520) |
| spring-lean | 140 | 18 | 1 | slow, settled | body lean toward the search bar |

One shared requestAnimationFrame ticker drives every spring and sleeps when all of them settle (|x−t| < 0.05 and |v| < 0.05). Under reduced motion springs are bypassed: x = t, instantly.

## 4. Type

Sora (display, variable wght 100–800, OFL) + Figtree (body, variable wght 300–900, OFL), both self-hosted.
- h1: Sora 700, tracking −0.035em, line-height 1.0. h2: Sora 700, −0.03em, 1.08. h3/card titles: Sora 700, 1.15. Story clock: Sora 700 with `font-variant-numeric: tabular-nums`.
- Body Figtree 400, strong 600, buttons 700. Kicker: Figtree 700, caps, +0.08em, 12–13 px, in --accent-text.
- Sora has only the wght axis: 700 for display, 600 for small display (≤22 px), never below 500. Figtree wght 400/600/700.

| Step | Token | Size (390 → 1440) | Line height | Use |
|---|---|---|---|---|
| hero | --fs-hero | 44 → 76 px | 1.0 | hero h1 |
| 2xl | --fs-2xl | 34 → 48 px | 1.08 | section headings |
| clock | --fs-clock | 52 → 84 px | 1 | story clock |
| xl | --fs-xl | 32 px | 1.1 | page titles in the app zone |
| lg | --fs-lg | 22 px | 1.15 | chapter and card titles |
| md | --fs-md | 17 px | 1.6 | body, max 64–68ch |
| sm | --fs-sm | 15 px | 1.5 | card text, buttons |
| xs | --fs-xs | 13 px | 1.45 | metadata, kickers, notes |

Spacing --s1…--s9 (4–104 px) unchanged; section padding --s9 desktop, --s8 mobile. Container --wrap-max 1280 px.
Shape language: crisp paper. Cards --r-card 2 px with a --fold (22 px) dog-ear corner (clip-path + a folded triangle in --bg-sunken), diamond check icons, primary buttons with a 3 px --shadow-press that collapses on press (120 ms). The dog-ear is marketing-zone only; app cards stay plain rectangles with --r.

## 5. Colour system — Origami Play

Rules:
- **Accent ≈10%** of the viewport, used only for interactive UI (primary buttons, links, focus, the active rail) and for the E2 line.
- **2–3 supporting colours** for illustrations, section tints and small tags. They never carry body text unless they pass AA.
- **Tinted sections**: hero, story scenes, AI and how-we-vet each get a tint, so no screen reads black-and-white.
- **Semantic colours** (success, warning, error) each have a text colour and a tint, AA on both.
- No purple or blue gradients, no rainbow, no glass. Flat fills, with gradients only as hard-edged shapes (sun, hills, a crease).
- Every text-on-colour pair was checked programmatically (prototypes/_src/palettes.py → contrast.json): body ≥4.5:1, UI lines and controls ≥3:1. **All pass.**

### Palette (folded paper; jade with vermillion, mustard and sakura; playful, crafted)
| Role | Hex |
|---|---|
| canvas / surface / sunken | #F7F3EA / #FFFDF8 / #ECE5D6 |
| ink / ink-2 / muted | #1E2340 / #3D4263 / #585D7A |
| accent (fill, line) / hover / accent text | #0E7A66 / #0A5E4E / #0A6655 |
| support: Vermillion (illustration only) / Mustard / Sakura / Indigo | #E4572E / #F5C04A / #F4B6C2 / #2C3E8C |
| tints t0 jade / t1 vermillion / t2 mustard / t3 sakura | #DDF1EB / #FCE4DC / #FDF0D2 / #FCE9ED |
| border / control | #DDD4C2 / #7D7768 |
| success / tint | #1F6B4A / #E1F2EA |
| warning / tint | #8A5300 / #FBEFD6 |
| error / tint | #B42318 / #FBE7E4 |
| inverse (close band uses Indigo, white text 9.66:1) | #1E2340 |
Character: faceted vermillion paper body, indigo limbs, mustard hands and antenna, jade badge.

The full contrast table is in Appendix A.


### Where each colour goes
| Surface | Token |
|---|---|
| Page canvas | --bg-canvas |
| Hero | --tint-sakura with a 135° hard crease to --tint-sakura-deep; a --tint-mustard diamond behind the character |
| Day story scenes | morning --tint-vermillion · shortlist --tint-jade · apply --tint-mustard · work --tint-sakura; hills --accent-action and #9ED3C4 |
| AI section | --tint-mustard |
| How we vet | --tint-jade, diamond icons cycling vermillion / mustard / sakura / jade / positive |
| Close band | --brand-indigo, white text, mustard button (ink text 9.14:1) with --brand-mustard-shadow press |
| Footer | --bg-inverse |
| App zone (/jobs, /match, admin) | --bg-canvas/--bg-surface, --accent-action for actions only, semantic colours for status, supporting colours only as small category tags |

## 6. Effects

### H3 — Character guide (hero)
| | |
|---|---|
| Where | Home hero, beside the search form (desktop right column; mobile 150 px beside a speech bubble, above the h1) |
| Tech | Inline SVG (~6 KB) with a JS state machine and springs. No library. Rive later (see open decision). |
| States | idle (blink every 2.8–6 s, pupils follow the pointer) → wave (on load after 600 ms, and on hover of the character) → point (left arm aims at the centre of the search input via atan2; on search hover or focus, and automatically after 6 s idle, returning after 4 s) → typing (bubble: "Looks good. Press Search when you are ready.") → celebrate (submit: hop impulse, sparks, happy eyes) |
| Bubble copy | idle "Hi! Tell me what kind of work you want." · wave "I point you to vetted roles. You apply on the original site." · point "Start here: type a role or skill." · celebrate "Nice! On the real site this opens your results." Bubble is aria-live="polite"; the character is aria-hidden. |
| Trigger | load, pointer move (fine pointers only), focus or hover on the search, input, submit |
| Reduced motion | Poses snap instantly, no blink, no hop, no auto-point loop; the bubble still updates text. Still a complete, friendly illustration. |
| Mobile | No cursor tracking (coarse pointer). Wave on load, point when the search is focused. 150 px size. |
| Never | Blocks input, moves layout (fixed box size, CLS 0), or loops forever (ticker sleeps when settled). |

### S3 — One remote worker's day (scroll-scrubbed story)
| | |
|---|---|
| Where | Home, directly after the hero. h2 "How RWS fits into a working day". |
| Tech | Sticky stage inside a 420 vh track (380 vh mobile). Scroll progress p ∈ [0,1] → clock via keyframes (0→07:00, .12→07:30, .37→08:00, .62→12:30, .87→15:00, 1→19:00) and chapter = floor(p×4). Only transform/opacity and one CSS variable per frame. |
| Chapters | 07:30 Search (sun-tinted scene, hills, search pill) · 08:00 Shortlist (3 sample cards, "✓ Checked by a person") · 12:30 Apply (sample listing, "Apply on example-board.com ↗") · 15:00 Work (moon, hills, 15–19 ruler) |
| Colour | Each scene uses a section tint (t1, t0, t2, t3) and supporting colours; the active rail and the E2 line use the accent. |
| Trigger | scroll (passive listener, rAF-coalesced) |
| Reduced motion | Not sticky: the four chapters render as stacked static cards with their scenes, all fully readable. JS adds the .scrub class only when motion is allowed and JS runs, so no-JS also gets the static version. |
| Mobile | Horizontal rail on top, scene below the copy, shorter track, smaller scenes. |
| Honesty | Every job card says "Sample". The work chapter ends "This day is a sample, not a promise." No stats. |

### E2 — Scroll-drawn line (the thread)
| | |
|---|---|
| Where | (1) The story rail: a hand-drawn path through the four hour nodes, drawn by story progress. (2) The page thread: one path in the left gutter linking the section headings, drawn by page scroll (≥1400 px wide only). |
| Tech | SVG path with pathLength="1"; stroke-dashoffset = 1 − --draw; vector-effect: non-scaling-stroke. Colour = accent line token. 2 px. |
| Reduced motion | Line shown fully drawn and static. |
| Mobile | Story rail becomes horizontal; the page thread is hidden below 1400 px. |

### E11 — AI conversational search (scripted concept)
| | |
|---|---|
| Where | Home section #ai "Describe what you want. Get a short list." (and later the /search empty state) |
| Prototype | Scripted: two suggestion chips and a free-text box. The reply shows parsed filter chips ("Type: part-time", "Hours: evenings"...) and 2 sample role cards from a fixed pool. |
| Honesty note (always visible) | "This is a scripted concept, no AI runs on this page. In the real version, AI only suggests; a person approves every listing before it goes public." Reply footer: "Scripted demo with sample roles. On the real site a person approves every listing first." |
| Production | The text is turned into structured filters (LLM, server-side, rate-limited, input-validated), then queries only approved listings. AI never publishes anything. |
| Motion | Message appears with a 200 ms fade and rise; typing indicator ≤600 ms. Chat log aria-live="polite". |
| Reduced motion | Reply appears instantly. |
| Mobile | Full-width panel, chips wrap, cards stack. |

### Subtle extras (allowed, restrained)
- **Section reveal:** 12 px rise + fade, 320 ms ease-out, once, via IntersectionObserver. RM: none.
- **Button press:** translateY(1px) at 120 ms (C: a 3D press that removes a 3 px offset shadow). RM: colour change only.
- **Character springs** as in section 2. Nothing else moves.

## 7. WebGL budget
- Cap: 2 contexts per page (hard maximum 3), marketing zone only, each with a static image/CSS fallback, created only when visible and when motion is allowed, paused off-screen, DPR capped at 1.5 on mobile.
- **Current design uses 0.** The chosen effects are SVG and CSS, which keeps mobile LCP at 1.6–1.8 s (Lighthouse). A WebGL layer (for example a paper-grain shader) is optional and must not regress LCP over 2.5 s.

## 8. Banned
Generic purple or blue gradients; rainbow palettes; glassmorphism and backdrop-blur cards; fake countdowns or "only 3 left"; pulsing "live" dots; stock avatars and stock photos of people at laptops; fake logos, testimonials, user counts or salary stats; auto-playing sound; scroll-jacking (we scrub, we never take over the wheel); parallax on body text; animations over 150 ms in the app zone; infinite decorative loops; emoji as icons; centred long paragraphs; text on supporting colours that fail AA.

## 9. Performance and accessibility budget
LCP < 2.5 s on mid-range mobile (achieved 1.6–1.8 s); CLS < 0.05; TBT < 200 ms; motion JS < 15 KB gzip, deferred, island-hydrated on visible/idle; all interactive targets ≥ 44 px on touch; visible focus ring (2 px accent, 2 px offset); every decorative SVG aria-hidden; contrast per section 4.

## 10. Component inventory and page structure (with final copy)

Astro components (static unless marked island):
SiteHeader, ProtoBar (prototype only), Hero, SearchBar, CharacterGuide (island, client:idle), SpeechBubble, DayStory (island, client:visible), StoryChapter, StoryScene (morning, list, apply, work), DrawnLine/PageThread (island), JobCardSample, CheckedStamp, AiConcept (island, client:visible), ChatMessage, FilterChip, SuggestionChip, HonestNote, VetChecklist, VetItem, CloseBand, SiteFooter.
States: every island renders a complete static version server-side (loading = the static version); empty and error states listed per section below.

### 10.1 Home (/)
1. **Hero** — kicker "Remote · part-time · freelance"; h1 "Remote roles worth your time, checked by a person."; lede "Search a short list of remote, part-time and freelance roles. We weed out duplicates, missing pay and sketchy posts first. When you find one, you apply on the site that posted it."; SearchBar (placeholder "Role or skill, e.g. support", type select Any type / Part-time / Freelance / Full-time remote, button "Search roles"); note "You always apply on the original site, never through us."; CharacterGuide + bubble.
   Error state (search API down): "Search is having a moment. Try again in a minute."
2. **Day story** — h2 "How RWS fits into a working day". Chapters:
   - 07:30 · Morning search — "Ten minutes with coffee" — "Filter by part-time, your time zone and pay stated. The list is short on purpose, so you can read all of it."
   - 08:00 · Vetted shortlist — "The noise is already gone" — "Duplicates, missing pay and vague posts were filtered out before you arrived. A person approved what is left."
   - 12:30 · Apply on the source — "Apply where the job lives" — "The apply button opens the original listing. RWS never collects your application or your CV."
   - 15:00 · Work — "Work that fits the day" — "Part-time and freelance roles you can fit around the rest of your life. This day is a sample, not a promise."
3. **AI concept (#ai)** — h2 "Describe what you want. Get a short list."; body "Type it the way you would say it to a friend: the kind of work, the hours, the pay you need. We turn it into filters and show matching vetted roles."; HonestNote (copy in 5/E11); chat opener "Tell me the work, the hours and the pay you need. I will suggest roles from the vetted list."; input placeholder "Describe the role you want", button "Get my shortlist".
   Empty reply: "Nothing on the vetted list matches that yet. Try fewer conditions."
4. **How we vet (#vet)** — h2 "How we vet every listing"; intro "AI helps us sort the pile. A person makes the call. If a listing fails a check, it does not go up."; checks: The company is real — "We find its website and confirm it is the one hiring." · Pay is stated — "Or the listing says clearly that it is not, so you can decide." · Remote is confirmed — "From the post itself, including any country or time-zone limits." · No duplicates or upfront fees — "Reposts are merged. Anything asking you to pay to start is rejected." · A person approves it — "Nothing goes public on an AI decision alone."; link "Read the full vetting process".
5. **Close band** — "Find remote work without the noise." + "Search roles".
6. **Footer** — columns Product (Search roles, How we vet), Company (About, Contact), Legal (Privacy, Terms, Disclosure); line "Listings link to their original source. RWS does not take applications."

### 10.2 Referral programmes: internal only
Not public. No page, teaser, card, nav or footer link, CTA or sitemap entry. On build/v2 the public `/referral-programs`, `/referral-programs/[slug]` and `/go/ref/[id]` routes return 404 (or move behind `/admin`). The referral_programs data, tables and migrations stay unchanged, and admin keeps its referrals tab. The verified list (/workspace/rws-referral-programs-2026-11-06) is for Manzar's own use.

### 10.3 /how-we-vet (and /about)
1. **Header** — h1 "How we vet every listing"; lede "Every role on RWS is checked before it goes public. AI helps us sort through posts quickly; a person makes the final call."
2. **The pipeline** — drawn line (E2) connecting 4 steps: Collect ("We gather posts from public job boards and company career pages we are allowed to use.") → Check with AI ("AI flags duplicates, missing pay, unclear remote rules and known scam patterns. It only suggests.") → Human review ("A person reads the post and the company's site, then approves or rejects it.") → Publish with source ("Approved roles link straight to the original post. We show a short summary, never the full copied text.")
3. **The five checks** — VetChecklist (as home, expanded with one example of a rejection reason each).
4. **What we do not do** — "We do not take applications, sell your data, or charge job seekers. We do not publish roles that ask you to pay to start."
5. **Report a listing** — "Spotted something wrong? Report it and a person will look within two working days." (form in app zone; success "Thanks, we will check it." error "That did not send. Try again.")
6. **About block** (/about) — "RWS is a small, independent project run by Manzar Imam." (no team photos, no stock avatars).
7. Close band + footer.

## 11. Character: Rive with SVG fallback
The CharacterGuide island loads `/character.riv` with @rive-app/canvas when the file exists, motion is allowed and the island is visible; otherwise it renders the inline SVG state machine (prototype character.svg + controller), which is also the reduced-motion and no-JS version. Both expose the same model:
- State machine name: `Guide`. Inputs: `lookX` (number 0–100), `lookY` (number 0–100), `wave` (trigger), `point` (trigger), `celebrate` (trigger), `isTyping` (boolean). Idle (with blink) is the default state.
- Artboard `Character`, 280 × 320, transparent background; same silhouette, facets and colours as the SVG (--char-* tokens).
- The bubble text and aria-live behaviour live in React, not in the .riv, so copy stays editable.
- **Decision (15 Dec 2026): launch with the SVG character; Rive is "later".** The .riv slot and fallback stay in the code.
- Rive status (15 Dec 2026): the full Rive scene is written in Rive Markup Language and builds cleanly with the official Rive CLI 1.14.1 (handoff/rive-source: artboard Character, state machine Guide, layers Main, LookX and LookY, animations idle with blink, wave, point, pointHold, celebrate, and look poses). Every state was render-checked headless (shots/rive-states-strip.png). The CLI only saves a .riv when signed in to a Rive account. Free-plan files play a Rive splash screen; Cadet ($9 a seat a month) removes it. Until then the SVG ships, and the island picks up public/character.riv automatically once it exists. Build: cd rive-source, then rive login, then rive . --publish (writes build/origami.riv; rename to character.riv).

## 12. QA results (15 Dec 2026)
- Screenshots: /workspace/rws-phase2/shots/proto-{A,B,C}-{1440,390,1440-rm,390-rm}-*.png (hero, hero-point, day-10/40/65/90, ai, vet, refs; RM: hero, day, ai).
- Console errors: 0 on all 12 runs. Horizontal overflow: none (scrollWidth = viewport at 390 and 1440). Touch targets < 44 px at 390: none.
- Lighthouse mobile (deployed): A perf 99 / a11y 100, LCP 1.7 s; B 99 / 100, LCP 1.8 s; C 99 / 100, LCP 1.6 s; CLS ≤ 0.002, TBT 0 ms.

- 15 Dec 2026: the referral teaser and every referral link were removed from C (internal only). Redeployed: 0 console errors, no overflow at 390/1440, no gap between how-we-vet and the close band. Shots: /workspace/rws-phase2/shots/protoC-norefs-{1440,390}.png

## Appendix A — Directions not chosen (for the record)

Prototypes: A https://rws-proto-a.manzar298.workers.dev · B https://rws-proto-b.manzar298.workers.dev (they still show the old sample referral cards; not maintained).

Type: A used Bricolage Grotesque (opsz 96, wght 780, wdth 92) + Figtree; B used Newsreader (opsz 72, wght 560, italic 500) + Public Sans with 4–6 px radii and hairline rules.

### A — Meridian Sunrise (evolved Meridian, cobalt with sun and coral; optimistic, product-like)
| Role | Hex |
|---|---|
| canvas / surface / sunken | #F4F6F5 / #FCFDFC / #E7EBE9 |
| ink / ink-2 / muted | #0F1B2D / #3E4A5C / #56627A |
| accent (fill, text, line) / hover / on-accent | #2444CC / #1A34A6 / #FFFFFF |
| support: Sun / Coral / Lagoon | #F2B53A / #E8735A / #3FA7A0 |
| tints t0 cobalt / t1 sun / t2 coral / t3 lagoon | #E6ECFB / #FDF1D8 / #FCE6DF / #DDF1EF |
| border / control | #D3D9D7 / #7A8582 |
| success / tint | #1F6B4A / #E3F1EA |
| warning / tint | #8A5300 / #FBF1DE |
| error / tint | #B42318 / #FBEAE8 |
| inverse | #0F1B2D |
Character: Sun body, coral cheeks and hands, cobalt badge, ink outline.

### B — Terracotta Editorial (terracotta on parchment, sage and ochre; calm, trustworthy, magazine-like)
| Role | Hex |
|---|---|
| canvas / surface / sunken | #EDE8DF / #F7F3EC / #E2DBCF |
| ink / ink-2 / muted | #1A1E26 / #3F4350 / #585C66 |
| accent (brand: line, illustration, rules) | #C45C26 |
| accent fill (buttons) / hover / accent text | #A4461A / #853814 / #984217 |
| support: Sage / Ochre / Slate (illustration only) | #7D9A7E / #D9A441 / #2F4A5A |
| tints t0 terracotta / t1 sage / t2 ochre / t3 slate | #F3DECF / #DFE7DA / #F4E5C4 / #DCE3E6 |
| border / control | #CFC6B7 / #7C7466 |
| success / tint | #3D6B45 / #E1ECDD |
| warning / tint | #875400 / #F6E8C8 |
| error / tint | #A3261B / #F6DED9 |
| inverse | #1A1E26 |
Note: #C45C26 with white text is 4.0:1, so buttons use the darker #A4461A (5.5:1+) and links use #984217. #C45C26 stays the brand colour for the line, the logo and illustrations.
Character: Ochre body, terracotta hands and antenna, sage badge.

## Appendix B — Contrast (ratio : required)

Extra checks for new tokens: text-on-inverse #f7f3ea on #1e2340 13.85 · white on indigo #2c3e8c 9.66 · ink on mustard #f5c04a 9.14 · white on jade #0e7a66 5.26 · accent-text on tint-vermillion 5.67, on tint-sakura-deep 5.40, on warning-tint 6.05 · text-muted on tint-sakura-deep 5.04 · border-control on canvas 4.03 (needs 3).

### Origami Play (C)

| fg | bg | ratio | needs |
|---|---|---|---|
| ink | canvas | 13.85 | 4.5 |
| ink2 | canvas | 8.79 | 4.5 |
| muted | canvas | 5.81 | 4.5 |
| accentText | canvas | 6.23 | 4.5 |
| ink | surface | 15.08 | 4.5 |
| ink2 | surface | 9.57 | 4.5 |
| muted | surface | 6.33 | 4.5 |
| accentText | surface | 6.78 | 4.5 |
| ink | sunken | 12.23 | 4.5 |
| ink2 | sunken | 7.76 | 4.5 |
| muted | sunken | 5.13 | 4.5 |
| accentText | sunken | 5.50 | 4.5 |
| ink | t0 | 13.04 | 4.5 |
| ink2 | t0 | 8.27 | 4.5 |
| muted | t0 | 5.47 | 4.5 |
| accentText | t0 | 5.86 | 4.5 |
| ink | t1 | 12.61 | 4.5 |
| ink2 | t1 | 8.00 | 4.5 |
| muted | t1 | 5.29 | 4.5 |
| accentText | t1 | 5.67 | 4.5 |
| ink | t2 | 13.56 | 4.5 |
| ink2 | t2 | 8.61 | 4.5 |
| muted | t2 | 5.69 | 4.5 |
| accentText | t2 | 6.10 | 4.5 |
| ink | t3 | 13.15 | 4.5 |
| ink2 | t3 | 8.35 | 4.5 |
| muted | t3 | 5.52 | 4.5 |
| accentText | t3 | 5.92 | 4.5 |
| onAccent | accentFill | 5.26 | 4.5 |
| onAccent | accentHover | 7.71 | 4.5 |
| ink | s1 | 4.16 | 0 |
| ink | s2 | 9.14 | 4.5 |
| onInverse | inverse | 13.85 | 4.5 |
| ok | okT | 5.55 | 4.5 |
| warn | warnT | 5.55 | 4.5 |
| err | errT | 5.53 | 4.5 |
| ok | canvas | 5.82 | 4.5 |
| warn | canvas | 5.72 | 4.5 |
| err | canvas | 5.94 | 4.5 |
| line | canvas | 4.75 | 3.0 |
| control | canvas | 4.03 | 3.0 |

### A (not chosen)

| fg | bg | ratio | needs |
|---|---|---|---|
| ink | canvas | 15.92 | 4.5 |
| ink2 | canvas | 8.27 | 4.5 |
| muted | canvas | 5.65 | 4.5 |
| accentText | canvas | 6.98 | 4.5 |
| ink | surface | 16.95 | 4.5 |
| ink2 | surface | 8.81 | 4.5 |
| muted | surface | 6.02 | 4.5 |
| accentText | surface | 7.42 | 4.5 |
| ink | sunken | 14.37 | 4.5 |
| ink2 | sunken | 7.46 | 4.5 |
| muted | sunken | 5.10 | 4.5 |
| accentText | sunken | 6.29 | 4.5 |
| ink | t0 | 14.61 | 4.5 |
| ink2 | t0 | 7.59 | 4.5 |
| muted | t0 | 5.19 | 4.5 |
| accentText | t0 | 6.40 | 4.5 |
| ink | t1 | 15.43 | 4.5 |
| ink2 | t1 | 8.02 | 4.5 |
| muted | t1 | 5.48 | 4.5 |
| accentText | t1 | 6.76 | 4.5 |
| ink | t2 | 14.42 | 4.5 |
| ink2 | t2 | 7.49 | 4.5 |
| muted | t2 | 5.12 | 4.5 |
| accentText | t2 | 6.32 | 4.5 |
| ink | t3 | 14.74 | 4.5 |
| ink2 | t3 | 7.65 | 4.5 |
| muted | t3 | 5.23 | 4.5 |
| accentText | t3 | 6.45 | 4.5 |
| onAccent | accentFill | 7.57 | 4.5 |
| onAccent | accentHover | 10.07 | 4.5 |
| ink | s1 | 9.42 | 4.5 |
| ink | s2 | 5.79 | 4.5 |
| onInverse | inverse | 15.92 | 4.5 |
| ok | okT | 5.53 | 4.5 |
| warn | warnT | 5.65 | 4.5 |
| err | errT | 5.65 | 4.5 |
| ok | canvas | 5.93 | 4.5 |
| warn | canvas | 5.83 | 4.5 |
| err | canvas | 6.06 | 4.5 |
| line | canvas | 6.98 | 3.0 |
| control | canvas | 3.51 | 3.0 |

### B (not chosen)

| fg | bg | ratio | needs |
|---|---|---|---|
| ink | canvas | 13.68 | 4.5 |
| ink2 | canvas | 8.08 | 4.5 |
| muted | canvas | 5.48 | 4.5 |
| accentText | canvas | 5.50 | 4.5 |
| ink | surface | 15.10 | 4.5 |
| ink2 | surface | 8.91 | 4.5 |
| muted | surface | 6.05 | 4.5 |
| accentText | surface | 6.07 | 4.5 |
| ink | sunken | 12.14 | 4.5 |
| ink2 | sunken | 7.17 | 4.5 |
| muted | sunken | 4.87 | 4.5 |
| accentText | sunken | 4.88 | 4.5 |
| ink | t0 | 12.85 | 4.5 |
| ink2 | t0 | 7.59 | 4.5 |
| muted | t0 | 5.15 | 4.5 |
| accentText | t0 | 5.17 | 4.5 |
| ink | t1 | 13.18 | 4.5 |
| ink2 | t1 | 7.78 | 4.5 |
| muted | t1 | 5.28 | 4.5 |
| accentText | t1 | 5.30 | 4.5 |
| ink | t2 | 13.40 | 4.5 |
| ink2 | t2 | 7.91 | 4.5 |
| muted | t2 | 5.37 | 4.5 |
| accentText | t2 | 5.39 | 4.5 |
| ink | t3 | 12.86 | 4.5 |
| ink2 | t3 | 7.59 | 4.5 |
| muted | t3 | 5.15 | 4.5 |
| accentText | t3 | 5.17 | 4.5 |
| onAccent | accentFill | 6.05 | 4.5 |
| onAccent | accentHover | 8.16 | 4.5 |
| ink | s1 | 5.40 | 4.5 |
| ink | s2 | 7.42 | 4.5 |
| onInverse | inverse | 13.68 | 4.5 |
| ok | okT | 5.09 | 4.5 |
| warn | warnT | 5.24 | 4.5 |
| err | errT | 5.74 | 4.5 |
| ok | canvas | 5.08 | 4.5 |
| warn | canvas | 5.22 | 4.5 |
| err | canvas | 6.04 | 4.5 |
| line | canvas | 3.51 | 3.0 |
| control | canvas | 3.78 | 3.0 |
