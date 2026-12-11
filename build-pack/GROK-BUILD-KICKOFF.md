Repo: connectwithmanzar/rws-v2

You are building Remote Work Syndicate (RWS) v2 in this repo as one unattended overnight run of 8–10 hours. I'm asleep, so don't ask me anything. Decide, write the decision down in BUILD-LOG.md, and keep going.

1. Read the full brief first: branch `build-pack`, file `build-pack/RWS-GROK-BUILD-ALL-IN-ONE.md` (for example `git fetch origin build-pack && git show origin/build-pack:build-pack/RWS-GROK-BUILD-ALL-IN-ONE.md`). Its section "RUN CONTEXT AND OVERNIGHT RULES" overrides everything else. The design, secrets, QA, SQL and test files are next to it in `build-pack/`.
2. Build chunks 1 to 14 in order, back to back, on the single branch `build/v2`. Open one draft PR from `build/v2` into `main`. Never merge it, never push to `main` (the only exception is the one-line README bootstrap commit described in rule C.1, if `main` doesn't exist yet), and never force-push.
3. After every chunk: run the type-check, lint, tests and build, and fix anything that fails. Then commit, push, and update BUILD-LOG.md (done / partial / skipped / blocked, and why). If BUILD-LOG.md already exists, resume from the first chunk that isn't marked DONE.
4. Missing secrets never block you. Build the feature behind an env check with a TODO, mock it in tests, log it and move on. Never invent, print or commit a secret.
5. Hard stops: no spending, no domains or DNS, no deleting databases or data, no creating or rotating keys, auto-approve stays OFF, no going live or deploying to production (chunk 14 is a checklist only), and no real emails or Telegram posts. Never touch the repo connectwithmanzar/remote-work-syndicate, any Vercel project, or the Cloudflare Worker `night-owl-cafe`.
6. You're finished when all 14 chunks have been attempted, the draft PR is open, BUILD-LOG.md is complete, and you've posted a "Morning summary for Manzar" comment on the PR with what's done, the preview URL, what's mocked, and my to-do list. Then stop.
