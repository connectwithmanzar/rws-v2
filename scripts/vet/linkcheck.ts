import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { LinkStatus } from '../../src/schemas/jobs';
import type { WorkerSqlExecutor } from '../ingest/normalise';
import { DEFAULT_INGEST_USER_AGENT } from '../ingest/http';
import type { AdapterDeps } from '../ingest/types';
import { workerDb } from '../lib/workerDb';

export interface LinkCheckResult {
  linkStatus: Exclude<LinkStatus, 'unchecked'>;
  httpStatus: number | null;
  finalUrl: string;
  redirectCount: number;
  error?: string;
}

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^169\.254\./,
  /^0\.0\.0\.0$/,
  /^\[?::1\]?$/i,
];

function isSafeHttpsUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (PRIVATE_HOST_PATTERNS.some((re) => re.test(host))) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function singleProbe(
  url: string,
  method: 'HEAD' | 'GET',
  deps: AdapterDeps,
  timeoutMs: number,
): Promise<Response> {
  const fetchFn = deps.fetchImpl ?? fetch;
  const userAgent = deps.userAgent ?? DEFAULT_INGEST_USER_AGENT;
  const res = await fetchFn(url, {
    method,
    redirect: 'manual',
    headers: {
      'User-Agent': userAgent,
      Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (method === 'GET' && res.body) {
    await res.body.cancel().catch(() => undefined);
  }
  return res;
}

export async function checkUrlLiveness(
  startUrl: string,
  deps: AdapterDeps = {},
  options: { maxRedirects?: number; timeoutMs?: number } = {},
): Promise<LinkCheckResult> {
  const maxRedirects = options.maxRedirects ?? 5;
  const timeoutMs = options.timeoutMs ?? 10_000;

  let currentUrl = startUrl;
  let redirectCount = 0;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const safeUrl = isSafeHttpsUrl(currentUrl);
    if (!safeUrl) {
      return {
        linkStatus: 'dead',
        httpStatus: null,
        finalUrl: currentUrl,
        redirectCount,
        error: 'unsafe_or_non_https_url',
      };
    }

    try {
      let res = await singleProbe(safeUrl.toString(), 'HEAD', deps, timeoutMs);
      if (res.status === 405 || res.status === 403 || res.status === 501) {
        res = await singleProbe(safeUrl.toString(), 'GET', deps, timeoutMs);
      }

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) {
          return {
            linkStatus: 'dead',
            httpStatus: res.status,
            finalUrl: currentUrl,
            redirectCount,
            error: 'redirect_missing_location',
          };
        }
        if (hop === maxRedirects) {
          return {
            linkStatus: 'dead',
            httpStatus: res.status,
            finalUrl: currentUrl,
            redirectCount,
            error: 'too_many_redirects',
          };
        }
        const resolvedNext = new URL(loc, safeUrl).toString();
        currentUrl = resolvedNext;
        redirectCount++;
        continue;
      }

      if (res.status >= 200 && res.status < 300) {
        return {
          linkStatus: redirectCount > 0 ? 'redirect' : 'live',
          httpStatus: res.status,
          finalUrl: currentUrl,
          redirectCount,
        };
      }

      return {
        linkStatus: 'dead',
        httpStatus: res.status,
        finalUrl: currentUrl,
        redirectCount,
        error: `http_${res.status}`,
      };
    } catch (err) {
      return {
        linkStatus: 'dead',
        httpStatus: null,
        finalUrl: currentUrl,
        redirectCount,
        error: err instanceof Error ? err.message : 'network_error',
      };
    }
  }

  return {
    linkStatus: 'dead',
    httpStatus: null,
    finalUrl: currentUrl,
    redirectCount,
    error: 'too_many_redirects',
  };
}

export interface LinkCheckBatchSummary {
  checked: number;
  live: number;
  redirect: number;
  dead: number;
  expired: number;
}

export async function runApprovedLinkChecks(
  db: WorkerSqlExecutor,
  deps: AdapterDeps = {},
  options: { limit?: number } = {},
): Promise<LinkCheckBatchSummary> {
  const limit = Math.max(1, Math.min(options.limit ?? 200, 500));
  const jobsRes = await db.query<{
    id: string;
    apply_url: string;
    link_status: LinkStatus;
  }>(
    `SELECT id, apply_url, link_status
     FROM public.jobs
     WHERE status = 'approved' AND deleted_at IS NULL
     ORDER BY link_checked_at ASC NULLS FIRST, created_at ASC
     LIMIT $1`,
    [limit],
  );

  const summary: LinkCheckBatchSummary = {
    checked: 0,
    live: 0,
    redirect: 0,
    dead: 0,
    expired: 0,
  };

  for (const job of jobsRes.rows) {
    const result = await checkUrlLiveness(job.apply_url, deps);
    summary.checked++;

    const wasAlreadyDead = job.link_status === 'dead';
    const isNowDead = result.linkStatus === 'dead';
    const shouldExpire = wasAlreadyDead && isNowDead;

    if (result.linkStatus === 'live') summary.live++;
    else if (result.linkStatus === 'redirect') summary.redirect++;
    else summary.dead++;

    await db.query(
      `INSERT INTO public.vetting_runs (job_id, stage, verdict, flags, evidence, output)
       VALUES ($1, 'link_check', $2, $3::text[], $4::jsonb, $5::jsonb)`,
      [
        job.id,
        isNowDead ? 'hard_reject' : 'pass',
        isNowDead ? ['dead_link'] : [],
        JSON.stringify([
          {
            rule: 'link_check',
            detail: `status=${result.linkStatus} http=${result.httpStatus ?? 'none'} redirects=${result.redirectCount}`,
          },
        ]),
        JSON.stringify(result),
      ],
    );

    if (shouldExpire) {
      summary.expired++;
      await db.query(
        `UPDATE public.jobs
         SET link_status = 'dead',
             link_checked_at = now(),
             status = 'expired',
             reject_reason = 'dead_link'
         WHERE id = $1`,
        [job.id],
      );
      await db.query(
        `INSERT INTO public.review_actions (job_id, actor, action, reason_code, note)
         VALUES ($1, 'system', 'expire', 'dead_link', 'Auto-expired after 2 consecutive dead link checks')`,
        [job.id],
      );
    } else {
      await db.query(
        `UPDATE public.jobs
         SET link_status = $2,
             link_checked_at = now()
         WHERE id = $1`,
        [job.id, result.linkStatus],
      );
    }
  }

  return summary;
}

async function main() {
  const targetArg = process.argv.includes('--main') ? 'main' : undefined;
  const handle = await workerDb({ target: targetArg, statementTimeoutMs: 30_000 });
  try {
    const summary = await runApprovedLinkChecks(handle.pool);
    console.log(
      `Linkcheck complete target=${handle.target}: checked=${summary.checked} live=${summary.live} redirect=${summary.redirect} dead=${summary.dead} expired=${summary.expired}`,
    );
  } finally {
    await handle.close();
  }
}

const isMain =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : 'linkcheck failed');
    process.exit(1);
  });
}
