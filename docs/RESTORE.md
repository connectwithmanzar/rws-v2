# RWS v2 · Database Backup & Point-in-Time Restore Guide

Remote Work Syndicate v2 stores all authoritative state in **Neon Postgres 17** (`rws-prod`, project ID `holy-union-28826022`, region `aws-ap-southeast-1`, database `rws`, owner role `rws_owner`).

Per `docs/SECRETS.md`, **Cloudflare R2 is not used**, and **public GitHub Actions artifacts must never hold database dumps** because `connectwithmanzar/rws-v2` is a public repository (every workflow artifact on a public repository is downloadable by anyone).

---

## 1. Neon Free Plan Instant Restore (Point-in-Time Recovery)

### Recovery window & quota

- **Plan:** Neon Free (`0.25 CU`, `0.5 GB` active branch storage).
- **Instant Restore (PITR) history window:** **6 hours** (up to **1 GB** of WAL change history per project).
- **Branches in `rws-prod`:**
  - `main` (`br-cold-recipe-bif1hn01`) — live/production data. Receives **additive SQL migrations only**.
  - `preview` (`br-polished-flower-biqfia8y`) — previews, Playwright E2E, and `[SAMPLE]` seed data.

### When to use Instant Restore

Use Instant Restore for accidental writes, bad manual updates, or data corruption discovered within **6 hours** of occurrence.

### Step-by-step restore from Neon Console

1. Sign in to the Neon Console and open project **`rws-prod`** (`holy-union-28826022`).
2. Go to **Branches** and select the affected branch (`main` / `br-cold-recipe-bif1hn01` or `preview` / `br-polished-flower-biqfia8y`).
3. Open **Postgres database -> Backup & Restore -> Restore from history**.
4. **(Recommended first)** Use **Time Travel Assist** to run read-only `SELECT` queries against a timestamp before committing the restore so you confirm the exact clean timestamp or LSN.
5. Select **Restore to a timestamp** (within the last 6 hours) or **LSN**, verify the UTC timestamp, and confirm.
6. Neon resets the branch in place while **automatically preserving the pre-restore state** in a new safety branch named `{branch_name}_old_{head_timestamp}`.
7. Active Postgres connections pause briefly during the switch and reconnect automatically via `@neondatabase/serverless`.
8. Verify `/`, `/jobs`, and `/admin` health, then manually delete the `{branch_name}_old_*` safety branch only after confirming everything is healthy.

> **Important rules**
>
> - Never run destructive restores or resets during automated CI runs.
> - Never delete `main` (`br-cold-recipe-bif1hn01`), `preview` (`br-polished-flower-biqfia8y`), or any login role (`rws_web`, `rws_admin_login`, `rws_worker_login`).
> - Do not attempt to restore a root branch from a child branch if root branch status must stay intact; always restore the target branch from its own history.

---

## 2. Manual Off-GitHub Logical Backups (`pg_dump`)

Because the Neon Free plan PITR window is **6 hours**, take a monthly manual logical snapshot (and always before running any large maintenance script or additive migration).

### Critical connection rule

- **Always use the direct / unpooled connection string** (`DATABASE_URL_MIGRATE` for `main` or `DATABASE_URL_MIGRATE_PREVIEW` for `preview`).
- **Never** run `pg_dump` or `pg_restore` against a `-pooler` URL.
- **Never** upload `.bak` or `.sql` dump files to GitHub Actions artifacts, gists, or git commits. Keep backups on your local encrypted disk or private encrypted backup drive.

### Export command (run locally from a trusted workstation)

```bash
export DATABASE_URL_MIGRATE="<paste-unpooled-direct-url-from-1password-or-neon-console>"
pg_dump -Fc -v --no-owner --no-acl \
  -d "$DATABASE_URL_MIGRATE" \
  -f "rws-main-$(date -u +%Y-%m-%d).bak"
```

### Verify the archive immediately after dump

```bash
pg_restore --list "rws-main-$(date -u +%Y-%m-%d).bak" | head -n 40
```

Expected output shows `schema_migrations`, all 19 tables across `public`, `public.public_jobs`, `public.public_companies`, `public.public_referral_programs`, `public.rate_limit_hit`, and functions — with zero errors.

### Restore a `.bak` export safely (test branch first, never live without maintenance check)

1. Create a temporary verification branch in Neon Console from `main` (or use `preview` when validating sample restores).
2. Restore into that verification branch using its **unpooled** connection string:

```bash
export TARGET_DIRECT_URL="<unpooled-direct-url-of-verification-branch>"
pg_restore --clean --if-exists --no-owner --no-acl -v \
  -d "$TARGET_DIRECT_URL" \
  "rws-main-YYYY-MM-DD.bak"
```

3. Run `node db/tests/schema-smoke.test.mjs` and inspect row counts (`jobs`, `subscribers`, `referral_programs`, `admin_audit`).
4. Only after verifying row counts and grants (`rws_web`, `rws_admin_login`, `rws_worker_login`), target production `main` (while pausing Worker/cron writes during restore).

---

## 3. Code & Edge Worker Rollback Reference

Database restore is only for database state. For Worker code regressions, use Cloudflare Workers version rollback (`docs/LAUNCH.md` §3) — it is instant and does not touch Postgres data.
