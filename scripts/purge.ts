import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { workerDb } from './lib/workerDb';
import type { WorkerSqlExecutor } from './ingest/normalise';

export interface PurgeSummary {
  rawPostingsDeleted: number;
  clickEventsDeleted: number;
  rateLimitsDeleted: number;
  jobQueueDeleted: number;
  subscribersDeleted: number;
}

export async function runPurge(db: WorkerSqlExecutor): Promise<PurgeSummary> {
  const rawRes = await db.query<{ count: string | number }>(
    `WITH deleted AS (
       DELETE FROM public.raw_postings
       WHERE purge_after < now()
       RETURNING 1
     ) SELECT count(*)::int AS count FROM deleted`,
  );

  const clickRes = await db.query<{ count: string | number }>(
    `WITH deleted AS (
       DELETE FROM public.click_events
       WHERE created_at < now() - interval '90 days'
       RETURNING 1
     ) SELECT count(*)::int AS count FROM deleted`,
  );

  const rateRes = await db.query<{ count: string | number }>(
    `WITH deleted AS (
       DELETE FROM public.rate_limits
       WHERE window_start < now() - interval '2 days'
       RETURNING 1
     ) SELECT count(*)::int AS count FROM deleted`,
  );

  const queueRes = await db.query<{ count: string | number }>(
    `WITH deleted AS (
       DELETE FROM public.job_queue
       WHERE status IN ('done', 'dead')
         AND updated_at < now() - interval '30 days'
       RETURNING 1
     ) SELECT count(*)::int AS count FROM deleted`,
  );

  const subRes = await db.query<{ count: string | number }>(
    `WITH deleted AS (
       DELETE FROM public.subscribers
       WHERE status = 'unsubscribed'
         AND unsubscribed_at IS NOT NULL
         AND unsubscribed_at < now() - interval '30 days'
       RETURNING 1
     ) SELECT count(*)::int AS count FROM deleted`,
  );

  return {
    rawPostingsDeleted: Number(rawRes.rows[0]?.count ?? 0),
    clickEventsDeleted: Number(clickRes.rows[0]?.count ?? 0),
    rateLimitsDeleted: Number(rateRes.rows[0]?.count ?? 0),
    jobQueueDeleted: Number(queueRes.rows[0]?.count ?? 0),
    subscribersDeleted: Number(subRes.rows[0]?.count ?? 0),
  };
}

async function main() {
  const targetArg = process.argv.includes('--main') ? 'main' : undefined;
  const handle = await workerDb({ target: targetArg, statementTimeoutMs: 30_000 });
  try {
    const summary = await runPurge(handle.pool);
    console.log(
      `Purge complete target=${handle.target}: raw_postings=${summary.rawPostingsDeleted} click_events=${summary.clickEventsDeleted} rate_limits=${summary.rateLimitsDeleted} job_queue=${summary.jobQueueDeleted} subscribers=${summary.subscribersDeleted}`,
    );
  } finally {
    await handle.close();
  }
}

const isMain =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : 'purge failed');
    process.exit(1);
  });
}
