import type { LinkStatus, PayPeriod, WorkType } from '../../src/schemas/jobs';
import type { WorkerSqlExecutor } from '../ingest/normalise';
import type { AdapterDeps, SourceKind } from '../ingest/types';
import { enrichAndCacheCompanyDomain } from './domain';
import { checkUrlLiveness } from './linkcheck';
import { evaluateRules, type BlocklistEntry, type RulesEvaluationResult } from './rules';

interface JobStage1Row extends Record<string, unknown> {
  id: string;
  company_id: string;
  company_name: string;
  company_domain: string | null;
  source_kind: SourceKind;
  source_trust: number;
  category_slug: string | null;
  title: string;
  work_type: WorkType;
  apply_url: string;
  source_url: string;
  link_status: LinkStatus;
  posted_at: string | Date | null;
  pay_min: string | number | null;
  pay_max: string | number | null;
  currency: string | null;
  pay_period: PayPeriod | null;
  raw_payload: Record<string, unknown> | null;
  raw_content_hash: string | null;
}

export async function loadBlocklist(db: WorkerSqlExecutor): Promise<BlocklistEntry[]> {
  const res = await db.query<{
    kind: BlocklistEntry['kind'];
    value: string;
    reason: string;
  }>(`SELECT kind, value, reason FROM public.blocklist WHERE deleted_at IS NULL`);
  return res.rows;
}

export async function runStage1RulesForJob(
  db: WorkerSqlExecutor,
  jobId: string,
  options: {
    deps?: AdapterDeps;
    skipLinkProbe?: boolean;
    now?: Date;
    persistStatus?: boolean;
  } = {},
): Promise<RulesEvaluationResult> {
  const now = options.now ?? new Date();
  const jobRes = await db.query<JobStage1Row>(
    `SELECT j.id, j.company_id, c.name AS company_name, c.domain AS company_domain,
            s.kind AS source_kind, s.trust AS source_trust,
            cat.slug AS category_slug, j.title, j.work_type,
            j.apply_url, j.source_url, j.link_status, j.posted_at,
            j.pay_min, j.pay_max, j.currency, j.pay_period,
            rp.payload AS raw_payload, rp.content_hash AS raw_content_hash
     FROM public.jobs j
     JOIN public.companies c ON c.id = j.company_id
     JOIN public.sources s ON s.id = j.source_id
     LEFT JOIN public.categories cat ON cat.id = j.category_id
     LEFT JOIN public.raw_postings rp ON rp.id = j.raw_posting_id
     WHERE j.id = $1
     LIMIT 1`,
    [jobId],
  );
  const job = jobRes.rows[0];
  if (!job) {
    throw new Error(`Job ${jobId} not found for Stage 1 rules`);
  }

  const isAtsHosted =
    job.source_kind === 'greenhouse_board' ||
    job.source_kind === 'lever_board' ||
    job.source_kind === 'ashby_board';

  const domainInfo = await enrichAndCacheCompanyDomain(db, job.company_id, {
    isAtsHosted,
    deps: options.deps,
    now,
  });

  let currentLinkStatus = job.link_status;
  if (!options.skipLinkProbe && currentLinkStatus === 'unchecked') {
    const probe = await checkUrlLiveness(job.apply_url, options.deps);
    currentLinkStatus = probe.linkStatus;
    await db.query(
      `UPDATE public.jobs SET link_status = $2, link_checked_at = now() WHERE id = $1`,
      [job.id, currentLinkStatus],
    );
  }

  const blocklist = await loadBlocklist(db);

  let duplicateAcrossCompanies = false;
  if (job.raw_content_hash) {
    const dupRes = await db.query<{ count: string | number }>(
      `SELECT count(DISTINCT j.company_id)::int AS count
       FROM public.jobs j
       JOIN public.raw_postings rp ON rp.id = j.raw_posting_id
       WHERE rp.content_hash = $1 AND j.company_id <> $2`,
      [job.raw_content_hash, job.company_id],
    );
    duplicateAcrossCompanies = Number(dupRes.rows[0]?.count ?? 0) > 0;
  }

  const rawPayload = job.raw_payload ?? {};
  const descriptionText =
    typeof rawPayload.description_text === 'string'
      ? rawPayload.description_text
      : typeof rawPayload.description === 'string'
        ? rawPayload.description
        : '';
  const salaryText =
    typeof rawPayload.salary === 'string'
      ? rawPayload.salary
      : typeof rawPayload.compensation === 'string'
        ? rawPayload.compensation
        : null;

  const evalResult = evaluateRules({
    title: job.title,
    companyName: job.company_name,
    companyDomain: domainInfo.domain,
    companyTier: domainInfo.tier,
    companyEvidenceCount: domainInfo.corroborationCount,
    domainResolvable: domainInfo.domainResolvable,
    domainAgeDays: domainInfo.domainAgeDays,
    descriptionText,
    workType: job.work_type,
    categorySlug: job.category_slug,
    applyUrl: job.apply_url,
    sourceUrl: job.source_url,
    sourceKind: job.source_kind,
    sourceTrust: Number(job.source_trust),
    payMin: job.pay_min !== null ? Number(job.pay_min) : null,
    payMax: job.pay_max !== null ? Number(job.pay_max) : null,
    currency: job.currency,
    payPeriod: job.pay_period,
    salaryText,
    postedAt: job.posted_at ? new Date(job.posted_at) : null,
    linkStatus: currentLinkStatus,
    blocklist,
    duplicateAcrossCompanies,
    now,
  });

  // Append-only vetting_runs row (never updated)
  await db.query(
    `INSERT INTO public.vetting_runs (job_id, stage, verdict, risk_score, flags, evidence, output)
     VALUES ($1, 'rules', $2, $3, $4::text[], $5::jsonb, $6::jsonb)`,
    [
      job.id,
      evalResult.verdict,
      evalResult.riskScore,
      evalResult.flags,
      JSON.stringify(evalResult.evidence),
      JSON.stringify(evalResult),
    ],
  );

  if (options.persistStatus !== false) {
    const shouldReject = evalResult.verdict === 'hard_reject' || evalResult.riskBand === 'high';
    const rejectReason = shouldReject ? (evalResult.rejectReason ?? 'low_quality') : null;
    await db.query(
      `UPDATE public.jobs
       SET risk_score = $2,
           risk_band = $3,
           risk_flags = $4::text[],
           reject_reason = COALESCE($5, reject_reason),
           status = CASE WHEN $6 THEN 'rejected' ELSE status END
       WHERE id = $1`,
      [
        job.id,
        evalResult.riskScore,
        evalResult.riskBand,
        evalResult.flags,
        rejectReason,
        shouldReject,
      ],
    );
  }

  return evalResult;
}
