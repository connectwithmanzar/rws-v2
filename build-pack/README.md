# RWS v2 build pack

Prepared by RWS Product Team, 12 Dec 2026 (IST), for Manzar to run in Grok Build on `connectwithmanzar/rws-v2`. Documents and SQL only; no app code.

| File | What it is |
|---|---|
| `GROK-BUILD-KICKOFF.md` | The short prompt Manzar pastes into Grok Build. It points to the full brief below. |
| `RWS-GROK-BUILD-ALL-IN-ONE.md` | Full overnight brief: run context and overnight rules, then every file embedded and chunks 1–14 |
| `DESIGN.md` | Meridian (direction C) design contract: tokens, AA contrast, components, two-zone motion, five states, banned patterns |
| `db/migrations/0001_init.sql` | Full schema: 19 tables, triggers, soft deletes, filter indexes, public views, SECURITY DEFINER write functions, group roles, grants, RLS |
| `db/migrations/0002_seed_reference.sql` | Categories, sources with terms notes, a starter blocklist |
| `db/migrations/0003_seed_referral_programs.sql` | 56 referral programs (47 companies), all `draft` + `needs_recheck` |
| `db/manual/grant_login_roles.sql` | Manzar runs this once in the Neon SQL editor to create the 3 login roles (he picks the passwords). Never run by CI. |
| `db/tests/schema-smoke.test.mjs` | Applies all migrations to PGlite (Postgres 17) and tests grants, RLS and rules |
| `GROK-BUILD-PROMPTS.md` | The 14 chunk prompts on their own (also inside the all-in-one) |
| `SECRETS.md` | Every env var and secret by name, with where it lives (no values) |
| `QA-CHECKLIST.md` | What gets checked on every preview |

## Accounts (created 12 Dec 2026, all free)
- Neon `rws-prod`: id `holy-union-28826022`, org `org-fragrant-fog-15446526`, Postgres 17, Singapore, database `rws`, owner `rws_owner`. No migrations applied yet.
- Cloudflare account `b520d1acde1b73d592c7e94b6ff25ce2` (leave Worker `night-owl-cafe` alone).
- GitHub Actions secrets on rws-v2: `DATABASE_URL_MIGRATE`, `GEMINI_API_KEY`, `RESEND_API_KEY_SEND`, `TELEGRAM_BOT_TOKEN`, `CLOUDFLARE_API_TOKEN`. Variables: `CLOUDFLARE_ACCOUNT_ID`, `NEON_PROJECT_ID`, `AI_DAILY_CAP`, `AI_MODEL`, `AUTO_APPROVE_ENABLED=false`.
