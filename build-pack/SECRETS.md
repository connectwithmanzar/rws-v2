# RWS v2 · SECRETS.md

Names only. **No values ever go in this file, the repo, chat, a Grok Build prompt, an issue or a log.**
Manzar creates every value himself and pastes it directly into the store named in the table.
`env.ts` (zod) validates all of these at boot and in CI; a missing or malformed one fails fast with the *name* only.

Stores:
- **CF Worker secret**: `wrangler secret put NAME` (or Dashboard → Workers → rws → Settings → Variables and Secrets → *Encrypt*). Separate values for preview and production where marked.
- **CF Worker var**: non-secret, in `wrangler.jsonc` `vars`.
- **GH secret**: GitHub repo → Settings → Secrets and variables → Actions → *Secrets*. Secrets marked *(env: production)* live in a GitHub **Environment** called `production` with Manzar as required reviewer.
- **GH var**: same page, *Variables* tab (not secret).
- Nothing secret ever uses the `PUBLIC_` prefix (Astro exposes `PUBLIC_*` to the browser).

## 1. Database (Neon)

| Name | Store | What it is | How Manzar gets it |
|---|---|---|---|
| `DATABASE_URL_PUBLIC` | CF Worker secret | Pooled connection string for login role `rws_web` (member of `rws_public`: views + definer functions only) | Create the role with `db/manual/grant_login_roles.sql`, then Neon console → Connect → choose role `rws_web`, *Pooled* → copy. Format `postgresql://rws_web:…@…-pooler…/rws?sslmode=require` |
| `DATABASE_URL_ADMIN` | CF Worker secret | Pooled string for `rws_admin_login`; used only by `/admin/*` routes after the Access JWT check | Same, role `rws_admin_login` |
| `DATABASE_URL_WORKER` | GH secret | Pooled string for `rws_worker_login` (ingest, vetting, link checks, digests, purge) | Same, role `rws_worker_login` |
| `DATABASE_URL_MIGRATE` | GH secret *(env: production)* | **Direct** (non-pooled) string for the owner role `rws_owner`; used only by the migrate workflow | Neon console → Connect → role `rws_owner`, *Direct* |
| `NEON_API_KEY` | GH secret | Lets CI create/delete a Neon branch per PR for previews and tests | Neon console → Account → API keys → *Create* (project-scoped if offered) |
| `NEON_PROJECT_ID` | GH var | Project id of `rws-prod` | Neon console → Project settings |

## 2. Cloudflare

| Name | Store | What it is | How Manzar gets it |
|---|---|---|---|
| `CLOUDFLARE_API_TOKEN` | GH secret | Deploy token for `wrangler deploy` / `wrangler versions upload` | Dashboard → My Profile → API Tokens → *Create* → template "Edit Cloudflare Workers", limited to his account; add *R2 Edit* only if backups use the same token |
| `CLOUDFLARE_ACCOUNT_ID` | GH var | Account id (not secret) | Dashboard → Workers overview, right sidebar |
| `CF_ACCESS_TEAM_DOMAIN` | CF Worker var | e.g. `<team>.cloudflareaccess.com`, used to fetch Access JWKs | Zero Trust → Settings → Custom pages / team domain |
| `CF_ACCESS_AUD` | CF Worker secret | Audience tag of the Access application protecting `/admin/*` | Zero Trust → Access → Applications → *Add* self-hosted app for `/admin/*` (policy: Manzar's email, MFA/OTP) → copy *Application Audience (AUD) Tag* |
| `TURNSTILE_SECRET_KEY` | CF Worker secret | Server-side Turnstile verification for signup, report and match-email forms | Dashboard → Turnstile → *Add widget* (hostnames: workers.dev preview + later his domain) |
| `PUBLIC_TURNSTILE_SITE_KEY` | CF Worker var | Browser site key (public by design) | Same widget |
| `HASH_SECRET` | CF Worker secret | HMAC key for rate-limit keys and reporter hashes (no raw IPs are stored) | Manzar runs `openssl rand -hex 32` in his own terminal and pastes the output into the secret prompt |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | GH secret | Nightly `pg_dump` upload to R2 | R2 → Manage API tokens → *Create*, permission "Object Read & Write", bucket `rws-backups` only |
| `R2_ENDPOINT`, `R2_BUCKET` | GH var | `https://<account>.r2.cloudflarestorage.com`, `rws-backups` | R2 → create bucket `rws-backups` (free tier, no public access) |

## 3. Email (Resend)

| Name | Store | What it is | How Manzar gets it |
|---|---|---|---|
| `RESEND_API_KEY_SEND` | CF Worker secret | **Sending-access** key, used only for the double opt-in confirm email | resend.com → API Keys → *Create*, permission "Sending access", domain-restricted |
| `RESEND_API_KEY_BROADCAST` | GH secret *(env: production)* | **Full-access** key used only by the digest job (audiences + broadcasts) | Same page, "Full access"; stored only in the production environment |
| `RESEND_AUDIENCE_ID` | GH var | Audience that holds confirmed subscribers | Resend → Audiences → *Create* "RWS weekly" |
| `EMAIL_FROM` | CF Worker var + GH var | e.g. `RWS <alerts@…>` | After verifying a sending domain in Resend. **Verifying needs DNS records: do not add them until Manzar says yes.** Until then, use Resend's test sender for previews only |

## 4. AI

| Name | Store | What it is | How Manzar gets it |
|---|---|---|---|
| `GEMINI_API_KEY` | GH secret | Gemini Flash-Lite (free tier) for vetting + summaries of **public job text only** | aistudio.google.com → Get API key → *Create* in a dedicated project "rws-vetting" with **no billing account attached** (keeps it $0) |
| `AI_DAILY_CAP` | GH var | Hard stop for AI calls per day (default `400`) | Set by Manzar |
| `AI_MODEL` | GH var | Model id, e.g. the current Flash-Lite id | From AI Studio model list |

## 5. Telegram

| Name | Store | What it is | How Manzar gets it |
|---|---|---|---|
| `TELEGRAM_BOT_TOKEN` | GH secret *(env: production)* | Bot that posts approved drafts to the channel | Telegram → @BotFather → `/newbot`; add the bot as channel admin with "Post messages" only |
| `TELEGRAM_CHANNEL_ID` | GH var | `@channelname` or numeric id | Channel settings |

WhatsApp has no secret: drafts are copied from `/admin` and posted by hand (the official API is paid).

## 6. App config (non-secret)

| Name | Store | Value |
|---|---|---|
| `PUBLIC_SITE_URL` | CF Worker var | preview: `https://rws.<account>.workers.dev`; production URL only after the DNS yes |
| `PUBLIC_TELEGRAM_URL`, `PUBLIC_WHATSAPP_URL` | CF Worker var | public channel invite links |
| `AUTO_APPROVE_ENABLED` | GH var | `false` until `calibration_status` shows ≥ 50 decisions and ≥ 0.95 agreement **and** Manzar flips it |
| `CONSENT_TEXT_VERSION` | CF Worker var | e.g. `2026-12-v1`; bump when signup wording changes |
| `SENTRY_DSN` *(optional)* | CF Worker secret + GH secret | Only if Manzar opts into Sentry's free tier; otherwise Workers Logs is used |

## 7. Rules

1. Preview Workers never get production database strings. CI creates a Neon branch per PR (branches inherit the same roles) and writes that branch's `rws_web` / `rws_admin_login` strings as **preview** secrets; the branch is deleted when the PR closes.
2. Rotate a key only with Manzar's yes. Old repo keys (Supabase) are out of scope; Manzar confirms they are revoked.
3. CI runs `gitleaks` on every PR; a hit blocks merge.
4. Neon `rws-prod` exists (id `holy-union-28826022`, Singapore, Postgres 17, database `rws`, owner `rws_owner`). `DATABASE_URL_MIGRATE` is already a GitHub secret; the three login-role strings follow after Manzar runs `db/manual/grant_login_roles.sql`.
5. Already set on connectwithmanzar/rws-v2 (12 Dec 2026): secrets `DATABASE_URL_MIGRATE`, `GEMINI_API_KEY`, `RESEND_API_KEY_SEND`, `TELEGRAM_BOT_TOKEN`, `CLOUDFLARE_API_TOKEN`; variables `CLOUDFLARE_ACCOUNT_ID`, `NEON_PROJECT_ID`, `AI_DAILY_CAP`, `AI_MODEL`, `AUTO_APPROVE_ENABLED=false`. Worker-side copies (`RESEND_API_KEY_SEND` etc.) are pushed with `wrangler secret put` from CI. No `production` Environment exists yet, so `TELEGRAM_BOT_TOKEN` is a repo-level secret for now.
