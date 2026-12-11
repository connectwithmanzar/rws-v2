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

## State on 12 Dec 2026 (IST), before the overnight run
- GitHub repo `connectwithmanzar/rws-v2`: default branch `main` (README only, never pushed to again), docs on branch `build-pack`.
- Neon `rws-prod` (`holy-union-28826022`, Singapore, Postgres 17, database `rws`): branches `main` and `preview`; **migrations 0001–0003 applied to both**; login roles `rws_web`, `rws_admin_login`, `rws_worker_login` created with Neon-generated passwords (not superusers, least-privilege verified); smoke test passes on PGlite and read-only grant checks pass on the live database.
- Cloudflare account `b520d1acde1b73d592c7e94b6ff25ce2` (leave Worker `night-owl-cafe` alone). R2 dropped, KV not used.
- GitHub Actions secrets and variables are listed by name in `SECRETS.md` (Turnstile uses Cloudflare's always-pass TEST keys; admin auth is `ACCESS_MODE=preview-mock` on previews; sends are off).
- Still mocked or later: Neon API key, Resend broadcast key/audience/domain, Telegram channel, real Turnstile keys, Cloudflare Access app, `production` environment.
