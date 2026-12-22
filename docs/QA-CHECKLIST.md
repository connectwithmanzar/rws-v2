# RWS v2 · QA-CHECKLIST.md

What RWS Product Team checks on **every preview URL** Grok Build posts, before Manzar is told it's ready to merge.
Result per PR: ✅ pass / ⚠️ pass with notes / ❌ blocked, with screenshots attached. Nothing merges to main without Manzar's yes.

## A. Every preview (all chunks)

**Build and repo**
- [ ] PR is on its own branch, targets main, CI green (typecheck, lint, stylelint, unit, schema smoke, Playwright, gitleaks).
- [ ] No secrets, connection strings or `.env` files in the diff; no `PUBLIC_` var holds anything secret.
- [ ] Migrations: only new numbered files; 0001–0003 unchanged (hash check passes).
- [ ] No changes to the old repo, old Vercel project, old Supabase project or DNS.

**Visual (I take my own screenshots, not only CI's)**
- [ ] 1440×900 and 390×844 screenshots of every page touched.
- [ ] No horizontal overflow at 390px; nothing clipped; touch targets ≥ 44px.
- [ ] Tokens only (spot-check computed styles against DESIGN.md §4); fonts are Bricolage Grotesque + Figtree, self-hosted.
- [ ] Cobalt accent ≤ ~10% of the viewport; one primary button per region.
- [ ] None of the banned patterns (DESIGN.md §9): gradients, fake counters, pulsing dots, stock faces/logos, glass, card shadows, emoji icons.

**States (each view touched)**
- [ ] Loading: skeleton matches the real layout; no layout shift when data lands.
- [ ] Empty: explains why and gives one next step.
- [ ] Error: human message + retry; no stack trace, SQL or provider text.
- [ ] Long text: 120-char title, 60-char company, 12 tags, big pay ranges all hold.
- [ ] Success: immediate, clear confirmation.

**Console, accessibility, motion**
- [ ] Zero console errors/warnings on load and after the main interaction.
- [ ] axe: no serious/critical issues; keyboard-only pass of the main flow; visible focus ring everywhere.
- [ ] Contrast: text pairs meet AA per DESIGN.md §5; inputs use `--border-control`.
- [ ] App zone: no animation on filters/rows/tabs; any transition ≤ 150ms with ease-out; buttons press to 0.97.
- [ ] Marketing zone: only the HoursRuler motion; with reduced motion it renders final state instantly.

**Performance (pages that are public)**
- [ ] Lighthouse mobile: Performance ≥ 90, Accessibility 100, SEO 100 (/, /jobs, role page).
- [ ] LCP < 2.5s, CLS < 0.05, INP < 200ms; JS shipped only for islands.

## B. Chunk-specific checks

| Chunk | Extra checks on the preview |
|---|---|
| 1 Setup | /styleguide renders all tokens and five StateBlocks; boot fails with only the missing var's name |
| 2 DB | CI log shows Neon PR branch, migrations applied, every "rws_web reads base table" test denied, branch deleted on close |
| 3 Ingest | 200+ postings on the PR branch, rerun adds 0; Remotive rows wait 24 h and credit Remotive; no full descriptions stored in `jobs` |
| 4 Rules | All scam fixtures rejected with the right reason; good fixtures < 50; pay-missing non-full-time rejected |
| 5 AI | Eval ≥ 90% with confusion matrix; injection fixture not obeyed; request bodies contain job text only; cap stops calls at `AI_DAILY_CAP` |
| 6 Admin | 403 without a valid Access JWT when `ACCESS_MODE=access`; on previews (`preview-mock`) the red PREVIEW MOCK AUTH banner shows and the app refuses to boot with mock auth in production; keyboard-only queue clear; every action has review_actions + admin_audit rows; pay rule blocks approval cleanly |
| 7 Calibration | Gate holds at 49 decisions / 94% / 99 approvals; banner says OFF; disagreement CSV downloads |
| 8 Search | Filters live in the URL and survive reload/back; server-side filtering (check /api/jobs responses are already filtered); /go/{id} logs one click, no IP; /go/bad → 404 |
| 9 SEO | Unique title + canonical per page; sitemap has only indexable URLs; <3-role pages noindex; expired role → 410; schema validates; **no JobPosting** |
| 10 Match | DevTools network capture during CV upload + match shows no CV/profile data in any request; works with JS-parsed PDF, DOCX, paste and 5 questions |
| 11 Referrals | Only published programs show; every payout has "Checked on" date + disclosure label; sort not by payout; /go/ref logs and redirects |
| 12 Alerts | Signup → confirm → digest → one-click unsubscribe works on a test inbox; nothing sends without approval; second send run is a no-op; rate limit on the 6th signup |
| 13 Landing | Every number is live from the DB or omitted; reduced-motion OK; accent ≤ 10%; empty-DB home still useful |
| 14 Launch | Security headers present; forced DB error shows generic page; docs/RESTORE.md documents Neon point-in-time restore (no R2); LAUNCH.md complete; DNS untouched |

## C. Report format back to Manzar

Short: verdict, top 3 issues (with screenshot), what Grok Build should fix (paste-ready follow-up prompt), and "OK to merge?" as a clickable question.
