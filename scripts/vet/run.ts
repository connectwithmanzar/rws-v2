import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateActionsEnv } from '../../src/env';
import { GeminiClient, NullClient, type LLMClient } from '../../src/lib/llm/LLMClient';
import { TokenBucketRateLimiter } from '../../src/lib/llm/rate-limit';
import { buildPublicJobVettingInput } from '../../src/lib/llm/sanitize';
import { evaluateAutoApproveGate, type CalibrationStatus } from '../../src/lib/vet/auto-approve';
import type { LinkStatus, PayPeriod, VerificationTier, WorkType } from '../../src/schemas/jobs';
import type { WorkerSqlExecutor } from '../ingest/normalise';
import type { AdapterDeps, SourceKind } from '../ingest/types';
import { workerDb } from '../lib/workerDb';
import { normalizeHost } from './domain';
import { computeRiskScore } from './score';
import { runStage1RulesForJob } from './stage1';

interface VetQueueTask extends Record<string, unknown> {
  id: string;
  queue: string;
  idempotency_key: string;
  payload: Record<string, unknown>;
}

interface JobForAiRow extends Record<string, unknown> {
  id: string;
  company_id: string;
  company_name: string;
  company_domain: string | null;
  company_tier: VerificationTier;
  source_id: string;
  source_kind: SourceKind;
  source_trust: number;
  source_allow_listed: boolean;
  category_slug: string | null;
  title: string;
  work_type: WorkType;
  location_policy: 'anywhere' | 'countries' | 'regions' | 'timezones' | 'unknown';
  allowed_countries: string[];
  allowed_regions: string[];
  apply_url: string;
  link_status: LinkStatus;
  pay_min: string | number | null;
  pay_max: string | number | null;
  currency: string | null;
  pay_period: PayPeriod | null;
  raw_payload: Record<string, unknown> | null;
}

export interface VetBatchOptions {
  limit?: number;
  workerId?: string;
  aiDailyCap?: number;
  autoApproveEnabled?: boolean;
  llmClient?: LLMClient;
  deps?: AdapterDeps;
  skipLinkProbe?: boolean;
}

export interface VetBatchSummary {
  claimed: number;
  rejectedByRules: number;
  aiEvaluated: number;
  aiSkippedCapOrError: number;
  autoApproved: number;
  queuedForReview: number;
  rejectedAfterAi: number;
  failedTasks: number;
}

async function readCalibrationStatus(db: WorkerSqlExecutor): Promise<CalibrationStatus> {
  const res = await db.query<{
    decisions: string | number;
    agreement: string | number | null;
    human_approvals: string | number;
  }>(`SELECT decisions, agreement, human_approvals FROM public.calibration_status`);
  const row = res.rows[0];
  return {
    decisions: Number(row?.decisions ?? 0),
    agreement:
      row?.agreement !== null && row?.agreement !== undefined ? Number(row.agreement) : null,
    humanApprovals: Number(row?.human_approvals ?? 0),
  };
}

function asNullableNumber(v: string | number | null): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export async function runVetBatch(
  db: WorkerSqlExecutor,
  options: VetBatchOptions = {},
): Promise<VetBatchSummary> {
  const limit = Math.max(1, Math.min(options.limit ?? 50, 200));
  const workerId = options.workerId ?? `vet-worker-${process.pid}`;
  const aiDailyCap = Math.max(1, options.aiDailyCap ?? 400);
  const autoApproveEnabled = options.autoApproveEnabled ?? false;
  const llm = options.llmClient ?? new NullClient();

  const summary: VetBatchSummary = {
    claimed: 0,
    rejectedByRules: 0,
    aiEvaluated: 0,
    aiSkippedCapOrError: 0,
    autoApproved: 0,
    queuedForReview: 0,
    rejectedAfterAi: 0,
    failedTasks: 0,
  };

  let aiStoppedForBatch = false;

  for (let i = 0; i < limit; i++) {
    const claimRes = await db.query<VetQueueTask>(`SELECT * FROM public.claim_task('vet', $1)`, [
      workerId,
    ]);
    const task = claimRes.rows[0];
    if (!task) break;
    summary.claimed++;

    const jobId = typeof task.payload?.jobId === 'string' ? task.payload.jobId : null;
    if (!jobId) {
      await db.query(`SELECT public.fail_task($1, 'Missing payload.jobId')`, [task.id]);
      summary.failedTasks++;
      continue;
    }

    try {
      await db.query(
        `UPDATE public.jobs SET status = 'vetting' WHERE id = $1 AND status = 'ingested'`,
        [jobId],
      );

      // Stage 1: Deterministic rules + domain/RDAP + optional link check
      const stage1 = await runStage1RulesForJob(db, jobId, {
        deps: options.deps,
        skipLinkProbe: options.skipLinkProbe,
        persistStatus: true,
      });

      if (stage1.verdict === 'hard_reject' || stage1.riskBand === 'high') {
        summary.rejectedByRules++;
        await db.query(
          `UPDATE public.job_queue SET status = 'done', locked_at = NULL, locked_by = NULL WHERE id = $1`,
          [task.id],
        );
        continue;
      }

      // Reload job metadata after Stage 1 updates
      const jobRes = await db.query<JobForAiRow>(
        `SELECT j.id, j.company_id, c.name AS company_name, c.domain AS company_domain,
                c.verification_tier AS company_tier,
                j.source_id, s.kind AS source_kind, s.trust AS source_trust,
                s.allow_listed AS source_allow_listed,
                cat.slug AS category_slug, j.title, j.work_type,
                j.location_policy, j.allowed_countries, j.allowed_regions,
                j.apply_url, j.link_status, j.pay_min, j.pay_max, j.currency, j.pay_period,
                rp.payload AS raw_payload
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
        await db.query(`SELECT public.fail_task($1, 'Job missing during Stage 2')`, [task.id]);
        summary.failedTasks++;
        continue;
      }

      // Check budget & provider availability before calling AI
      let budgetOk = false;
      if (!aiStoppedForBatch && llm.name !== 'null') {
        const budgetRes = await db.query<{ allowed: boolean }>(
          `SELECT public.ai_budget_take($1, $2) AS allowed`,
          [llm.name, aiDailyCap],
        );
        budgetOk = Boolean(budgetRes.rows[0]?.allowed);
        if (!budgetOk) {
          aiStoppedForBatch = true;
        }
      }

      if (aiStoppedForBatch || llm.name === 'null' || !budgetOk) {
        summary.aiSkippedCapOrError++;
        summary.queuedForReview++;
        await db.query(
          `INSERT INTO public.vetting_runs (job_id, stage, model, prompt_version, verdict, error)
           VALUES ($1, 'ai', $2, $3, NULL, $4)`,
          [
            job.id,
            llm.model,
            llm.promptVersion,
            llm.name === 'null' ? 'ai_disabled' : 'ai_daily_cap_reached',
          ],
        );
        await db.query(
          `UPDATE public.jobs SET status = 'review' WHERE id = $1 AND status IN ('ingested','vetting')`,
          [job.id],
        );
        await db.query(
          `UPDATE public.job_queue SET status = 'done', locked_at = NULL, locked_by = NULL WHERE id = $1`,
          [task.id],
        );
        continue;
      }

      const raw = job.raw_payload ?? {};
      const descriptionText =
        typeof raw.description_text === 'string'
          ? raw.description_text
          : typeof raw.description === 'string'
            ? raw.description
            : '';
      const locationText =
        typeof raw.location_raw === 'string'
          ? raw.location_raw
          : typeof raw.candidate_required_location === 'string'
            ? raw.candidate_required_location
            : null;
      const salaryText =
        typeof raw.salary === 'string'
          ? raw.salary
          : typeof raw.compensation === 'string'
            ? raw.compensation
            : null;

      const aiInput = buildPublicJobVettingInput({
        title: job.title,
        companyName: job.company_name,
        companyDomain: job.company_domain,
        workType: job.work_type,
        categorySlug: job.category_slug,
        locationText,
        salaryText,
        applyHost: normalizeHost(job.apply_url),
        sourceKind: job.source_kind,
        descriptionText,
      });

      let llmRes;
      try {
        llmRes = await llm.vetJob(aiInput);
      } catch (err) {
        // Provider error or repeated validation error: stop calling AI and leave role in `review`.
        aiStoppedForBatch = true;
        summary.aiSkippedCapOrError++;
        summary.queuedForReview++;
        const msg = err instanceof Error ? err.message : 'ai_error';
        await db.query(
          `INSERT INTO public.vetting_runs (job_id, stage, model, prompt_version, verdict, error)
           VALUES ($1, 'ai', $2, $3, NULL, $4)`,
          [job.id, llm.model, llm.promptVersion, msg.slice(0, 500)],
        );
        await db.query(
          `UPDATE public.jobs SET status = 'review' WHERE id = $1 AND status IN ('ingested','vetting')`,
          [job.id],
        );
        await db.query(
          `UPDATE public.job_queue SET status = 'done', locked_at = NULL, locked_by = NULL WHERE id = $1`,
          [task.id],
        );
        continue;
      }

      summary.aiEvaluated++;

      // Track token usage in ai_usage
      await db.query(
        `UPDATE public.ai_usage
         SET input_tokens = input_tokens + $2,
             output_tokens = output_tokens + $3
         WHERE day = current_date AND provider = $1`,
        [llm.name, llmRes.inputTokens, llmRes.outputTokens],
      );

      // Recompute risk score factoring in AI 'suspicious' (+20)
      const combinedScore = computeRiskScore({
        companyTier: job.company_tier,
        sourceTrust: Number(job.source_trust),
        payOutlierOrUnfoundedCap: stage1.flags.includes('pay_outlier_or_up_to'),
        thinOrCopiedDescription: stage1.flags.includes('thin_or_copied_description'),
        applyDomainDiffers: stage1.flags.includes('apply_domain_differs'),
        emailOnlyApply: stage1.flags.includes('email_only_apply'),
        excessPersonalData: stage1.flags.includes('excess_personal_data'),
        urgencyLanguage: stage1.flags.includes('urgency_language'),
        stalePosting: stage1.flags.includes('stale_posting_45d'),
        aiSuspicious: llmRes.output.verdict === 'suspicious',
        hasHardReject: false,
      });

      const mergedFlags = Array.from(new Set([...combinedScore.flags, ...llmRes.output.flags]));

      await db.query(
        `INSERT INTO public.vetting_runs (
           job_id, stage, model, prompt_version, verdict, confidence, risk_score,
           flags, evidence, output, input_tokens, output_tokens
         ) VALUES ($1, 'ai', $2, $3, $4, $5, $6, $7::text[], $8::jsonb, $9::jsonb, $10, $11)`,
        [
          job.id,
          llmRes.model,
          llmRes.promptVersion,
          llmRes.output.verdict,
          llmRes.output.confidence,
          combinedScore.score,
          mergedFlags,
          JSON.stringify(
            llmRes.output.evidence_quotes.map((q) => ({ rule: 'ai_quote', detail: q })),
          ),
          JSON.stringify(llmRes.output),
          llmRes.inputTokens,
          llmRes.outputTokens,
        ],
      );

      const facts = llmRes.output.facts;
      const existingPayMin = asNullableNumber(job.pay_min);
      const existingPayMax = asNullableNumber(job.pay_max);
      let nextPayMin = existingPayMin ?? facts.pay_min;
      let nextPayMax = existingPayMax ?? facts.pay_max;
      let nextCurrency = job.currency ?? facts.currency;
      let nextPayPeriod = job.pay_period ?? facts.pay_period;
      if ((nextPayMin !== null || nextPayMax !== null) && (!nextCurrency || !nextPayPeriod)) {
        nextPayMin = existingPayMin;
        nextPayMax = existingPayMax;
        nextCurrency = job.currency;
        nextPayPeriod = job.pay_period;
      }
      if (nextPayMin !== null && nextPayMax !== null && nextPayMax < nextPayMin) {
        nextPayMax = nextPayMin;
      }

      const hasExtractedPay =
        existingPayMin === null &&
        existingPayMax === null &&
        (nextPayMin !== null || nextPayMax !== null);

      const safeLocationPolicy =
        facts.location_policy === 'countries' && facts.allowed_countries.length === 0
          ? null
          : facts.location_policy;

      const safeHoursMin = facts.hours_min;
      const safeHoursMax =
        facts.hours_min !== null && facts.hours_max !== null && facts.hours_max < facts.hours_min
          ? facts.hours_min
          : facts.hours_max;

      const calibration = await readCalibrationStatus(db);
      const gate = evaluateAutoApproveGate({
        autoApproveEnabled,
        calibration,
        riskBand: combinedScore.band,
        companyTier: job.company_tier,
        sourceAllowListed: job.source_allow_listed,
        aiVerdict: llmRes.output.verdict,
        aiConfidence: llmRes.output.confidence,
        rulesVerdict: stage1.verdict,
        linkStatus: job.link_status,
        flags: mergedFlags,
        workType: job.work_type,
        payMin: nextPayMin,
        payMax: nextPayMax,
        summary: llmRes.output.summary,
      });

      const nextStatus =
        combinedScore.band === 'high' ? 'rejected' : gate.allowed ? 'approved' : 'review';

      const rejectReason =
        nextStatus === 'rejected'
          ? llmRes.output.flags.includes('non_remote_role')
            ? 'not_remote'
            : llmRes.output.flags.includes('advance_fee_risk')
              ? 'asks_money'
              : llmRes.output.flags.includes('mlm_or_pyramid')
                ? 'guaranteed_income_or_mlm'
                : 'low_quality'
          : null;

      await db.query(
        `UPDATE public.jobs
         SET summary = $2::text,
             ai_verdict = $3::text,
             ai_confidence = $4::numeric,
             risk_score = $5::smallint,
             risk_band = $6::text,
             risk_flags = $7::text[],
             skills = CASE WHEN cardinality(skills) = 0 AND cardinality($8::text[]) > 0 THEN $8::text[] ELSE skills END,
             seniority = COALESCE(seniority, $9::text),
             hours_min = COALESCE(hours_min, $10::smallint),
             hours_max = COALESCE(hours_max, $11::smallint),
             location_policy = CASE WHEN location_policy = 'unknown' AND $12::text IS NOT NULL THEN $12::text ELSE location_policy END,
             allowed_countries = CASE WHEN cardinality(allowed_countries) = 0 AND cardinality($13::text[]) > 0 THEN $13::text[] ELSE allowed_countries END,
             allowed_regions = CASE WHEN cardinality(allowed_regions) = 0 AND cardinality($14::text[]) > 0 THEN $14::text[] ELSE allowed_regions END,
             pay_min = CASE WHEN $19::boolean THEN $15::numeric ELSE pay_min END,
             pay_max = CASE WHEN $19::boolean THEN $16::numeric ELSE pay_max END,
             currency = CASE WHEN $19::boolean THEN $17::text ELSE currency END,
             pay_period = CASE WHEN $19::boolean THEN $18::text ELSE pay_period END,
             pay_source = CASE WHEN $19::boolean THEN 'posting' ELSE pay_source END,
             status = $20::text,
             reject_reason = COALESCE($21::text, reject_reason),
             auto_approved = $22::boolean,
             approved_at = CASE WHEN $22::boolean THEN now() ELSE approved_at END,
             approved_by = CASE WHEN $22::boolean THEN 'system' ELSE approved_by END
         WHERE id = $1`,
        [
          job.id,
          llmRes.output.summary,
          llmRes.output.verdict,
          llmRes.output.confidence,
          combinedScore.score,
          combinedScore.band,
          mergedFlags,
          facts.skills,
          facts.seniority,
          safeHoursMin,
          safeHoursMax,
          safeLocationPolicy,
          facts.allowed_countries,
          facts.allowed_regions,
          nextPayMin,
          nextPayMax,
          nextCurrency,
          nextPayPeriod,
          hasExtractedPay,
          nextStatus,
          rejectReason,
          nextStatus === 'approved',
        ],
      );

      if (nextStatus === 'approved') {
        summary.autoApproved++;
        await db.query(
          `INSERT INTO public.review_actions (job_id, actor, action, note, ai_verdict)
           VALUES ($1, 'system', 'auto_approve', 'Calibration gate and low-risk criteria satisfied', $2)`,
          [job.id, llmRes.output.verdict],
        );
      } else if (nextStatus === 'rejected') {
        summary.rejectedAfterAi++;
        await db.query(
          `INSERT INTO public.review_actions (job_id, actor, action, reason_code, note, ai_verdict)
           VALUES ($1, 'system', 'auto_reject', $2, 'Auto-rejected after AI risk evaluation', $3)`,
          [job.id, rejectReason, llmRes.output.verdict],
        );
      } else {
        summary.queuedForReview++;
      }

      await db.query(
        `UPDATE public.job_queue SET status = 'done', locked_at = NULL, locked_by = NULL WHERE id = $1`,
        [task.id],
      );
    } catch (err) {
      summary.failedTasks++;
      const message = err instanceof Error ? err.message : 'Unexpected vet error';
      await db.query(`SELECT public.fail_task($1, $2)`, [task.id, message]);
    }
  }

  return summary;
}

async function main() {
  const targetArg = process.argv.includes('--main')
    ? 'main'
    : process.argv.includes('--target') &&
        process.argv[process.argv.indexOf('--target') + 1] === 'main'
      ? 'main'
      : undefined;

  const actionsEnv = validateActionsEnv(process.env);
  const handle = await workerDb({ target: targetArg, statementTimeoutMs: 30_000 });
  try {
    const llmClient: LLMClient = actionsEnv.GEMINI_API_KEY
      ? new GeminiClient({
          apiKey: actionsEnv.GEMINI_API_KEY,
          model: actionsEnv.AI_MODEL,
          rateLimiter: new TokenBucketRateLimiter(15, { minSpacingMs: 4100 }),
        })
      : new NullClient();

    const summary = await runVetBatch(handle.pool, {
      limit: 50,
      aiDailyCap: actionsEnv.AI_DAILY_CAP,
      autoApproveEnabled: actionsEnv.AUTO_APPROVE_ENABLED === 'true',
      llmClient,
    });

    console.log(
      `Vet batch complete target=${handle.target}: claimed=${summary.claimed} rulesRejected=${summary.rejectedByRules} aiEvaluated=${summary.aiEvaluated} skippedOrCap=${summary.aiSkippedCapOrError} review=${summary.queuedForReview} autoApproved=${summary.autoApproved} aiRejected=${summary.rejectedAfterAi} failed=${summary.failedTasks}`,
    );
  } finally {
    await handle.close();
  }
}

const isMain =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : 'vet worker failed');
    process.exit(1);
  });
}
