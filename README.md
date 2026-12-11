# Remote Work Syndicate (RWS) v2

A free, global shortlist of 50–100 hand-vetted remote roles (full-time, part-time, freelance, AI-training/data work) alongside a verified referral-programs directory. Users search on RWS and apply on the original employer or board URL. No user accounts; optional email alerts only.

Built with **Astro** + **React** islands on **Cloudflare Workers** (`@astrojs/cloudflare`), **Neon Postgres** (`@neondatabase/serverless` + Drizzle), **zod**, **Resend**, **Gemini Flash-Lite** (public job text only), **Cloudflare Access** for `/admin`, and **Turnstile** on public forms.

## Local Development

Requirements: Node `22` (see `.nvmrc`) and `pnpm` (`10+`).

```bash
pnpm install
pnpm dev
```

### Common Scripts

| Script               | Purpose                                                                                 |
| -------------------- | --------------------------------------------------------------------------------------- |
| `pnpm dev`           | Start local Astro dev server                                                            |
| `pnpm build`         | Build SSR Worker (`dist/server/`) + static client assets (`dist/client/`)               |
| `pnpm preview`       | Run built Worker locally via Astro preview                                              |
| `pnpm typecheck`     | Run `astro check` and `tsc --noEmit`                                                    |
| `pnpm lint`          | Run ESLint across TS, Astro, and accessibility rules                                    |
| `pnpm stylelint`     | Enforce design-token CSS rules (no raw hex/rgb or `px` font sizes outside `tokens.css`) |
| `pnpm test`          | Run Vitest unit & integration tests                                                     |
| `pnpm test:db:smoke` | Run Postgres schema & least-privilege RLS smoke test via `@electric-sql/pglite`         |
| `pnpm test:e2e`      | Build/preview and run Playwright checks + axe-core + 1440/390 screenshots               |

## Architecture & Design Rules

- **Design contract:** [`docs/DESIGN.md`](docs/DESIGN.md) ("Meridian" — cool mineral canvas, ink structure, cobalt action accent, self-hosted Bricolage Grotesque & Figtree fonts, two-zone motion, 5 explicit UI states).
- **Database migrations:** [`db/migrations/`](db/migrations/) (Postgres 17, least-privilege roles `rws_public`, `rws_worker`, `rws_admin`). Never run `db/manual/grant_login_roles.sql` directly on Neon — login roles already exist.
- **Secrets & environment variables:** Names and stores are documented in [`docs/SECRETS.md`](docs/SECRETS.md). **No secret values are ever stored in this repository.** Validated at runtime in `src/env.ts`; `PUBLIC_*` variables are checked to guarantee they never hold secret names or patterns.

## Branch Flow & Branch Protection

- Work lands on feature/build branches (such as `build/v2`) and merges into `main` via pull request only.
- Recommended GitHub branch protection on `main`:
  - Require a pull request before merging (minimum 1 approval).
  - Require status checks to pass (`CI / verify` and `CI / gitleaks`).
  - Disallow force pushes and branch deletions.
- Production deploys (`.github/workflows/deploy.yml`) run only on pushes to `main` via the `production` GitHub Environment.
