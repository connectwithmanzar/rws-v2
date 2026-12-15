# Day 7 Checkpoint — Calibration, Safety Gates & Ready-for-Public-Pages Audit

- **Checkpoint date (UTC):** 2026-12-11
- **Branch / Draft PR:** `build/v2` → [PR #1](https://github.com/connectwithmanzar/rws-v2/pull/1)
- **Latest Preview Worker URL:** `https://d64df0cc-rws.manzar298.workers.dev` (auto-deployed per push to `build/v2`)
- **Auto-approve status:** **OFF** (`AUTO_APPROVE_ENABLED=false`, preview DB + production DB both locked until calibration & human-approval gates clear)

---

## 1. What Exists Through Chunk 7

1. **Core Platform & Design System (Chunk 1):** Astro 7 + `@astrojs/cloudflare@15` + React islands, strict TypeScript (`noUncheckedIndexedAccess`), Meridian light/dark design tokens (`src/styles/{tokens,base}.css`), self-hosted `Bricolage Grotesque` + `Figtree`, `/styleguide`, and Cloudflare Preview Worker deployments.
2. **Database, Roles & RLS (Chunk 2):** Neon Postgres migrations `0001`–`0004`, Drizzle schema (`src/db/schema.ts`), split least-privilege login roles (`rws_public_login`, `rws_worker_login`, `rws_admin_login`), and `public_jobs` view enforcing `status = 'approved' AND link_status <> 'dead'`.
3. **Official ATS Ingestion & Purge (Chunk 3):** Five official JSON/RSS adapters (`remotive`, `remoteok`, `greenhouse`, `lever`, `ashby`), strict remote-eligibility filtering, idempotent normalization + queue enqueueing (`scripts/ingest/run.ts`), and GDPR/7-day raw posting purge (`scripts/purge.ts`).
4. **Deterministic Vetting Rules, Domain & Link Checks (Chunk 4):** Zero-LLM stage-1 rules engine (`scripts/vet/rules.ts`, 100% branch coverage), deterministic risk scoring (`scripts/vet/score.ts`), RDAP/DNS domain-age lookup, HTTP link checker (`scripts/vet/linkcheck.ts`), and 40 test fixtures (`20` scams, `20` legitimate roles).
5. **AI Vetter & Budget Guard (Chunk 5):** Structured-output Gemini client (`src/lib/llm/GeminiClient.ts`) + `NullClient` fallback + `WorkersAiClient`, PII sanitizer, token/15-rpm rate bucket, evidence-quote verification, and eval benchmark (**39/40 = 97.5% accuracy**, **4/4 prompt injections blocked**).
6. **Admin Workspace & Keyboard Triage (Chunk 6):** `/admin` protected by Cloudflare Access JWT verification (`preview-mock` in preview only), CSRF `Origin` + `X-RWS-CSRF` checks, single-key keyboard vetting queue (`A` / `R` / `E` / `J` / `K`), `Sources`, `Companies`, `Reported`, `Audit`, `Subscribers`, `Channel drafts`, and `Referral programs` tabs.
7. **Calibration Checkpoint, Auto-Approve Gate & Preview Seed (Chunk 7):**
   - `/admin/calibration` shows live calibration metrics (`Reviewed decisions`, `AI agreement`, `Human approvals`, `Auto-approve gate`), the prominent OFF banner, last 50 AI-vs-human disagreements, and formula-injection-safe CSV export (`/api/admin/calibration/disagreements.csv`).
   - Two-place gate enforcement (`evaluateAutoApproveGate` in the worker + `updateSourceTx` in admin) verified at `49` decisions, `94%` agreement, `99` human approvals, and `AUTO_APPROVE_ENABLED=false`.
   - Preview-only sample seeder (`scripts/seed/sample.ts` + `.github/workflows/seed-preview.yml`) guarded strictly to `DATABASE_URL_WORKER_PREVIEW` and blocked on `main` or shared production hosts.

---

## 2. Metrics Snapshot

| Metric | Target | Current Verified Value |
| --- | --- | --- |
| Deterministic rules branch coverage | 100% | 100% (`tests/vet/rules.test.ts`) |
| 40-fixture vetter eval accuracy | ≥ 95% | 97.5% (39/40 deterministic mock eval) |
| Prompt injection fixtures blocked | 100% | 100% (4/4) |
| Calibration reviewed decisions (production) | ≥ 50 | `0 / 50` (preview sample seeded at `12 / 50`) |
| Calibration AI agreement | ≥ 95.0% | Gate blocked below `95.0%` |
| Cumulative human approvals | ≥ 100 | `0 / 100` (gate blocked below `100`) |
| `AUTO_APPROVE_ENABLED` | `false` | `false` |

---

## 3. Go / No-Go Checklist for Chunks 8–14

- [x] `public_jobs` SQL view & `rws_public_login` read-only permissions enforced and tested under PGlite RLS tests.
- [x] `AUTO_APPROVE_ENABLED` remains `false` everywhere; worker + admin gate boundaries verified at `49`, `94%`, `99`, and env-off.
- [x] Preview seed script strictly rejects `main` and production hosts, and is idempotent on re-runs.
- [x] Preview secrets mocked safely (`GEMINI_API_KEY` -> `NullClient` fallback; Cloudflare Access -> `preview-mock`; `DISABLE_OUTBOUND_SENDS=true`).
- [ ] **Chunk 8 carry-over polish:** Fix mobile header nav wrapping at `390px` in `src/components/SiteHeader.astro` (noted during Chunk 6 screenshot inspection).
- [ ] **Manzar morning manual items before going live (post-build):** Confirm Cloudflare Access policy on `/admin*`, set real `RESEND_API_KEY`, `CLOUDFLARE_TURNSTILE_SECRET_KEY`, `GEMINI_API_KEY` (if desired), and manually run `50+` real reviews in production `/admin` before considering `AUTO_APPROVE_ENABLED=true`.

**Decision:** **GO** to build public job search, SEO role/company pages, client-side Match Me, Referral Programs, Alerts, Landing `/`, and Launch Hardening (Chunks 8–14) while keeping production deploys and outbound sends disabled.
