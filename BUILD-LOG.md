# RWS v2 Overnight Build Log

- **Branch:** `build/v2` (from `main`)
- **Run start (UTC):** `2026-12-11T20:12:18Z` (`2026-12-12 01:42:18 IST`)
- **Mode:** Unattended overnight build (Chunks 1–14 + Stretch Backlog S1–S9)

## Chunk Progress

| #   | Chunk                                                   | Status      | Commit SHA | Checks (typecheck / lint / stylelint / unit / smoke / build / e2e) | Notes                                                                      |
| --- | ------------------------------------------------------- | ----------- | ---------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| 01  | Repo setup, CI, env validation and design tokens        | DONE        | `8cfa6fe`  | typecheck/lint/stylelint/unit(9)/smoke/build/e2e(2) pass           | Astro 7 + `@astrojs/cloudflare@15` + Meridian tokens + `/styleguide` + CI/preview/deploy workflows (`https://fe2b7506-rws.manzar298.workers.dev`) |
| 02  | Database layer, roles and RLS tests                     | DONE        | `2367363`  | typecheck/lint/stylelint/unit(16)/smoke/build/e2e(2) pass          | `0004_migration_hashes.sql` + `scripts/migrate.ts` + `src/db/{schema,clients,public,staff}.ts` + `src/schemas/*` + `scripts/lib/workerDb.ts` + PGlite/Neon RLS tests + `.github/workflows/migrate.yml` (`https://6c759740-rws.manzar298.workers.dev`) |
| 03  | Ingestion workers (APIs and ATS boards)                 | DONE        | `abb14a3`  | typecheck/lint/stylelint/unit(23)/smoke/build/e2e(2) pass          | 5 JSON adapters (`remotive`, `remoteok`, `greenhouse`, `lever`, `ashby`) + remote filter + normaliser/cross-source dedupe + 24h Remotive vet delay + `source:add` + `starter-boards.json` + `purge.ts` + `.github/workflows/{ingest,purge}.yml` (`https://de83ff3a-rws.manzar298.workers.dev`) |
| 04  | Rules engine, risk score and link checks                | DONE        | `9745c38`  | typecheck/lint/stylelint/unit(75, 100% rules branch cov)/smoke/build/e2e(2) pass | Deterministic rules (`rules.ts`, 100% branch coverage), 0–100 risk score (`score.ts`), DoH/RDAP domain verification (`domain.ts`), daily SSRF-safe link checks & 2-consecutive-dead auto-expire (`linkcheck.ts`, `.github/workflows/linkcheck.yml`), Stage 1 runner (`stage1.ts`), 40 fixtures (`20` scams, `20` legit) + fixed `neon-live.test.ts` worker env (`https://df093e0c-rws.manzar298.workers.dev`) |
| 05  | AI vetter and summariser with budget guard and eval     | DONE        | `0159922`  | typecheck/lint/stylelint/unit(82)/smoke/build/e2e(2) + 40-item eval pass | `src/lib/llm/` (`GeminiClient`, `NullClient`, `WorkersAiClient`, PII redactor, 15 rpm token bucket, 8-word copy guard, substring quote verifier, 1 retry on invalid JSON), `prompts/vetter.v1.md`, `src/lib/vet/auto-approve.ts` calibration gate (`AUTO_APPROVE_ENABLED=false`), `scripts/vet/run.ts`, `scripts/eval/run.ts` (39/40 = 97.5% mock baseline, 4/4 injections blocked), `.github/workflows/vet.yml` |
| 06  | Admin: vetting queue, manual add, audit log, spot-check | DONE        | `ef4328d`  | typecheck/lint/stylelint/unit(88)/smoke/build/e2e(4) pass          | `/admin/*` behind Cloudflare Access JWT (`jose`, mocked JWKS tested) & `preview-mock` (`preview-admin@example.invalid` + red banner, blocked in prod); double-submit CSRF + `rate_limit_hit('admin')`; keyboard-first queue (`A/E/R/S/J/K/?`) + 20-role E2E triage in < 2s; transactional `review_actions` + `admin_audit`; Manual add, Spot-check, Reports, Rejected rescue, Sources (`allow_listed` gate), Referrals tabs (`rws_admin_login` PGlite tests + preview-store fallback when `DATABASE_URL_ADMIN` unset) |
| 07  | Calibration checkpoint and auto-approve gate            | DONE        | `af06f6d`  | typecheck/lint/stylelint/unit(93)/smoke/build/e2e(5) pass          | `/admin/calibration` OFF banner + 4 metrics + last 50 disagreements + formula-safe CSV export (`/api/admin/calibration/disagreements.csv`); 2-place gate boundary tests (`49` decisions, `94%` agreement, `99` approvals, `AUTO_APPROVE_ENABLED=false`) in PGlite (`tests/vet/gate.test.ts`); preview-only `scripts/seed/sample.ts` + `.github/workflows/seed-preview.yml`; `docs/CHECKPOINT-DAY7.md`; 5 UI states verified at 1440 & 390 |
| 08  | App shell, /jobs search and filters                     | DONE        | (this commit) | typecheck/lint/stylelint/unit(99)/smoke/build/e2e(7) pass       | Fixed 390px mobile header nav wrap clipping; public App shell + `Base.astro` `robotsContent` (`noindex, follow` on filtered `/jobs`, clean `/jobs` indexable); `/jobs` SSR + sticky detail + `FilterPanel` island (`150ms` skeleton + `AbortController` + URL sync + `aria-live="polite"`); `/api/jobs` (60s edge cache); `/go/[id]` (UUID validation, optional HMAC rate limit, `public.log_click` IP-free, `302` redirect); PGlite + E2E verified at 1440 & 390 across all 5 states |
| 09  | Role pages, company pages and SEO                       | IN_PROGRESS | -          | -                                                                  | Started Chunk 9 (`2026-12-11T21:47:00Z`)                                  |
| 10  | Match me (CV or 5 questions, on-device)                 | PENDING     | -          | -                                                                  | -                                                                          |
| 11  | Referral programs page                                  | PENDING     | -          | -                                                                  | -                                                                          |
| 12  | Alerts: email digest, Telegram and WhatsApp drafts      | PENDING     | -          | -                                                                  | -                                                                          |
| 13  | Landing page and how-we-vet                             | PENDING     | -          | -                                                                  | -                                                                          |
| 14  | Hardening and launch checklist                          | PENDING     | -          | -                                                                  | -                                                                          |

## Stretch Backlog

| ID  | Item                                                                | Status  | Commit SHA | Notes |
| --- | ------------------------------------------------------------------- | ------- | ---------- | ----- |
| S1  | Tests & coverage (>= 85% `src/lib` & `src/pages/api`)               | PENDING | -          | -     |
| S2  | Visual QA (1440 & 390 screenshots in `qa/`)                         | PENDING | -          | -     |
| S3  | Accessibility audit & fixes                                         | PENDING | -          | -     |
| S4  | Performance / Lighthouse mobile                                     | PENDING | -          | -     |
| S5  | SEO programmatic pages & `docs/SEO-PLAN.md`                         | PENDING | -          | -     |
| S6  | Admin UX polish                                                     | PENDING | -          | -     |
| S7  | Preview sample data seeding (Neon `preview` only)                   | PENDING | -          | -     |
| S8  | Documentation (`ARCHITECTURE.md`, `RUNBOOK.md`, ADRs, `MORNING.md`) | PENDING | -          | -     |
| S9  | OWASP hardening review & `SECURITY-NOTES.md`                        | PENDING | -          | -     |

## Mocked or Waiting on a Secret

- `NEON_API_KEY` (LATER) -> Per-PR Neon branch automation -> `.github/workflows/migrate.yml` / `.github/workflows/ci.yml` uses static `preview` Neon branch (`NEON_PREVIEW_BRANCH_ID`).
- `TURNSTILE_SECRET_KEY` / `PUBLIC_TURNSTILE_SITE_KEY` (TEST) -> Turnstile forms -> `src/env.ts` + Turnstile components (using Cloudflare official always-pass test keys with `TURNSTILE_KEYS_ARE_TEST=true`).
- `ACCESS_MODE=preview-mock`, `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD` (LATER) -> Admin auth -> `src/middleware.ts`, `src/lib/access.ts` (real JWT verification built and tested with mocked JWKS; previews run `preview-mock` on `WORKER_ENV=preview` only).
- `RESEND_API_KEY_BROADCAST`, `RESEND_AUDIENCE_ID`, `EMAIL_FROM` (MOCK/LATER) -> Weekly digest broadcast & custom sender -> `scripts/digest/send.ts` (degrades to dry-run when missing or `DISABLE_OUTBOUND_SENDS=true`).
- `TELEGRAM_CHANNEL_ID` (MOCK/LATER) -> Channel posting -> `scripts/digest/send.ts` (stays dry-run draft until channel created and `DISABLE_OUTBOUND_SENDS=false`).
- `PUBLIC_TELEGRAM_URL`, `PUBLIC_WHATSAPP_URL` (MOCK) -> Community channel buttons -> UI shows disabled/placeholder state when `#` or unset.
- `SENTRY_DSN` (MOCK/SKIP) -> Error tracking -> Skipped per `SECRETS.md` (Workers Logs used instead).

## Decisions

- **2026-12-11T20:12:18Z (Chunk 1):** Copied all specification files (`DESIGN.md`, `SECRETS.md`, `QA-CHECKLIST.md`, `0001`–`0003`, `grant_login_roles.sql`, `schema-smoke.test.mjs`) verbatim from `origin/build-pack` to avoid transcription discrepancies.
- **2026-12-11T20:12:18Z (Chunk 1):** Self-hosting `Bricolage Grotesque` and `Figtree` variable latin `.woff2` files in `public/fonts/` via `@fontsource-variable/*` packages so there are zero runtime Google Fonts requests.
- **2026-12-11T20:23:00Z (Chunk 1):** `@astrojs/cloudflare@15` uses `@cloudflare/vite-plugin` and emits the built Worker into `.cloudflare/output/v1/workers/default/bundle/entry.mjs` with static assets under `.cloudflare/output/v1/workers/default/assets` (and requires `cloudflare.config.ts` alongside `wrangler.jsonc`); configured `wrangler.jsonc` with `no_bundle: true` and updated `preview.yml`/`deploy.yml` accordingly, verified with `wrangler versions upload --dry-run`.
- **2026-12-11T20:23:00Z (Chunk 1):** Used `eslint-plugin-jsx-a11y-x` (ESLint 10 compatible fork of `eslint-plugin-jsx-a11y`) + `eslint-plugin-astro` `flat/jsx-a11y-strict`, and ignored verbatim `db/tests/schema-smoke.test.mjs` in ESLint/Prettier so build-pack SQL/test files remain untouched.
- **2026-12-11T20:37:00Z (Chunk 2):** Fixed `text[]` parameter binding in `src/db/public.ts` (`textArraySql` using explicit `ARRAY[...]::text[]`) after PGlite tests caught Drizzle raw `sql` flattening JS arrays; verified all 19 base tables deny `rws_web`, views filter approved/live/unexpired rows, and `migrate.ts` hash-checks and backfills `0001`–`0003` before `0004_migration_hashes.sql`.
- **2026-12-11T20:46:00Z (Chunk 3):** Built all 5 official JSON adapters with Zod validation and HTTP `429`/`5xx` backoff, remote-only filtering, ATS-over-aggregator deduplication, `NULL` initial `summary` invariant (raw body isolated in `raw_postings`), 24h `run_after` delay on Remotive `vet` tasks, `source:add` + 10 curated remote ATS boards (`starter-boards.json`), and daily `purge.ts`. Also fixed `tests/db/neon-live.test.ts` 5s timeout with parallel checks so `Migrate Database` completes `0004` on both `preview` and `main`.
- **2026-12-11T20:55:00Z (Chunk 4):** Implemented Stage 1 rules engine (`scripts/vet/rules.ts`) covering every `0001_init.sql` rejection code with 100% branch coverage (excluding compile-time `never` guards via `v8 ignore`), composite 0–100 `computeRiskScore`, DoH (`cloudflare-dns.com`) + RDAP (`rdap.org`) domain corroboration caching (`domain.ts`), daily SSRF-safe link checker auto-expiring jobs after 2 consecutive `dead` results (`linkcheck.ts`), Stage 1 PGlite integration (`stage1.ts`), and 40 unit fixtures (`tests/fixtures/{scams,good}`). Fixed `WORKER_ENV=preview ACCESS_MODE=preview-mock` in `.github/workflows/migrate.yml` and `tests/db/neon-live.test.ts` so live Neon smoke tests succeed in CI.
- **2026-12-11T21:02:00Z (Chunk 5):** Built `GeminiClient` + `NullClient` + disabled `WorkersAiClient` behind `LLMClient`, `prompts/vetter.v1.md` with strict `UNTRUSTED_JOB_DATA` delimiters, email/phone/delimiter scrubbing (`sanitize.ts`), 8-word verbatim plagiarism rejection, substring evidence quote check, 15 rpm `TokenBucketRateLimiter`, `ai_budget_take` guard, `evaluateAutoApproveGate` (`AUTO_APPROVE_ENABLED=false`), `scripts/vet/run.ts`, and `scripts/eval/run.ts` over 40 eval fixtures (`tests/fixtures/eval/`).
- **2026-12-11T21:23:58Z (Chunk 6):** Moved `App.Locals` declarations from `src/env.d.ts` to `src/locals.d.ts` so `src/env.ts` never shadows ambient Astro `Locals` types; added `src/lib/admin/preview-store.ts` strictly guarded behind `WORKER_ENV === 'preview' && !DATABASE_URL_ADMIN` (`TODO(secret DATABASE_URL_ADMIN)`) so local/CI preview E2E can exercise all 8 admin tabs, keyboard queue triage, pay-rule guard, and audit log without secrets; verified real SQL transactions against `rws_admin_login` role in PGlite (`tests/admin/auth-and-db.test.ts`).
- **2026-12-11T21:36:41Z (Chunk 7):** Built `/admin/calibration` with formula-injection-escaped RFC-4180 CSV export (`/api/admin/calibration/disagreements.csv`), PGlite boundary tests proving `49` decisions, `94%` agreement, `99` approvals, and `AUTO_APPROVE_ENABLED=false` all block auto-approve and `allow_listed` toggling, plus preview-only `scripts/seed/sample.ts` (`assertPreviewOnlyDatabaseUrl` host-checks against `DATABASE_URL_WORKER`/`DATABASE_URL_MIGRATE` and refuses `main`) and `.github/workflows/seed-preview.yml`. Noted `.site-header__nav` 390px horizontal clip in admin/calibration screenshots to fix in Chunk 8 App shell.
- **2026-12-11T21:47:00Z (Chunk 8):** Fixed mobile 390px `.site-header__nav` clipping with clean flex-wrap and `44px` touch targets; added `robotsContent` to `Base.astro` so filtered `/jobs?...` sets `noindex, follow` + canonical `/jobs` while clean `/jobs` stays indexable; built `src/lib/jobs/filters.ts`, `preview-jobs.ts` (strictly `WORKER_ENV === 'preview' && !DATABASE_URL_PUBLIC`), `src/db/public.ts` multi-`workTypes`/`postedDays`/`payMin+payPeriod` SQL filters, `src/pages/api/jobs.ts` (`Cache-Control: public, max-age=60, stale-while-revalidate=300`), `src/pages/go/[id].ts` (UUID check, optional rate limit, IP-free `log_click`, `302`), and `/jobs` 3-column workspace (`FilterPanel` + `JobList` + sticky detail panel, all 5 states verified at 1440 & 390 with zero axe issues; tightened `.pay-figure--xl` clamp & hid detail panel on empty/error).

## Retries and Blockers

_None yet._

## Manzar's Morning To-Do

- Review and merge draft PR `build/v2` -> `main` after verifying CI & preview.
- Create real Turnstile widget keys (`TURNSTILE_SECRET_KEY`, `PUBLIC_TURNSTILE_SITE_KEY`) and set `TURNSTILE_KEYS_ARE_TEST=false`.
- Create Cloudflare Access app for `/admin/*` and configure `ACCESS_MODE=access`, `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`.
- Verify sending domain in Resend (DNS records) + create Resend Audience (`RESEND_AUDIENCE_ID`) and Broadcast key (`RESEND_API_KEY_BROADCAST`), set `EMAIL_FROM`.
- Create Telegram channel (`TELEGRAM_CHANNEL_ID`) and public invite URLs (`PUBLIC_TELEGRAM_URL`, `PUBLIC_WHATSAPP_URL`).
- Optionally set `NEON_API_KEY` for per-PR ephemeral Neon branches.
- Create GitHub `production` Environment with required reviewer and enable branch protection on `main`.
- Run calibration week (50+ reviewed decisions at >= 95% agreement and 100+ human approvals) before considering `AUTO_APPROVE_ENABLED=true`.
- Review legal drafts (`/privacy`, `/terms`) and recheck seeded referral programs before publishing them.
- Follow `docs/LAUNCH.md` for production go/no-go.
