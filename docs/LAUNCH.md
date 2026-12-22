# RWS v2 · Launch & Go/No-Go Checklist

> **Current status:** Preview-ready only on `workers.dev`.
> **No production deploy, no custom domain/DNS change, no merge to `main`, and no outbound email/Telegram sends have been executed.**
> `AUTO_APPROVE_ENABLED` remains `false`, and `DISABLE_OUTBOUND_SENDS` remains `true`.

---

## 1. Go / No-Go Gate Summary (Mapped to `docs/QA-CHECKLIST.md`)

### A. Build, Repo, Visual & Technical Gates

| Check | Status | Notes |
|---|---|---|
| Branch `build/v2` -> Draft PR #1 into `main` | PASS | Never merged; `main` untouched |
| Typecheck (`astro check && tsc --noEmit`) | PASS | 0 errors |
| Lint (`eslint .`) & Stylelint (`stylelint "src/**/*.{css,astro}"`) | PASS | Zero raw hex/px outside `tokens.css`; zero inline imports |
| Unit & PGlite DB/RLS tests (`vitest run`) | PASS | Includes rules, AI eval, DB RLS/grants, API routes, security headers |
| Schema smoke (`db/tests/schema-smoke.test.mjs`) | PASS | Migrations `0001`–`0003` untouched (`sha256` verified); `0004`–`0005` additive |
| Full Playwright E2E suite (1440×900 + 390×844) | PASS | Zero console errors, zero overflow, all 5 UI states verified |
| Accessibility (`axe-core` WCAG 2.1 AA + keyboard pass) | PASS | Tested across all public & admin routes |
| Mobile Lighthouse (`/`, `/jobs`, role page) | PASS | Perf >= 90, A11y 100, SEO 100, CLS < 0.05 |
| Security headers + hashed Astro island CSP + same-origin `/api` CORS | PASS | Verified on live preview worker (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `frame-ancestors 'none'`, no `'unsafe-inline'` in `script-src`) |
| HSTS restricted to custom production domain only | PASS | Disabled on `preview`, `localhost`, and `*.workers.dev` |
| Forced DB error boundary (`x-rws-test-force-error: db` in preview) | PASS | Generic 500 JSON/HTML with `requestId`; zero SQL/stack/credentials leaked |
| Observability: structured JSON logs (no PII) & dead-letter count on `/admin` | PASS | `http_request` / `http_error` JSON logs + `deadLetterCount` in `AdminBannerStrip` |
| Dependency audit (`pnpm audit --prod`) | PASS (notes) | 0 high/critical; 3 transitive moderate advisories in `astro -> svgo -> css-what` (build-time SVG optimizer only, not invoked on user input at runtime) |
| Secret scan across git diff/history | PASS | Verified zero secrets in repo; `.env*` gitignored |
| Legacy systems untouched | PASS | `connectwithmanzar/remote-work-syndicate`, Vercel, Supabase, `night-owl-cafe`, DNS untouched |

### B. Chunk-Specific & Production Content Readiness

| Area | Status | What Manzar must verify/do before production go-live |
|---|---|---|
| Chunks 1–13 technical features | PASS (mocked/preview) | Verified against PGlite & preview store + CI preview worker |
| Cloudflare Access on `/admin/*` | NEEDS MANZAR | Create Access app in Cloudflare Zero Trust, set `ACCESS_MODE=access`, `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD` in `production` env |
| Cloudflare Turnstile keys | NEEDS MANZAR | Replace test keys (`PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`) and set `TURNSTILE_KEYS_ARE_TEST=false` |
| Resend domain & newsletter secrets | NEEDS MANZAR | Verify domain DNS (needs Manzar's DNS approval), set `EMAIL_FROM`, `RESEND_API_KEY_BROADCAST`, `RESEND_AUDIENCE_ID` |
| Telegram channel | NEEDS MANZAR | Create channel, add `@RemoteWorkSyndicate_bot` as admin, set `TELEGRAM_CHANNEL_ID` & `PUBLIC_TELEGRAM_URL` |
| Neon `main` real content (>= 50 roles) | NEEDS MANZAR | Run ingestion + vet `>= 50` real roles on production queue; inspect/publish rechecked referral programs; review `/privacy`, `/terms`, `/affiliate-disclosure`, `/how-we-make-money` |
| Calibration checkpoint | HOLDS (OFF) | Complete `>= 50` reviewed decisions at `>= 95%` AI agreement AND `>= 100` human approvals before ever considering `AUTO_APPROVE_ENABLED=true` |
| Outbound sends toggle | OFF (`true`) | Set `DISABLE_OUTBOUND_SENDS=false` only after domain verification & smoke test on a test inbox |

---

## 2. Optional Cloudflare Edge Rate Limiter Note

- Authoritative per-key rate limits live in **Postgres (`public.rate_limit_hit`)** across `subscribe`, `confirm`, `unsubscribe`, `report`, `click`, and `admin` (shared across all Workers POPs, zero paid bindings).
- `src/middleware.ts` also checks `env.RWS_RATE_LIMITER?.limit(...)` if a Workers Rate Limiting binding is configured later in `wrangler.jsonc`:

```jsonc
"ratelimits": [
  {
    "name": "RWS_RATE_LIMITER",
    "namespace_id": "1001",
    "simple": { "limit": 120, "period": 60 }
  }
]
```

*(Left commented/optional in `wrangler.jsonc` until verified against the production account entitlements so preview CI never breaks on free-plan constraints.)*

---

## 3. Rollback Plan

### Worker Code Rollback (Cloudflare Workers)

1. List deployed versions of Worker `rws`:
   ```bash
   npx wrangler versions list
   ```
2. Roll back immediately to the last healthy version ID:
   ```bash
   npx wrangler rollback <PREVIOUS_VERSION_ID> --message "Rollback rws worker"
   ```
   *(Or in Cloudflare Dashboard: **Workers & Pages -> rws -> Deployments -> Rollback**.)*
3. Confirm `/`, `/jobs`, and `/api/jobs` return `200`, and `/admin` still returns `403` without a valid Cloudflare Access JWT.

### Database Rollback

- Follow **`docs/RESTORE.md`**: use Neon Console **Instant Restore** (6-hour / 1 GB window on `rws-prod`) or apply an additive corrective migration (`db/migrations/000N_*.sql`). Never run destructive `DROP`/`TRUNCATE` or restore `main` from unverified dumps.

---

## 4. Custom Domain & DNS Migration Plan (**NEEDS MANZAR'S YES; NOT DONE**)

**Status:** **NOT DONE** — waiting for Manzar's explicit confirmation and domain choice. Currently live only on Cloudflare `workers.dev`.

When Manzar approves moving from `workers.dev` to a custom domain:

1. Confirm domain ownership and add the zone in Cloudflare DNS (proxied orange-cloud records).
2. Attach the Custom Domain to Worker **`rws`** in Cloudflare Workers -> Triggers -> Custom Domains (never touch `night-owl-cafe`).
3. Update `PUBLIC_SITE_URL` to `https://<your-domain>` in production Worker vars.
   - `src/middleware.ts` automatically begins sending `Strict-Transport-Security: max-age=31536000; includeSubDomains` once `WORKER_ENV=production` + HTTPS + custom domain.
4. Update Cloudflare Zero Trust Access application to protect `<your-domain>/admin*` and `<your-domain>/api/admin*`.
5. Add Resend verification DNS records (SPF, DKIM, DMARC) and set `EMAIL_FROM`, `RESEND_API_KEY_BROADCAST`, and `RESEND_AUDIENCE_ID`.
6. Update `PUBLIC_SITE_URL` in GitHub repository `production` Environment variables and verify `robots.txt` + `sitemap.xml` point to `https://<your-domain>`.

---

## 5. Soft-Launch Telegram Draft (Draft Only — Not Posted)

Saved in **`/admin/drafts`** (`id: 91000000-0000-4000-8000-000000000003`, `status: 'draft'`, `postedAt: null`). Review/edit inside `/admin/drafts` before enabling `DISABLE_OUTBOUND_SENDS=false`:

```text
Remote Work Syndicate v2 preview is live.

Every listing is hand-vetted against scam signals, verified on its original employer URL, and tagged with hours overlap and pay transparency. Zero accounts required.

Explore roles: https://rws.workers.dev/jobs
Private CV & 5-question match (on-device): https://rws.workers.dev/match
Verified referral programs: https://rws.workers.dev/referral-programs
```

---

## 6. Monthly Operational Reminder

- **1st of every month:** Run a manual off-GitHub `pg_dump -Fc` against `DATABASE_URL_MIGRATE` (`docs/RESTORE.md` §2), verify `pg_restore --list`, and store the `.bak` file in encrypted private storage (never in GitHub).
- Review failed GitHub Actions workflow runs (GitHub automatically emails Manzar on scheduled/main workflow failures) and check the `dead-letter queue` counter on `/admin`.

---

## 7. Free-Tier Upgrade Triggers

Watch these four thresholds before spending $1/month:

| Resource | Free-tier limit | Alert / upgrade trigger | First action before upgrading |
|---|---|---|---|
| **Neon Compute & Storage** | 100 CU-hours/mo, 0.5 GB storage | **CU-hours >= 70 / 100 mo** (or storage >= 80%) | Inspect query/cron frequency, prune old `raw_payload` / `rate_limits`, then evaluate Neon Launch |
| **Resend Email** | 1,000 contacts, 3,000 emails/mo | **Contacts >= 800** | Purge long-unconfirmed pending tokens (`> 7 days`), check weekly digest cadence, then upgrade Resend |
| **Gemini Flash-Lite** | Free tier (`AI_DAILY_CAP=400`) | **Hitting `AI_DAILY_CAP` 3 days in a row** | Check deterministic rule pre-filtering & ATS deduplication before raising cap or adding billing |
| **Cloudflare Workers** | 100,000 requests/day | **Requests >= 70,000 / day** | Verify `CDN-Cache-Control` caching on `/jobs`, role pages, and sitemaps before Workers Paid ($5/mo) |
