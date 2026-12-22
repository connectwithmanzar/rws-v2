import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { workerDb } from '../lib/workerDb';
import { fetchPostingsForSource } from './adapters';
import { loadCategoryMap, upsertRawAndNormalisedJob, type WorkerSqlExecutor } from './normalise';
import type {
  AdapterDeps,
  IngestRunSummary,
  LicenseMode,
  SourceIngestSummary,
  SourceKind,
  SourceRecord,
} from './types';

interface SourceQueryRow extends Record<string, unknown> {
  id: string;
  name: string;
  kind: SourceKind;
  company_id: string | null;
  company_name: string | null;
  company_domain: string | null;
  board_token: string | null;
  base_url: string | null;
  license_mode: LicenseMode;
  attribution_text: string | null;
  trust: number;
  allow_listed: boolean;
  poll_hours: number;
  max_fetches_per_day: number | null;
  min_delay_hours: number;
  enabled: boolean;
  last_fetched_at: string | Date | null;
}

export interface RunIngestOptions {
  ignoreSchedule?: boolean;
  sourceKind?: SourceKind;
  now?: Date;
  deps?: AdapterDeps;
  logger?: (line: string) => void;
}

function utcHourBucket(now: Date): string {
  return now.toISOString().slice(0, 13).replace('T', '-'); // yyyy-mm-dd-hh
}

function utcDayPrefix(now: Date): string {
  return now.toISOString().slice(0, 10); // yyyy-mm-dd
}

export async function loadActiveSources(
  db: WorkerSqlExecutor,
  sourceKind?: SourceKind,
): Promise<SourceRecord[]> {
  const res = sourceKind
    ? await db.query<SourceQueryRow>(
        `SELECT s.id, s.name, s.kind, s.company_id,
                c.name AS company_name, c.domain AS company_domain,
                s.board_token, s.base_url, s.license_mode, s.attribution_text,
                s.trust, s.allow_listed, s.poll_hours, s.max_fetches_per_day,
                s.min_delay_hours, s.enabled, s.last_fetched_at
         FROM public.sources s
         LEFT JOIN public.companies c ON c.id = s.company_id
         WHERE s.enabled = true AND s.deleted_at IS NULL AND s.kind = $1
         ORDER BY s.created_at ASC, s.name ASC`,
        [sourceKind],
      )
    : await db.query<SourceQueryRow>(
        `SELECT s.id, s.name, s.kind, s.company_id,
                c.name AS company_name, c.domain AS company_domain,
                s.board_token, s.base_url, s.license_mode, s.attribution_text,
                s.trust, s.allow_listed, s.poll_hours, s.max_fetches_per_day,
                s.min_delay_hours, s.enabled, s.last_fetched_at
         FROM public.sources s
         LEFT JOIN public.companies c ON c.id = s.company_id
         WHERE s.enabled = true AND s.deleted_at IS NULL AND s.kind <> 'manual'
         ORDER BY s.created_at ASC, s.name ASC`,
      );

  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    kind: r.kind,
    companyId: r.company_id,
    companyName: r.company_name,
    companyDomain: r.company_domain,
    boardToken: r.board_token,
    baseUrl: r.base_url,
    licenseMode: r.license_mode,
    attributionText: r.attribution_text,
    trust: Number(r.trust),
    allowListed: Boolean(r.allow_listed),
    pollHours: Number(r.poll_hours),
    maxFetchesPerDay: r.max_fetches_per_day !== null ? Number(r.max_fetches_per_day) : null,
    minDelayHours: Number(r.min_delay_hours),
    enabled: Boolean(r.enabled),
    lastFetchedAt: r.last_fetched_at ? new Date(r.last_fetched_at) : null,
  }));
}

async function countFetchesToday(
  db: WorkerSqlExecutor,
  sourceId: string,
  dayPrefix: string,
): Promise<number> {
  const res = await db.query<{ count: string | number }>(
    `SELECT count(*)::int AS count
     FROM public.job_queue
     WHERE queue = 'ingest'
       AND idempotency_key LIKE $1
       AND status IN ('running', 'done')`,
    [`ingest:${sourceId}:${dayPrefix}%`],
  );
  return Number(res.rows[0]?.count ?? 0);
}

export async function runIngest(
  db: WorkerSqlExecutor,
  options: RunIngestOptions = {},
): Promise<IngestRunSummary> {
  const now = options.now ?? new Date();
  const ignoreSchedule = options.ignoreSchedule ?? false;
  const log = options.logger ?? ((line: string) => console.log(line));

  const sources = await loadActiveSources(db, options.sourceKind);
  const categoryMap = await loadCategoryMap(db);
  const hourBucket = utcHourBucket(now);
  const dayPrefix = utcDayPrefix(now);

  const summary: IngestRunSummary = {
    sourcesProcessed: 0,
    sourcesSkipped: 0,
    sourcesErrored: 0,
    totalFetched: 0,
    totalInserted: 0,
    totalUpdated: 0,
    totalUnchanged: 0,
    totalDeduped: 0,
    details: [],
  };

  for (const source of sources) {
    if (!ignoreSchedule && source.lastFetchedAt) {
      const elapsedMs = now.getTime() - source.lastFetchedAt.getTime();
      if (elapsedMs < source.pollHours * 3_600_000) {
        summary.sourcesSkipped++;
        summary.details.push({
          sourceId: source.id,
          sourceName: source.name,
          kind: source.kind,
          status: 'skipped_schedule',
          fetched: 0,
          inserted: 0,
          updated: 0,
          unchanged: 0,
          deduped: 0,
          droppedInvalid: 0,
        });
        log(`skip  ${source.name} (poll_hours=${source.pollHours} not elapsed)`);
        continue;
      }
    }

    if (!ignoreSchedule && source.maxFetchesPerDay !== null) {
      const fetchesToday = await countFetchesToday(db, source.id, dayPrefix);
      if (fetchesToday >= source.maxFetchesPerDay) {
        summary.sourcesSkipped++;
        summary.details.push({
          sourceId: source.id,
          sourceName: source.name,
          kind: source.kind,
          status: 'skipped_schedule',
          fetched: 0,
          inserted: 0,
          updated: 0,
          unchanged: 0,
          deduped: 0,
          droppedInvalid: 0,
        });
        log(`skip  ${source.name} (max_fetches_per_day=${source.maxFetchesPerDay} reached)`);
        continue;
      }
    }

    const idemKey = `ingest:${source.id}:${hourBucket}`.slice(0, 200);
    const queueInsert = await db.query<{ id: string }>(
      `INSERT INTO public.job_queue (queue, idempotency_key, payload, status, attempts, locked_at, locked_by)
       VALUES ('ingest', $1, $2::jsonb, 'running', 1, now(), 'ingest-runner')
       ON CONFLICT (idempotency_key) DO NOTHING
       RETURNING id`,
      [idemKey, JSON.stringify({ source_id: source.id, kind: source.kind })],
    );

    const queueTaskId = queueInsert.rows[0]?.id ?? null;
    if (!queueTaskId && !ignoreSchedule) {
      summary.sourcesSkipped++;
      summary.details.push({
        sourceId: source.id,
        sourceName: source.name,
        kind: source.kind,
        status: 'skipped_schedule',
        fetched: 0,
        inserted: 0,
        updated: 0,
        unchanged: 0,
        deduped: 0,
        droppedInvalid: 0,
      });
      log(`skip  ${source.name} (already ingested in bucket ${hourBucket})`);
      continue;
    }

    const itemSummary: SourceIngestSummary = {
      sourceId: source.id,
      sourceName: source.name,
      kind: source.kind,
      status: 'ok',
      fetched: 0,
      inserted: 0,
      updated: 0,
      unchanged: 0,
      deduped: 0,
      droppedInvalid: 0,
    };

    try {
      const postings = await fetchPostingsForSource(source, options.deps);
      itemSummary.fetched = postings.length;

      for (const posting of postings) {
        try {
          const outcome = await upsertRawAndNormalisedJob(db, source, posting, categoryMap);
          switch (outcome) {
            case 'inserted':
              itemSummary.inserted++;
              break;
            case 'updated':
              itemSummary.updated++;
              break;
            case 'unchanged':
              itemSummary.unchanged++;
              break;
            case 'deduped':
              itemSummary.deduped++;
              break;
            default: {
              const _exhaustive: never = outcome;
              return _exhaustive;
            }
          }
        } catch {
          itemSummary.droppedInvalid++;
        }
      }

      await db.query(
        `UPDATE public.sources SET last_fetched_at = now(), last_error = NULL WHERE id = $1`,
        [source.id],
      );
      if (queueTaskId) {
        await db.query(
          `UPDATE public.job_queue SET status = 'done', locked_at = NULL, locked_by = NULL WHERE id = $1`,
          [queueTaskId],
        );
      }

      summary.sourcesProcessed++;
      summary.totalFetched += itemSummary.fetched;
      summary.totalInserted += itemSummary.inserted;
      summary.totalUpdated += itemSummary.updated;
      summary.totalUnchanged += itemSummary.unchanged;
      summary.totalDeduped += itemSummary.deduped;
      log(
        `ok    ${source.name}: fetched=${itemSummary.fetched} inserted=${itemSummary.inserted} updated=${itemSummary.updated} unchanged=${itemSummary.unchanged} deduped=${itemSummary.deduped}`,
      );
    } catch (err) {
      const msg = (err instanceof Error ? err.message : 'Ingest failed').slice(0, 500);
      itemSummary.status = 'error';
      itemSummary.error = msg;
      summary.sourcesErrored++;

      await db.query(`UPDATE public.sources SET last_error = $2 WHERE id = $1`, [source.id, msg]);
      if (queueTaskId) {
        await db.query(`SELECT public.fail_task($1::uuid, $2)`, [queueTaskId, msg]);
      }
      log(`error ${source.name}: ${msg}`);
    }

    summary.details.push(itemSummary);
  }

  return summary;
}

function parseCliArgs(argv: string[]): {
  ignoreSchedule: boolean;
  target?: 'main' | 'preview';
  sourceKind?: SourceKind;
} {
  let ignoreSchedule = false;
  let target: 'main' | 'preview' | undefined;
  let sourceKind: SourceKind | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--ignore-schedule') ignoreSchedule = true;
    else if (arg === '--target' && (argv[i + 1] === 'main' || argv[i + 1] === 'preview')) {
      target = argv[i + 1] as 'main' | 'preview';
      i++;
    } else if (arg === '--source' && argv[i + 1]) {
      sourceKind = argv[i + 1] as SourceKind;
      i++;
    }
  }
  return { ignoreSchedule, target, sourceKind };
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const handle = await workerDb({ target: args.target, statementTimeoutMs: 30_000 });
  try {
    const res = await runIngest(handle.pool, {
      ignoreSchedule: args.ignoreSchedule,
      sourceKind: args.sourceKind,
    });
    console.log(
      `Ingest complete target=${handle.target}: sources=${res.sourcesProcessed} skipped=${res.sourcesSkipped} errors=${res.sourcesErrored} fetched=${res.totalFetched} inserted=${res.totalInserted} updated=${res.totalUpdated} unchanged=${res.totalUnchanged} deduped=${res.totalDeduped}`,
    );
  } finally {
    await handle.close();
  }
}

const isMain =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : 'ingest failed');
    process.exit(1);
  });
}
