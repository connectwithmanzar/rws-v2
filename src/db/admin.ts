import type { Pool } from '@neondatabase/serverless';
import {
  evaluateRules,
  type BlocklistEntry,
  type RulesEvaluationResult,
} from '../../scripts/vet/rules';
import { computeRiskScore, type CompanyTier } from '../../scripts/vet/score';
import { AppError, mapDbError } from '../lib/errors';
import {
  AdminSnapshotSchema,
  CalibrationReportSchema,
  type AdminJobActionInput,
  type AdminJobItem,
  type AdminReferralItem,
  type AdminReportItem,
  type AdminSnapshot,
  type AdminSourceItem,
  type AdminAuditItem,
  type CalibrationDisagreementItem,
  type CalibrationReport,
  type ManualAddInput,
  type ResolveReportInput,
  type UpdateReferralInput,
  type UpdateSourceInput,
} from '../schemas/admin';
import type { CalibrationStatus } from '../lib/vet/auto-approve';
import { isCalibrationMet } from '../lib/vet/auto-approve';
import type { LocationPolicy, PayPeriod, RejectReason, WorkType } from '../schemas/jobs';

export interface AdminQueryResult<TRow = Record<string, unknown>> {
  rows: TRow[];
}

export interface AdminSqlClient {
  query<TRow extends Record<string, unknown> = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ): Promise<AdminQueryResult<TRow>>;
}

export interface AdminSqlExecutor extends AdminSqlClient {
  transaction<T>(fn: (tx: AdminSqlClient) => Promise<T>): Promise<T>;
}

export function createPoolAdminExecutor(pool: Pool): AdminSqlExecutor {
  return {
    async query<TRow extends Record<string, unknown> = Record<string, unknown>>(
      text: string,
      params?: unknown[],
    ): Promise<AdminQueryResult<TRow>> {
      const res = await pool.query<TRow>(text, params);
      return { rows: res.rows };
    },
    async transaction<T>(fn: (tx: AdminSqlClient) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const txClient: AdminSqlClient = {
          async query<TRow extends Record<string, unknown> = Record<string, unknown>>(
            text: string,
            params?: unknown[],
          ): Promise<AdminQueryResult<TRow>> {
            const res = await client.query<TRow>(text, params);
            return { rows: res.rows };
          },
        };
        const out = await fn(txClient);
        await client.query('COMMIT');
        return out;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
  };
}

export function computeAiAgreed(
  aiVerdict: string | null,
  action: 'approve' | 'reject' | 'spot_check_ok' | 'spot_check_fail' | 'edit' | 'rescue',
): boolean | null {
  if (!aiVerdict) return null;
  switch (action) {
    case 'approve':
    case 'spot_check_ok':
      if (aiVerdict === 'legit') return true;
      if (aiVerdict === 'suspicious') return false;
      return null;
    case 'reject':
    case 'spot_check_fail':
      if (aiVerdict === 'suspicious') return true;
      if (aiVerdict === 'legit') return false;
      return null;
    case 'edit':
    case 'rescue':
      return null;
    default: {
      const _exhaustive: never = action;
      return _exhaustive;
    }
  }
}

function slugifyText(input: string, maxLen = 80): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen)
    .replace(/-+$/g, '');
  return base || 'item';
}

function mapJobRow(row: Record<string, unknown>): AdminJobItem {
  const evidenceRaw = Array.isArray(row.company_evidence) ? row.company_evidence : [];
  const companyEvidence = evidenceRaw
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map((item) => ({
      kind: typeof item.kind === 'string' ? item.kind : 'check',
      url: typeof item.url === 'string' ? item.url : undefined,
      checked_at: typeof item.checked_at === 'string' ? item.checked_at : '',
      note: typeof item.note === 'string' ? item.note : undefined,
    }));

  const aiOutput =
    typeof row.ai_output === 'object' && row.ai_output !== null
      ? (row.ai_output as Record<string, unknown>)
      : null;

  const evidenceQuotes = Array.isArray(aiOutput?.evidence_quotes)
    ? aiOutput.evidence_quotes.filter((q): q is string => typeof q === 'string')
    : [];

  return {
    id: String(row.id),
    title: String(row.title),
    slug: String(row.slug),
    summary: row.summary === null ? null : String(row.summary),
    workType: row.work_type as WorkType,
    seniority: row.seniority ? (String(row.seniority) as AdminJobItem['seniority']) : null,
    categorySlug: row.category_slug ? String(row.category_slug) : null,
    categoryName: row.category_name ? String(row.category_name) : null,
    skills: Array.isArray(row.skills) ? row.skills.map(String) : [],
    hoursMin: row.hours_min === null || row.hours_min === undefined ? null : Number(row.hours_min),
    hoursMax: row.hours_max === null || row.hours_max === undefined ? null : Number(row.hours_max),
    locationPolicy: String(row.location_policy) as LocationPolicy,
    allowedCountries: Array.isArray(row.allowed_countries) ? row.allowed_countries.map(String) : [],
    allowedRegions: Array.isArray(row.allowed_regions) ? row.allowed_regions.map(String) : [],
    payMin: row.pay_min === null || row.pay_min === undefined ? null : Number(row.pay_min),
    payMax: row.pay_max === null || row.pay_max === undefined ? null : Number(row.pay_max),
    currency: row.currency ? String(row.currency) : null,
    payPeriod: row.pay_period ? (String(row.pay_period) as PayPeriod) : null,
    paySource: row.pay_source ? (String(row.pay_source) as AdminJobItem['paySource']) : null,
    applyUrl: String(row.apply_url),
    sourceUrl: String(row.source_url),
    linkStatus: String(row.link_status) as AdminJobItem['linkStatus'],
    status: String(row.status),
    rejectReason: row.reject_reason ? (String(row.reject_reason) as RejectReason) : null,
    riskScore:
      row.risk_score === null || row.risk_score === undefined ? null : Number(row.risk_score),
    riskBand: row.risk_band ? (String(row.risk_band) as AdminJobItem['riskBand']) : null,
    riskFlags: Array.isArray(row.risk_flags) ? row.risk_flags.map(String) : [],
    aiVerdict: row.ai_verdict ? (String(row.ai_verdict) as AdminJobItem['aiVerdict']) : null,
    aiConfidence:
      row.ai_confidence === null || row.ai_confidence === undefined
        ? null
        : Number(row.ai_confidence),
    aiFlags: Array.isArray(row.ai_flags) ? row.ai_flags.map(String) : [],
    evidenceQuotes,
    rulesFlags: Array.isArray(row.rules_flags) ? row.rules_flags.map(String) : [],
    autoApproved: Boolean(row.auto_approved),
    approvedAt: row.approved_at ? String(row.approved_at) : null,
    postedAt: row.posted_at ? String(row.posted_at) : null,
    createdAt: row.created_at ? String(row.created_at) : null,
    companyId: String(row.company_id),
    companyName: String(row.company_name),
    companyDomain: row.company_domain ? String(row.company_domain) : null,
    companyTier: String(row.company_tier) as CompanyTier,
    companyEvidence,
    sourceId: String(row.source_id),
    sourceName: String(row.source_name),
    sourceKind: String(row.source_kind) as AdminJobItem['sourceKind'],
  };
}

const ADMIN_JOB_SELECT = `
  SELECT j.id, j.title, j.slug, j.summary, j.work_type, j.seniority,
         cat.slug AS category_slug, cat.name AS category_name,
         j.skills, j.hours_min, j.hours_max, j.location_policy,
         j.allowed_countries, j.allowed_regions,
         j.pay_min, j.pay_max, j.currency, j.pay_period, j.pay_source,
         j.apply_url, j.source_url, j.link_status, j.status, j.reject_reason,
         j.risk_score, j.risk_band, j.risk_flags,
         j.ai_verdict, j.ai_confidence, j.auto_approved, j.approved_at, j.posted_at, j.created_at,
         c.id AS company_id, c.name AS company_name, c.domain AS company_domain,
         c.verification_tier AS company_tier, c.evidence AS company_evidence,
         s.id AS source_id, s.name AS source_name, s.kind AS source_kind,
         ai_vr.flags AS ai_flags, ai_vr.output AS ai_output,
         rules_vr.flags AS rules_flags
  FROM public.jobs j
  JOIN public.companies c ON c.id = j.company_id
  JOIN public.sources s ON s.id = j.source_id
  LEFT JOIN public.categories cat ON cat.id = j.category_id
  LEFT JOIN LATERAL (
    SELECT vr.flags, vr.output
    FROM public.vetting_runs vr
    WHERE vr.job_id = j.id AND vr.stage = 'ai'
    ORDER BY vr.created_at DESC
    LIMIT 1
  ) ai_vr ON true
  LEFT JOIN LATERAL (
    SELECT vr.flags
    FROM public.vetting_runs vr
    WHERE vr.job_id = j.id AND vr.stage = 'rules'
    ORDER BY vr.created_at DESC
    LIMIT 1
  ) rules_vr ON true
`;

export async function fetchCalibrationStatus(client: AdminSqlClient): Promise<CalibrationStatus> {
  const res = await client.query<{
    decisions: string | number;
    agreement: string | number | null;
    human_approvals: string | number;
  }>('SELECT decisions, agreement, human_approvals FROM public.calibration_status LIMIT 1');
  const row = res.rows[0] ?? { decisions: 0, agreement: null, human_approvals: 0 };
  return {
    decisions: Number(row.decisions ?? 0),
    agreement: row.agreement === null || row.agreement === undefined ? null : Number(row.agreement),
    humanApprovals: Number(row.human_approvals ?? 0),
  };
}

export async function fetchAdminSnapshot(
  exec: AdminSqlExecutor,
  autoApproveEnabled: boolean,
): Promise<AdminSnapshot> {
  try {
    const [
      calibration,
      queueRes,
      spotRes,
      rejectedRes,
      reportsRes,
      sourcesRes,
      referralsRes,
      auditRes,
      categoriesRes,
      deadLetterRes,
    ] = await Promise.all([
      fetchCalibrationStatus(exec),
      exec.query(
        `${ADMIN_JOB_SELECT}
         WHERE j.status IN ('review', 'under_review') AND j.deleted_at IS NULL
         ORDER BY j.risk_score DESC NULLS LAST, j.created_at ASC
         LIMIT 100`,
      ),
      exec.query(
        `WITH pool AS (
           ${ADMIN_JOB_SELECT}
           WHERE j.auto_approved = true
             AND j.status = 'approved'
             AND j.approved_at >= now() - interval '7 days'
             AND j.deleted_at IS NULL
             AND NOT EXISTS (
               SELECT 1 FROM public.review_actions ra
               WHERE ra.job_id = j.id AND ra.action IN ('spot_check_ok', 'spot_check_fail')
             )
         ),
         numbered AS (
           SELECT *, row_number() OVER (ORDER BY random()) AS rn, count(*) OVER () AS total_n
           FROM pool
         )
         SELECT * FROM numbered
         WHERE rn <= GREATEST(1, CEIL(total_n * 0.10))
         ORDER BY rn`,
      ),
      exec.query(
        `${ADMIN_JOB_SELECT}
         WHERE j.status = 'rejected' AND j.deleted_at IS NULL
         ORDER BY j.updated_at DESC
         LIMIT 100`,
      ),
      exec.query(
        `SELECT r.id, r.job_id, j.title AS job_title, c.name AS company_name, j.status AS job_status,
                j.source_url, r.reason, r.details, r.status, j.report_count, r.created_at
         FROM public.job_reports r
         JOIN public.jobs j ON j.id = r.job_id
         JOIN public.companies c ON c.id = j.company_id
         WHERE r.status = 'open' AND j.deleted_at IS NULL
         ORDER BY r.created_at ASC
         LIMIT 100`,
      ),
      exec.query(
        `SELECT id, name, kind, board_token, terms_url, terms_checked_at, terms_notes,
                license_mode, trust, allow_listed, enabled, last_fetched_at, last_error
         FROM public.sources
         WHERE deleted_at IS NULL
         ORDER BY kind ASC, name ASC`,
      ),
      exec.query(
        `SELECT rp.id, rp.slug, rp.name, c.name AS company_name, rp.program_kind, rp.hires_for,
                rp.payout_text, rp.who_can_refer, rp.geography, rp.program_url, rp.terms_url,
                rp.notes, rp.membership_required, rp.public_posting_allowed, rp.affiliate_url,
                rp.verified_on, rp.needs_recheck, rp.terms_checked_at, rp.status,
                (
                  SELECT count(*)::int
                  FROM public.click_events ce
                  WHERE ce.referral_program_id = rp.id
                    AND ce.kind = 'referral_out'
                ) AS click_count
         FROM public.referral_programs rp
         JOIN public.companies c ON c.id = rp.company_id
         WHERE rp.deleted_at IS NULL
         ORDER BY rp.program_kind ASC, rp.name ASC`,
      ),
      exec.query(
        `SELECT a.id, a.actor, a.action, a.entity_type, a.entity_id, a.before, a.after, a.created_at,
                ra.ai_verdict, ra.ai_agreed
         FROM public.admin_audit a
         LEFT JOIN LATERAL (
           SELECT r.ai_verdict, r.ai_agreed
           FROM public.review_actions r
           WHERE a.entity_type = 'job'
             AND r.job_id::text = a.entity_id
             AND r.actor = a.actor
           ORDER BY abs(extract(epoch FROM (r.created_at - a.created_at))) ASC
           LIMIT 1
         ) ra ON true
         ORDER BY a.id DESC
         LIMIT 60`,
      ),
      exec.query(
        `SELECT slug, name FROM public.categories WHERE deleted_at IS NULL ORDER BY sort_order ASC, name ASC`,
      ),
      exec.query<{ dead_count: number | string }>(
        `SELECT count(*)::int AS dead_count
         FROM public.job_queue
         WHERE status = 'dead' OR (attempts >= max_attempts AND status <> 'done')`,
      ),
    ]);

    const queue = queueRes.rows.map(mapJobRow);
    const spotCheck = spotRes.rows.map(mapJobRow);
    const rejected = rejectedRes.rows.map(mapJobRow);

    const reports: AdminReportItem[] = reportsRes.rows.map((r) => ({
      id: String(r.id),
      jobId: String(r.job_id),
      jobTitle: String(r.job_title),
      companyName: String(r.company_name),
      jobStatus: String(r.job_status),
      sourceUrl: String(r.source_url),
      reason: String(r.reason) as AdminReportItem['reason'],
      details: r.details ? String(r.details) : null,
      status: String(r.status) as AdminReportItem['status'],
      reportCount: Number(r.report_count ?? 0),
      createdAt: r.created_at ? String(r.created_at) : null,
    }));

    const sources: AdminSourceItem[] = sourcesRes.rows.map((s) => ({
      id: String(s.id),
      name: String(s.name),
      kind: String(s.kind) as AdminSourceItem['kind'],
      boardToken: s.board_token ? String(s.board_token) : null,
      termsUrl: s.terms_url ? String(s.terms_url) : null,
      termsCheckedAt: s.terms_checked_at ? String(s.terms_checked_at) : null,
      termsNotes: s.terms_notes ? String(s.terms_notes) : null,
      licenseMode: String(s.license_mode) as AdminSourceItem['licenseMode'],
      trust: Number(s.trust ?? 2),
      allowListed: Boolean(s.allow_listed),
      enabled: Boolean(s.enabled),
      lastFetchedAt: s.last_fetched_at ? String(s.last_fetched_at) : null,
      lastError: s.last_error ? String(s.last_error) : null,
    }));

    const referrals: AdminReferralItem[] = referralsRes.rows.map((rp) => ({
      id: String(rp.id),
      slug: String(rp.slug),
      name: String(rp.name),
      companyName: String(rp.company_name),
      programKind: String(rp.program_kind) as AdminReferralItem['programKind'],
      hiresFor: rp.hires_for ? String(rp.hires_for) : null,
      payoutText: String(rp.payout_text),
      whoCanRefer: rp.who_can_refer ? String(rp.who_can_refer) : null,
      geography: rp.geography ? String(rp.geography) : null,
      programUrl: String(rp.program_url),
      termsUrl: rp.terms_url ? String(rp.terms_url) : null,
      notes: rp.notes ? String(rp.notes) : null,
      membershipRequired:
        rp.membership_required === null || rp.membership_required === undefined
          ? null
          : Boolean(rp.membership_required),
      publicPostingAllowed:
        rp.public_posting_allowed === null || rp.public_posting_allowed === undefined
          ? null
          : Boolean(rp.public_posting_allowed),
      affiliateUrl: rp.affiliate_url ? String(rp.affiliate_url) : null,
      verifiedOn: String(rp.verified_on),
      needsRecheck: Boolean(rp.needs_recheck),
      termsCheckedAt: rp.terms_checked_at ? String(rp.terms_checked_at) : null,
      status: String(rp.status) as AdminReferralItem['status'],
      clickCount: typeof rp.click_count === 'number' ? rp.click_count : Number(rp.click_count ?? 0),
    }));

    const audit: AdminAuditItem[] = auditRes.rows.map((a) => ({
      id: Number(a.id),
      actor: String(a.actor),
      action: String(a.action),
      entityType: String(a.entity_type),
      entityId: a.entity_id ? String(a.entity_id) : null,
      before: a.before ?? null,
      after: a.after ?? null,
      createdAt: String(a.created_at),
      aiVerdict: a.ai_verdict ? String(a.ai_verdict) : null,
      aiAgreed:
        a.ai_agreed === null || a.ai_agreed === undefined ? null : Boolean(a.ai_agreed),
    }));

    const categories = categoriesRes.rows.map((c) => ({
      slug: String(c.slug),
      name: String(c.name),
    }));
    const deadLetterCount = Number(deadLetterRes.rows[0]?.dead_count ?? 0);

    return AdminSnapshotSchema.parse({
      queue,
      spotCheck,
      rejected,
      reports,
      sources,
      referrals,
      audit,
      categories,
      calibration,
      autoApproveEnabled,
      calibrationMet: isCalibrationMet(calibration).met,
      usingPreviewMockDb: false,
      deadLetterCount,
    });
  } catch (err) {
    throw mapDbError(err);
  }
}

export async function fetchCalibrationReport(
  exec: AdminSqlExecutor,
  autoApproveEnabled: boolean,
): Promise<CalibrationReport> {
  try {
    const [calibration, rowsRes] = await Promise.all([
      fetchCalibrationStatus(exec),
      exec.query<{
        review_action_id: string;
        job_id: string;
        job_title: string;
        job_slug: string;
        company_name: string;
        source_url: string;
        apply_url: string;
        human_action: string;
        reason_code: string | null;
        note: string | null;
        ai_verdict: string | null;
        ai_confidence: string | number | null;
        risk_score: number | null;
        actor: string;
        created_at: string;
      }>(
        `SELECT ra.id AS review_action_id,
                ra.job_id,
                j.title AS job_title,
                j.slug AS job_slug,
                c.name AS company_name,
                j.source_url,
                j.apply_url,
                ra.action AS human_action,
                ra.reason_code,
                ra.note,
                ra.ai_verdict,
                j.ai_confidence,
                j.risk_score,
                ra.actor,
                ra.created_at
         FROM public.review_actions ra
         JOIN public.jobs j ON j.id = ra.job_id
         JOIN public.companies c ON c.id = j.company_id
         WHERE ra.actor <> 'system'
           AND ra.ai_agreed = false
           AND ra.action IN ('approve', 'reject', 'spot_check_ok', 'spot_check_fail')
         ORDER BY ra.created_at DESC
         LIMIT 50`,
      ),
    ]);

    const gate = isCalibrationMet(calibration);
    const blockingReasons = [
      ...(autoApproveEnabled ? [] : ['AUTO_APPROVE_ENABLED is false']),
      ...gate.reasons,
    ];

    const disagreements: CalibrationDisagreementItem[] = rowsRes.rows.map((r) => ({
      reviewActionId: String(r.review_action_id),
      jobId: String(r.job_id),
      jobTitle: String(r.job_title),
      jobSlug: String(r.job_slug),
      companyName: String(r.company_name),
      sourceUrl: String(r.source_url),
      applyUrl: String(r.apply_url),
      humanAction: r.human_action as CalibrationDisagreementItem['humanAction'],
      reasonCode: r.reason_code ? String(r.reason_code) : null,
      note: r.note ? String(r.note) : null,
      aiVerdict: r.ai_verdict ? (String(r.ai_verdict) as CalibrationDisagreementItem['aiVerdict']) : null,
      aiConfidence:
        r.ai_confidence === null || r.ai_confidence === undefined ? null : Number(r.ai_confidence),
      riskScore: r.risk_score === null || r.risk_score === undefined ? null : Number(r.risk_score),
      actor: String(r.actor),
      createdAt: String(r.created_at),
    }));

    return CalibrationReportSchema.parse({
      calibration,
      autoApproveEnabled,
      calibrationMet: gate.met,
      blockingReasons,
      disagreements,
      usingPreviewMockDb: false,
    });
  } catch (err) {
    throw mapDbError(err);
  }
}

export async function applyJobActionTx(
  exec: AdminSqlExecutor,
  jobId: string,
  actor: string,
  input: AdminJobActionInput,
  requestId?: string,
): Promise<{ status: string; rejectReason: string | null }> {
  try {
    return await exec.transaction(async (tx) => {
      const res = await tx.query<{
        id: string;
        title: string;
        summary: string | null;
        work_type: WorkType;
        seniority: string | null;
        category_id: string | null;
        skills: string[];
        hours_min: number | null;
        hours_max: number | null;
        location_policy: LocationPolicy;
        allowed_countries: string[];
        allowed_regions: string[];
        pay_min: string | number | null;
        pay_max: string | number | null;
        currency: string | null;
        pay_period: PayPeriod | null;
        pay_source: string | null;
        status: string;
        reject_reason: string | null;
        ai_verdict: string | null;
      }>(
        `SELECT id, title, summary, work_type, seniority, category_id, skills,
                hours_min, hours_max, location_policy, allowed_countries, allowed_regions,
                pay_min, pay_max, currency, pay_period, pay_source,
                status, reject_reason, ai_verdict
         FROM public.jobs
         WHERE id = $1::uuid AND deleted_at IS NULL
         FOR UPDATE`,
        [jobId],
      );

      const current = res.rows[0];
      if (!current) {
        throw new AppError('NOT_FOUND', 'Role not found.');
      }

      const beforeSnapshot = {
        status: current.status,
        rejectReason: current.reject_reason,
        title: current.title,
        summary: current.summary,
        workType: current.work_type,
        payMin: current.pay_min !== null ? Number(current.pay_min) : null,
        payMax: current.pay_max !== null ? Number(current.pay_max) : null,
        currency: current.currency,
        payPeriod: current.pay_period,
      };

      const edits =
        input.action === 'approve' || input.action === 'edit' ? input.edits : undefined;

      let nextCategoryId = current.category_id;
      if (edits?.categorySlug !== undefined) {
        if (edits.categorySlug === null) {
          nextCategoryId = null;
        } else {
          const catRes = await tx.query<{ id: string }>(
            `SELECT id FROM public.categories WHERE slug = $1::text AND deleted_at IS NULL LIMIT 1`,
            [edits.categorySlug],
          );
          if (!catRes.rows[0]) {
            throw new AppError('INVALID_INPUT', 'Selected category does not exist.');
          }
          nextCategoryId = catRes.rows[0].id;
        }
      }

      const nextTitle = edits?.title ?? current.title;
      const nextSummary = edits?.summary !== undefined ? edits.summary : current.summary;
      const nextWorkType = edits?.workType ?? current.work_type;
      const nextSeniority = edits?.seniority !== undefined ? edits.seniority : current.seniority;
      const nextSkills = edits?.skills ?? current.skills;
      const nextHoursMin = edits?.hoursMin !== undefined ? edits.hoursMin : current.hours_min;
      const nextHoursMax = edits?.hoursMax !== undefined ? edits.hoursMax : current.hours_max;
      const nextLocationPolicy = edits?.locationPolicy ?? current.location_policy;
      const nextCountries = edits?.allowedCountries ?? current.allowed_countries;
      const nextRegions = edits?.allowedRegions ?? current.allowed_regions;
      const nextPayMin =
        edits?.payMin !== undefined
          ? edits.payMin
          : current.pay_min !== null
            ? Number(current.pay_min)
            : null;
      const nextPayMax =
        edits?.payMax !== undefined
          ? edits.payMax
          : current.pay_max !== null
            ? Number(current.pay_max)
            : null;
      const nextCurrency = edits?.currency !== undefined ? edits.currency : current.currency;
      const nextPayPeriod = edits?.payPeriod !== undefined ? edits.payPeriod : current.pay_period;
      const nextPaySource =
        edits?.paySource !== undefined
          ? edits.paySource
          : edits && (edits.payMin !== undefined || edits.payMax !== undefined)
            ? 'manual'
            : current.pay_source;

      if (nextPayMin !== null && nextPayMax !== null && nextPayMax < nextPayMin) {
        throw new AppError('INVALID_INPUT', 'Maximum pay must be greater than or equal to minimum pay.');
      }
      if ((nextPayMin !== null || nextPayMax !== null) && (!nextCurrency || !nextPayPeriod)) {
        throw new AppError('INVALID_INPUT', 'Currency and pay period are required when pay is set.');
      }
      if (nextHoursMin !== null && nextHoursMax !== null && nextHoursMax < nextHoursMin) {
        throw new AppError('INVALID_INPUT', 'Maximum hours must be at least minimum hours.');
      }
      if (nextLocationPolicy === 'countries' && nextCountries.length === 0) {
        throw new AppError(
          'INVALID_INPUT',
          'At least one allowed country code is required when location policy is countries.',
        );
      }

      let nextStatus = current.status;
      let nextRejectReason = current.reject_reason;
      let auditAction: string;
      let reviewAction:
        | 'approve'
        | 'edit'
        | 'reject'
        | 'rescue'
        | 'spot_check_ok'
        | 'spot_check_fail';
      let reasonCode: string | null = null;

      switch (input.action) {
        case 'approve': {
          if (nextWorkType !== 'full_time' && nextPayMin === null && nextPayMax === null) {
            throw new AppError(
              'INVALID_INPUT',
              'Non-full-time roles require a stated pay range before approval. Edit pay first (press E).',
            );
          }
          if (!nextSummary || nextSummary.trim().length < 10) {
            throw new AppError(
              'INVALID_INPUT',
              'A short original summary is required before approval. Edit summary first (press E).',
            );
          }
          nextStatus = 'approved';
          nextRejectReason = null;
          reviewAction = 'approve';
          auditAction = 'job_approve';
          break;
        }
        case 'edit': {
          reviewAction = 'edit';
          auditAction = 'job_edit';
          break;
        }
        case 'reject': {
          nextStatus = 'rejected';
          nextRejectReason = input.reasonCode;
          reasonCode = input.reasonCode;
          reviewAction = 'reject';
          auditAction = 'job_reject';
          break;
        }
        case 'rescue': {
          if (current.status !== 'rejected') {
            throw new AppError('CONFLICT', 'Only rejected roles can be rescued back to the queue.');
          }
          nextStatus = 'review';
          nextRejectReason = null;
          reviewAction = 'rescue';
          auditAction = 'job_rescue';
          break;
        }
        case 'spot_check_ok': {
          if (current.status !== 'approved') {
            throw new AppError('CONFLICT', 'Only approved roles can pass spot-check.');
          }
          reviewAction = 'spot_check_ok';
          auditAction = 'spot_check_ok';
          break;
        }
        case 'spot_check_fail': {
          nextStatus = 'rejected';
          nextRejectReason = input.reasonCode;
          reasonCode = input.reasonCode;
          reviewAction = 'spot_check_fail';
          auditAction = 'spot_check_fail';
          break;
        }
        default: {
          const _exhaustive: never = input;
          return _exhaustive;
        }
      }

      if (input.action === 'approve') {
        await tx.query(
          `UPDATE public.jobs
           SET title = $2::text,
               summary = $3::text,
               work_type = $4::text,
               seniority = $5::text,
               category_id = $6::uuid,
               skills = $7::text[],
               hours_min = $8::smallint,
               hours_max = $9::smallint,
               location_policy = $10::text,
               allowed_countries = $11::text[],
               allowed_regions = $12::text[],
               pay_min = $13::numeric,
               pay_max = $14::numeric,
               currency = $15::text,
               pay_period = $16::text,
               pay_source = $17::text,
               status = 'approved',
               reject_reason = NULL,
               auto_approved = false,
               approved_at = now(),
               approved_by = $18::text
           WHERE id = $1::uuid`,
          [
            jobId,
            nextTitle,
            nextSummary,
            nextWorkType,
            nextSeniority,
            nextCategoryId,
            nextSkills,
            nextHoursMin,
            nextHoursMax,
            nextLocationPolicy,
            nextCountries,
            nextRegions,
            nextPayMin,
            nextPayMax,
            nextCurrency,
            nextPayPeriod,
            nextPaySource,
            actor,
          ],
        );
      } else if (input.action === 'edit') {
        await tx.query(
          `UPDATE public.jobs
           SET title = $2::text,
               summary = $3::text,
               work_type = $4::text,
               seniority = $5::text,
               category_id = $6::uuid,
               skills = $7::text[],
               hours_min = $8::smallint,
               hours_max = $9::smallint,
               location_policy = $10::text,
               allowed_countries = $11::text[],
               allowed_regions = $12::text[],
               pay_min = $13::numeric,
               pay_max = $14::numeric,
               currency = $15::text,
               pay_period = $16::text,
               pay_source = $17::text
           WHERE id = $1::uuid`,
          [
            jobId,
            nextTitle,
            nextSummary,
            nextWorkType,
            nextSeniority,
            nextCategoryId,
            nextSkills,
            nextHoursMin,
            nextHoursMax,
            nextLocationPolicy,
            nextCountries,
            nextRegions,
            nextPayMin,
            nextPayMax,
            nextCurrency,
            nextPayPeriod,
            nextPaySource,
          ],
        );
      } else if (
        input.action === 'reject' ||
        input.action === 'rescue' ||
        input.action === 'spot_check_fail'
      ) {
        await tx.query(
          `UPDATE public.jobs
           SET status = $2::text,
               reject_reason = $3::text
           WHERE id = $1::uuid`,
          [jobId, nextStatus, nextRejectReason],
        );
      }

      const aiAgreed = computeAiAgreed(current.ai_verdict, reviewAction);
      const afterSnapshot = {
        status: nextStatus,
        rejectReason: nextRejectReason,
        title: nextTitle,
        summary: nextSummary,
        workType: nextWorkType,
        payMin: nextPayMin,
        payMax: nextPayMax,
        currency: nextCurrency,
        payPeriod: nextPayPeriod,
      };

      await tx.query(
        `INSERT INTO public.review_actions (job_id, actor, action, reason_code, note, ai_verdict, ai_agreed, changes)
         VALUES ($1::uuid, $2::text, $3::text, $4::text, $5::text, $6::text, $7::boolean, $8::jsonb)`,
        [
          jobId,
          actor,
          reviewAction,
          reasonCode,
          input.note ?? null,
          current.ai_verdict,
          aiAgreed,
          edits ? JSON.stringify(edits) : null,
        ],
      );

      await tx.query(
        `INSERT INTO public.admin_audit (actor, action, entity_type, entity_id, before, after, request_id)
         VALUES ($1::text, $2::text, 'job', $3::text, $4::jsonb, $5::jsonb, $6::text)`,
        [
          actor,
          auditAction,
          jobId,
          JSON.stringify(beforeSnapshot),
          JSON.stringify(afterSnapshot),
          requestId ?? null,
        ],
      );

      return { status: nextStatus, rejectReason: nextRejectReason };
    });
  } catch (err) {
    throw mapDbError(err);
  }
}

export async function manualAddJobTx(
  exec: AdminSqlExecutor,
  actor: string,
  input: ManualAddInput,
  requestId?: string,
): Promise<{ id: string; slug: string; rules: RulesEvaluationResult }> {
  try {
    return await exec.transaction(async (tx) => {
      const blockRes = await tx.query<BlocklistEntry & Record<string, unknown>>(
        `SELECT kind, value, reason FROM public.blocklist WHERE deleted_at IS NULL`,
      );

      const companyTier: CompanyTier = input.companyDomain ? 'B' : 'unverified';
      const rules = evaluateRules({
        title: input.title,
        companyName: input.companyName,
        companyDomain: input.companyDomain ?? null,
        companyTier,
        companyEvidenceCount: input.companyDomain ? 1 : 0,
        domainResolvable: input.companyDomain !== null && input.companyDomain !== undefined,
        domainAgeDays: input.companyDomain ? 365 : null,
        descriptionText: input.summary,
        workType: input.workType,
        categorySlug: input.categorySlug ?? null,
        applyUrl: input.applyUrl,
        sourceUrl: input.sourceUrl ?? input.applyUrl,
        sourceKind: 'manual',
        sourceTrust: 4,
        payMin: input.payMin ?? null,
        payMax: input.payMax ?? null,
        currency: input.currency ?? null,
        payPeriod: input.payPeriod ?? null,
        salaryText:
          input.payMin || input.payMax
            ? `${input.currency ?? 'USD'} ${input.payMin ?? ''}-${input.payMax ?? ''} / ${input.payPeriod ?? 'year'}`
            : null,
        postedAt: new Date(),
        linkStatus: 'unchecked',
        blocklist: blockRes.rows,
        duplicateAcrossCompanies: false,
      });

      const scoreBreakdown = computeRiskScore({
        companyTier,
        sourceTrust: 4,
        payOutlierOrUnfoundedCap: false,
        thinOrCopiedDescription: false,
        applyDomainDiffers: false,
        emailOnlyApply: false,
        excessPersonalData: false,
        urgencyLanguage: false,
        stalePosting: false,
        aiSuspicious: false,
        hasHardReject: rules.rejectReason !== null,
      });

      const sourceRes = await tx.query<{ id: string }>(
        `SELECT id FROM public.sources WHERE kind = 'manual' AND deleted_at IS NULL ORDER BY created_at ASC LIMIT 1`,
      );
      let sourceId = sourceRes.rows[0]?.id;
      if (!sourceId) {
        const createdSource = await tx.query<{ id: string }>(
          `INSERT INTO public.sources (name, kind, license_mode, trust, allow_listed, enabled)
           VALUES ('Manual add', 'manual', 'manual', 4, false, true)
           RETURNING id`,
        );
        const createdSourceRow = createdSource.rows[0];
        if (!createdSourceRow) {
          throw new AppError('INTERNAL_ERROR', 'Failed to create manual source.');
        }
        sourceId = createdSourceRow.id;
      }

      let companyId: string | undefined;
      if (input.companyDomain) {
        const existingByDomain = await tx.query<{ id: string }>(
          `SELECT id FROM public.companies WHERE domain = $1::text AND deleted_at IS NULL LIMIT 1`,
          [input.companyDomain],
        );
        companyId = existingByDomain.rows[0]?.id;
      }

      const companySlugBase = slugifyText(input.companyName, 68);
      if (!companyId) {
        const existingBySlug = await tx.query<{ id: string }>(
          `SELECT id FROM public.companies WHERE slug = $1::text AND deleted_at IS NULL LIMIT 1`,
          [companySlugBase],
        );
        companyId = existingBySlug.rows[0]?.id;
      }

      if (!companyId) {
        const uniqueSlug = `${companySlugBase}-${crypto.randomUUID().slice(0, 6)}`;
        const createdCompany = await tx.query<{ id: string }>(
          `INSERT INTO public.companies (name, slug, domain, verification_tier)
           VALUES ($1::text, $2::text, $3::text, $4::text)
           RETURNING id`,
          [input.companyName, uniqueSlug, input.companyDomain ?? null, companyTier],
        );
        const createdCompanyRow = createdCompany.rows[0];
        if (!createdCompanyRow) {
          throw new AppError('INTERNAL_ERROR', 'Failed to create company.');
        }
        companyId = createdCompanyRow.id;
      }

      let categoryId: string | null = null;
      if (input.categorySlug) {
        const catRes = await tx.query<{ id: string }>(
          `SELECT id FROM public.categories WHERE slug = $1::text AND deleted_at IS NULL LIMIT 1`,
          [input.categorySlug],
        );
        categoryId = catRes.rows[0]?.id ?? null;
      }

      const jobSlug = `${slugifyText(input.title, 100)}-${crypto.randomUUID().slice(0, 8)}`;
      const mergedFlags = Array.from(new Set([...rules.flags, ...scoreBreakdown.flags]));

      const inserted = await tx.query<{ id: string }>(
        `INSERT INTO public.jobs (
           company_id, source_id, category_id, title, slug, summary, work_type, seniority,
           skills, hours_min, hours_max, location_policy, allowed_countries, allowed_regions,
           pay_min, pay_max, currency, pay_period, pay_source,
           apply_url, source_url, posted_at, status, risk_score, risk_band, risk_flags
         ) VALUES (
           $1::uuid, $2::uuid, $3::uuid, $4::text, $5::text, $6::text, $7::text, $8::text,
           $9::text[], $10::smallint, $11::smallint, $12::text, $13::text[], $14::text[],
           $15::numeric, $16::numeric, $17::text, $18::text, 'manual',
           $19::text, $20::text, now(), 'review', $21::smallint, $22::text, $23::text[]
         )
         RETURNING id`,
        [
          companyId,
          sourceId,
          categoryId,
          input.title,
          jobSlug,
          input.summary,
          input.workType,
          input.seniority ?? null,
          input.skills,
          input.hoursMin ?? null,
          input.hoursMax ?? null,
          input.locationPolicy,
          input.allowedCountries,
          input.allowedRegions,
          input.payMin ?? null,
          input.payMax ?? null,
          input.currency ?? null,
          input.payPeriod ?? null,
          input.applyUrl,
          input.sourceUrl ?? input.applyUrl,
          Math.max(rules.riskScore, scoreBreakdown.score),
          scoreBreakdown.band,
          mergedFlags,
        ],
      );

      const insertedRow = inserted.rows[0];
      if (!insertedRow) {
        throw new AppError('INTERNAL_ERROR', 'Failed to insert manual job.');
      }
      const jobId = insertedRow.id;
      await tx.query(
        `INSERT INTO public.admin_audit (actor, action, entity_type, entity_id, after, request_id)
         VALUES ($1::text, 'manual_add', 'job', $2::text, $3::jsonb, $4::text)`,
        [
          actor,
          jobId,
          JSON.stringify({
            title: input.title,
            companyName: input.companyName,
            workType: input.workType,
            status: 'review',
            flags: mergedFlags,
          }),
          requestId ?? null,
        ],
      );

      return { id: jobId, slug: jobSlug, rules };
    });
  } catch (err) {
    throw mapDbError(err);
  }
}

function defaultRejectReasonForReport(reason: AdminReportItem['reason']): RejectReason {
  switch (reason) {
    case 'asks_money':
      return 'asks_money';
    case 'expired':
      return 'expired';
    case 'not_remote':
      return 'not_remote';
    case 'scam':
      return 'other';
    case 'wrong_pay':
      return 'other';
    case 'other':
      return 'other';
    default: {
      const _exhaustive: never = reason;
      return _exhaustive;
    }
  }
}

export async function resolveReportTx(
  exec: AdminSqlExecutor,
  actor: string,
  input: ResolveReportInput,
  requestId?: string,
): Promise<{ jobStatus: string; openReports: number }> {
  try {
    return await exec.transaction(async (tx) => {
      const reportRes = await tx.query<{
        id: string;
        job_id: string;
        reason: AdminReportItem['reason'];
        status: string;
        job_status: string;
        ai_verdict: string | null;
      }>(
        `SELECT r.id, r.job_id, r.reason, r.status, j.status AS job_status, j.ai_verdict
         FROM public.job_reports r
         JOIN public.jobs j ON j.id = r.job_id
         WHERE r.id = $1::uuid
         FOR UPDATE`,
        [input.reportId],
      );

      const report = reportRes.rows[0];
      if (!report) {
        throw new AppError('NOT_FOUND', 'Report not found.');
      }

      const nextReportStatus = input.resolution === 'uphold' ? 'upheld' : 'dismissed';
      await tx.query(
        `UPDATE public.job_reports
         SET status = $2::text, resolved_by = $3::text, resolved_at = now()
         WHERE id = $1::uuid`,
        [input.reportId, nextReportStatus, actor],
      );

      const openCountRes = await tx.query<{ cnt: string | number }>(
        `SELECT count(*) AS cnt FROM public.job_reports WHERE job_id = $1::uuid AND status = 'open'`,
        [report.job_id],
      );
      const openReports = Number(openCountRes.rows[0]?.cnt ?? 0);

      let nextJobStatus = report.job_status;

      if (input.resolution === 'uphold') {
        const rejectCode = input.reasonCode ?? defaultRejectReasonForReport(report.reason);
        nextJobStatus = 'rejected';
        await tx.query(
          `UPDATE public.jobs
           SET status = 'rejected', reject_reason = $2::text, report_count = $3::integer
           WHERE id = $1::uuid`,
          [report.job_id, rejectCode, openReports],
        );

        await tx.query(
          `INSERT INTO public.review_actions (job_id, actor, action, reason_code, note, ai_verdict, ai_agreed)
           VALUES ($1::uuid, $2::text, 'reject', $3::text, $4::text, $5::text, $6::boolean)`,
          [
            report.job_id,
            actor,
            rejectCode,
            input.note ?? `Upheld report ${report.id}`,
            report.ai_verdict,
            computeAiAgreed(report.ai_verdict, 'reject'),
          ],
        );

        await tx.query(
          `INSERT INTO public.admin_audit (actor, action, entity_type, entity_id, before, after, request_id)
           VALUES ($1::text, 'report_uphold', 'job_report', $2::text, $3::jsonb, $4::jsonb, $5::text)`,
          [
            actor,
            report.id,
            JSON.stringify({ reportStatus: report.status, jobStatus: report.job_status }),
            JSON.stringify({ reportStatus: 'upheld', jobStatus: 'rejected', rejectCode }),
            requestId ?? null,
          ],
        );
      } else {
        const shouldRepublish = report.job_status === 'under_review' && openReports === 0;
        if (shouldRepublish) {
          nextJobStatus = 'approved';
          await tx.query(
            `UPDATE public.jobs SET status = 'approved', report_count = $2::integer WHERE id = $1::uuid`,
            [report.job_id, openReports],
          );
          await tx.query(
            `INSERT INTO public.review_actions (job_id, actor, action, note, ai_verdict)
             VALUES ($1::uuid, $2::text, 'republish', $3::text, $4::text)`,
            [report.job_id, actor, input.note ?? 'Dismissed report', report.ai_verdict],
          );
        } else {
          await tx.query(
            `UPDATE public.jobs SET report_count = $2::integer WHERE id = $1::uuid`,
            [report.job_id, openReports],
          );
        }

        await tx.query(
          `INSERT INTO public.admin_audit (actor, action, entity_type, entity_id, before, after, request_id)
           VALUES ($1::text, 'report_dismiss', 'job_report', $2::text, $3::jsonb, $4::jsonb, $5::text)`,
          [
            actor,
            report.id,
            JSON.stringify({ reportStatus: report.status, jobStatus: report.job_status }),
            JSON.stringify({ reportStatus: 'dismissed', jobStatus: nextJobStatus }),
            requestId ?? null,
          ],
        );
      }

      return { jobStatus: nextJobStatus, openReports };
    });
  } catch (err) {
    throw mapDbError(err);
  }
}

export async function updateSourceTx(
  exec: AdminSqlExecutor,
  actor: string,
  input: UpdateSourceInput,
  requestId?: string,
): Promise<void> {
  try {
    await exec.transaction(async (tx) => {
      const currentRes = await tx.query<{
        id: string;
        name: string;
        enabled: boolean;
        allow_listed: boolean;
        terms_checked_at: string | null;
        terms_notes: string | null;
      }>(
        `SELECT id, name, enabled, allow_listed, terms_checked_at, terms_notes
         FROM public.sources WHERE id = $1::uuid AND deleted_at IS NULL FOR UPDATE`,
        [input.sourceId],
      );
      const current = currentRes.rows[0];
      if (!current) {
        throw new AppError('NOT_FOUND', 'Source not found.');
      }

      if (input.allowListed === true) {
        const calibration = await fetchCalibrationStatus(tx);
        const gate = isCalibrationMet(calibration);
        if (!gate.met) {
          throw new AppError(
            'CONFLICT',
            'Cannot enable allow_listed before calibration passes (50 decisions at >= 95% agreement and 100 human approvals).',
          );
        }
      }

      const nextEnabled = input.enabled ?? current.enabled;
      const nextAllowListed = input.allowListed ?? current.allow_listed;
      const nextTermsCheckedAt =
        input.termsCheckedAt !== undefined ? input.termsCheckedAt : current.terms_checked_at;
      const nextTermsNotes =
        input.termsNotes !== undefined ? input.termsNotes : current.terms_notes;

      await tx.query(
        `UPDATE public.sources
         SET enabled = $2::boolean,
             allow_listed = $3::boolean,
             terms_checked_at = $4::date,
             terms_notes = $5::text
         WHERE id = $1::uuid`,
        [input.sourceId, nextEnabled, nextAllowListed, nextTermsCheckedAt, nextTermsNotes],
      );

      await tx.query(
        `INSERT INTO public.admin_audit (actor, action, entity_type, entity_id, before, after, request_id)
         VALUES ($1::text, 'source_update', 'source', $2::text, $3::jsonb, $4::jsonb, $5::text)`,
        [
          actor,
          input.sourceId,
          JSON.stringify({
            enabled: current.enabled,
            allowListed: current.allow_listed,
            termsCheckedAt: current.terms_checked_at,
          }),
          JSON.stringify({
            enabled: nextEnabled,
            allowListed: nextAllowListed,
            termsCheckedAt: nextTermsCheckedAt,
          }),
          requestId ?? null,
        ],
      );
    });
  } catch (err) {
    throw mapDbError(err);
  }
}

export async function updateReferralTx(
  exec: AdminSqlExecutor,
  actor: string,
  input: UpdateReferralInput,
  requestId?: string,
): Promise<void> {
  try {
    await exec.transaction(async (tx) => {
      const currentRes = await tx.query<{
        id: string;
        slug: string;
        payout_text: string;
        who_can_refer: string | null;
        geography: string | null;
        terms_url: string | null;
        affiliate_url: string | null;
        notes: string | null;
        membership_required: boolean | null;
        public_posting_allowed: boolean | null;
        needs_recheck: boolean;
        terms_checked_at: string | null;
        status: 'draft' | 'published' | 'retired';
      }>(
        `SELECT id, slug, payout_text, who_can_refer, geography, terms_url, affiliate_url, notes,
                membership_required, public_posting_allowed, needs_recheck, terms_checked_at, status
         FROM public.referral_programs
         WHERE id = $1::uuid AND deleted_at IS NULL
         FOR UPDATE`,
        [input.programId],
      );

      const current = currentRes.rows[0];
      if (!current) {
        throw new AppError('NOT_FOUND', 'Referral program not found.');
      }

      const nextStatus = input.status ?? current.status;
      if (nextStatus === 'published' && current.slug.toLowerCase() === 'onfrontiers') {
        throw new AppError(
          'INVALID_INPUT',
          'OnFrontiers explicitly forbids public job-board posting and cannot be published.',
        );
      }
      const nextNeedsRecheck = input.needsRecheck ?? current.needs_recheck;
      const nextPublicPostingAllowed =
        input.publicPostingAllowed !== undefined
          ? input.publicPostingAllowed
          : current.public_posting_allowed;
      const nextTermsCheckedAt =
        input.termsCheckedAt !== undefined ? input.termsCheckedAt : current.terms_checked_at;

      if (
        nextStatus === 'published' &&
        (nextNeedsRecheck || nextPublicPostingAllowed !== true || !nextTermsCheckedAt)
      ) {
        throw new AppError(
          'INVALID_INPUT',
          'Publishing requires needs_recheck = false, public posting allowed = true, and a terms_checked_at date.',
        );
      }

      const nextPayoutText = input.payoutText ?? current.payout_text;
      const nextWhoCanRefer =
        input.whoCanRefer !== undefined ? input.whoCanRefer : current.who_can_refer;
      const nextGeography = input.geography !== undefined ? input.geography : current.geography;
      const nextTermsUrl = input.termsUrl !== undefined ? input.termsUrl : current.terms_url;
      const nextAffiliateUrl =
        input.affiliateUrl !== undefined ? input.affiliateUrl : current.affiliate_url;
      const nextNotes = input.notes !== undefined ? input.notes : current.notes;
      const nextMembership =
        input.membershipRequired !== undefined
          ? input.membershipRequired
          : current.membership_required;

      await tx.query(
        `UPDATE public.referral_programs
         SET payout_text = $2::text,
             who_can_refer = $3::text,
             geography = $4::text,
             terms_url = $5::text,
             affiliate_url = $6::text,
             notes = $7::text,
             membership_required = $8::boolean,
             public_posting_allowed = $9::boolean,
             needs_recheck = $10::boolean,
             terms_checked_at = $11::date,
             status = $12::text
         WHERE id = $1::uuid`,
        [
          input.programId,
          nextPayoutText,
          nextWhoCanRefer,
          nextGeography,
          nextTermsUrl,
          nextAffiliateUrl,
          nextNotes,
          nextMembership,
          nextPublicPostingAllowed,
          nextNeedsRecheck,
          nextTermsCheckedAt,
          nextStatus,
        ],
      );

      await tx.query(
        `INSERT INTO public.admin_audit (actor, action, entity_type, entity_id, before, after, request_id)
         VALUES ($1::text, 'referral_update', 'referral_program', $2::text, $3::jsonb, $4::jsonb, $5::text)`,
        [
          actor,
          input.programId,
          JSON.stringify({
            status: current.status,
            needsRecheck: current.needs_recheck,
            publicPostingAllowed: current.public_posting_allowed,
            termsCheckedAt: current.terms_checked_at,
          }),
          JSON.stringify({
            status: nextStatus,
            needsRecheck: nextNeedsRecheck,
            publicPostingAllowed: nextPublicPostingAllowed,
            termsCheckedAt: nextTermsCheckedAt,
          }),
          requestId ?? null,
        ],
      );
    });
  } catch (err) {
    throw mapDbError(err);
  }
}
