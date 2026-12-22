import { sql, type SQL } from 'drizzle-orm';
import { mapDbError } from '../lib/errors';
import {
  CategoryPublicSchema,
  ClickInputSchema,
  CompanyPublicSchema,
  JobFiltersSchema,
  JobListResponseSchema,
  JobPublicSchema,
  ProgramKindSchema,
  RateLimitInputSchema,
  ReferralProgramPublicSchema,
  ReportInputSchema,
  SubscribeInputSchema,
  TokenHashInputSchema,
  type CategoryPublic,
  type ClickInput,
  type CompanyPublic,
  type JobFilters,
  type JobListResponse,
  type JobPublic,
  type ProgramKind,
  type RateLimitInput,
  type ReferralProgramPublic,
  type ReportInput,
  type SubscribeInput,
  type TokenHashInput,
} from '../schemas';
import type { QueryableDb } from './clients';

const ANNUALIZED_PAY_EXPR = sql.raw(`
  (
    COALESCE(pay_max, pay_min) * CASE pay_period
      WHEN 'year' THEN 1
      WHEN 'month' THEN 12
      WHEN 'week' THEN 52
      WHEN 'day' THEN 260
      WHEN 'hour' THEN 2080
      ELSE 0
    END
  )
`);

function mapJobRow(row: Record<string, unknown>): JobPublic {
  return JobPublicSchema.parse({
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary ?? null,
    workType: row.work_type,
    seniority: row.seniority ?? null,
    skills: Array.isArray(row.skills) ? row.skills : [],
    hoursMin: row.hours_min ?? null,
    hoursMax: row.hours_max ?? null,
    locationPolicy: row.location_policy,
    allowedCountries: Array.isArray(row.allowed_countries) ? row.allowed_countries : [],
    allowedRegions: Array.isArray(row.allowed_regions) ? row.allowed_regions : [],
    tzMinOffset: row.tz_min_offset ?? null,
    tzMaxOffset: row.tz_max_offset ?? null,
    payMin: row.pay_min ?? null,
    payMax: row.pay_max ?? null,
    currency: row.currency ?? null,
    payPeriod: row.pay_period ?? null,
    paySource: row.pay_source ?? null,
    applyUrl: row.apply_url,
    sourceUrl: row.source_url,
    postedAt: row.posted_at ?? null,
    validThrough: row.valid_through ?? null,
    approvedAt: row.approved_at ?? null,
    updatedAt: row.updated_at,
    riskBand: row.risk_band ?? null,
    linkCheckedAt: row.link_checked_at ?? null,
    companyId: row.company_id,
    companySlug: row.company_slug,
    companyName: row.company_name,
    companyDomain: row.company_domain ?? null,
    companyTier: row.company_tier,
    categorySlug: row.category_slug ?? null,
    categoryName: row.category_name ?? null,
    sourceName: row.source_name,
    sourceKind: row.source_kind,
    sourceAttribution: row.source_attribution ?? null,
  });
}

function mapCompanyRow(row: Record<string, unknown>): CompanyPublic {
  return CompanyPublicSchema.parse({
    id: row.id,
    slug: row.slug,
    name: row.name,
    domain: row.domain ?? null,
    websiteUrl: row.website_url ?? null,
    careersUrl: row.careers_url ?? null,
    hqCountry: row.hq_country ?? null,
    verificationTier: row.verification_tier,
    updatedAt: row.updated_at,
    liveRoles: row.live_roles ?? 0,
  });
}

function mapCategoryRow(row: Record<string, unknown>): CategoryPublic {
  return CategoryPublicSchema.parse({
    slug: row.slug,
    name: row.name,
    sortOrder: row.sort_order,
    liveRoles: row.live_roles ?? 0,
  });
}

function mapReferralProgramRow(row: Record<string, unknown>): ReferralProgramPublic {
  return ReferralProgramPublicSchema.parse({
    id: row.id,
    slug: row.slug,
    name: row.name,
    programKind: row.program_kind,
    hiresFor: row.hires_for ?? null,
    payoutText: row.payout_text,
    whoCanRefer: row.who_can_refer ?? null,
    geography: row.geography ?? null,
    programUrl: row.program_url,
    termsUrl: row.terms_url ?? null,
    membershipRequired: row.membership_required ?? null,
    affiliateUrl: row.affiliate_url ?? null,
    termsCheckedAt: row.terms_checked_at ?? null,
    updatedAt: row.updated_at,
    companySlug: row.company_slug,
    companyName: row.company_name,
  });
}

function payPeriodAnnualMultiplier(period: JobFilters['payPeriod']): number | null {
  switch (period) {
    case 'year':
      return 1;
    case 'month':
      return 12;
    case 'week':
      return 52;
    case 'day':
      return 260;
    case 'hour':
      return 2080;
    case 'task':
    case 'project':
    case undefined:
      return null;
    default: {
      const _exhaustive: never = period;
      return _exhaustive;
    }
  }
}

function buildJobsWhereSql(filters: JobFilters): SQL {
  const conditions: SQL[] = [sql`1 = 1`];

  if (filters.q && filters.q.trim().length > 0) {
    conditions.push(sql`search_tsv @@ websearch_to_tsquery('simple', ${filters.q.trim()})`);
  }
  const activeWorkTypes =
    filters.workTypes && filters.workTypes.length > 0
      ? filters.workTypes
      : filters.workType
        ? [filters.workType]
        : [];
  if (activeWorkTypes.length === 1) {
    conditions.push(sql`work_type = ${activeWorkTypes[0]!}`);
  } else if (activeWorkTypes.length > 1) {
    conditions.push(sql`work_type = ANY(${textArraySql(activeWorkTypes)})`);
  }
  if (filters.category) {
    conditions.push(sql`category_slug = ${filters.category}`);
  }
  if (filters.company) {
    conditions.push(sql`company_slug = ${filters.company}`);
  }
  if (filters.locationPolicy) {
    conditions.push(sql`location_policy = ${filters.locationPolicy}`);
  }
  if (filters.country) {
    conditions.push(sql`(location_policy = 'anywhere' OR ${filters.country} = ANY(allowed_countries))`);
  }
  if (filters.payStated === true) {
    conditions.push(sql`(pay_min IS NOT NULL OR pay_max IS NOT NULL)`);
  } else if (filters.payStated === false) {
    conditions.push(sql`(pay_min IS NULL AND pay_max IS NULL)`);
  }
  if (filters.minPayAnnual !== undefined) {
    conditions.push(
      sql`(pay_min IS NOT NULL OR pay_max IS NOT NULL) AND ${ANNUALIZED_PAY_EXPR} >= ${filters.minPayAnnual}`,
    );
  }
  if (filters.payMin !== undefined && filters.payMin > 0) {
    const period = filters.payPeriod ?? 'year';
    const mult = payPeriodAnnualMultiplier(period);
    if (mult !== null) {
      const annualizedTarget = filters.payMin * mult;
      conditions.push(
        sql`(pay_min IS NOT NULL OR pay_max IS NOT NULL) AND ${ANNUALIZED_PAY_EXPR} >= ${annualizedTarget}`,
      );
    } else {
      conditions.push(
        sql`pay_period = ${period} AND COALESCE(pay_max, pay_min) >= ${filters.payMin}`,
      );
    }
  }
  if (filters.postedDays !== undefined) {
    conditions.push(
      sql`COALESCE(posted_at, approved_at) >= now() - make_interval(days => ${filters.postedDays})`,
    );
  }
  if (filters.hoursMax !== undefined) {
    conditions.push(sql`(hours_max IS NULL OR hours_max <= ${filters.hoursMax})`);
  }
  if (filters.tzOffsetMinutes !== undefined) {
    conditions.push(
      sql`(tz_min_offset IS NULL OR tz_max_offset IS NULL OR (${filters.tzOffsetMinutes} BETWEEN tz_min_offset AND tz_max_offset))`,
    );
  }
  if (filters.seniority) {
    conditions.push(sql`seniority = ${filters.seniority}`);
  }

  return sql.join(conditions, sql` AND `);
}

function buildJobsOrderSql(sort: JobFilters['sort']): SQL {
  switch (sort) {
    case 'newest':
      return sql`posted_at DESC NULLS LAST, approved_at DESC NULLS LAST, id DESC`;
    case 'pay_desc':
      return sql`${ANNUALIZED_PAY_EXPR} DESC NULLS LAST, posted_at DESC NULLS LAST, id DESC`;
    case 'hours_asc':
      return sql`COALESCE(hours_max, hours_min, 999) ASC, posted_at DESC NULLS LAST, id DESC`;
    default: {
      const _exhaustive: never = sort;
      return _exhaustive;
    }
  }
}

export async function listJobs(
  db: QueryableDb,
  rawFilters: Partial<JobFilters> = {},
): Promise<JobListResponse> {
  const filters = JobFiltersSchema.parse(rawFilters);
  const whereSql = buildJobsWhereSql(filters);
  const orderSql = buildJobsOrderSql(filters.sort);
  const offset = (filters.page - 1) * filters.pageSize;

  try {
    const [countRes, rowsRes] = await Promise.all([
      db.execute(sql`SELECT count(*)::int AS total FROM public.public_jobs WHERE ${whereSql}`),
      db.execute(
        sql`SELECT id, slug, title, summary, work_type, seniority, skills,
                   hours_min, hours_max, location_policy, allowed_countries, allowed_regions,
                   tz_min_offset, tz_max_offset, pay_min, pay_max, currency, pay_period, pay_source,
                   apply_url, source_url, posted_at, valid_through, approved_at, updated_at,
                   risk_band, link_checked_at, company_id, company_slug, company_name,
                   company_domain, company_tier, category_slug, category_name,
                   source_name, source_kind, source_attribution
            FROM public.public_jobs
            WHERE ${whereSql}
            ORDER BY ${orderSql}
            LIMIT ${filters.pageSize}
            OFFSET ${offset}`,
      ),
    ]);

    const total = Number((countRes.rows[0]?.total as number | string | undefined) ?? 0);
    const items = rowsRes.rows.map(mapJobRow);
    const totalPages = total === 0 ? 0 : Math.ceil(total / filters.pageSize);

    return JobListResponseSchema.parse({
      items,
      total,
      page: filters.page,
      pageSize: filters.pageSize,
      totalPages,
    });
  } catch (err) {
    throw mapDbError(err);
  }
}

export interface LandingMetrics {
  totalLiveRoles: number;
  payStatedPct: number | null;
  lastUpdatedAt: string | null;
}

export async function getLandingMetrics(db: QueryableDb): Promise<LandingMetrics> {
  try {
    const res = await db.execute(
      sql`SELECT
            count(*)::int AS total_live_roles,
            count(*) FILTER (WHERE pay_min IS NOT NULL OR pay_max IS NOT NULL)::int AS pay_stated_count,
            max(COALESCE(approved_at, updated_at))::text AS last_updated_at
          FROM public.public_jobs`,
    );
    const row = res.rows[0] ?? {};
    const totalLiveRoles = Number((row.total_live_roles as number | string | undefined) ?? 0);
    const payCount = Number((row.pay_stated_count as number | string | undefined) ?? 0);
    const payStatedPct = totalLiveRoles > 0 ? Math.round((payCount / totalLiveRoles) * 100) : null;
    const lastUpdatedAt =
      typeof row.last_updated_at === 'string' && row.last_updated_at.length > 0
        ? row.last_updated_at
        : null;
    return {
      totalLiveRoles,
      payStatedPct,
      lastUpdatedAt,
    };
  } catch (err) {
    throw mapDbError(err);
  }
}

export async function listHoursRoles(db: QueryableDb, limit = 4): Promise<JobPublic[]> {
  const safeLimit = Math.max(1, Math.min(20, Math.trunc(limit)));
  try {
    const res = await db.execute(
      sql`SELECT id, slug, title, summary, work_type, seniority, skills,
                 hours_min, hours_max, location_policy, allowed_countries, allowed_regions,
                 tz_min_offset, tz_max_offset, pay_min, pay_max, currency, pay_period, pay_source,
                 apply_url, source_url, posted_at, valid_through, approved_at, updated_at,
                 risk_band, link_checked_at, company_id, company_slug, company_name,
                 company_domain, company_tier, category_slug, category_name,
                 source_name, source_kind, source_attribution
          FROM public.public_jobs
          WHERE (tz_min_offset IS NOT NULL AND tz_max_offset IS NOT NULL)
             OR hours_min IS NOT NULL
             OR hours_max IS NOT NULL
          ORDER BY (tz_min_offset IS NOT NULL AND tz_max_offset IS NOT NULL) DESC,
                   approved_at DESC NULLS LAST,
                   updated_at DESC
          LIMIT ${safeLimit}`,
    );
    return res.rows.map(mapJobRow);
  } catch (err) {
    throw mapDbError(err);
  }
}

export async function getJobBySlug(db: QueryableDb, slug: string): Promise<JobPublic | null> {
  if (!slug || slug.length > 140) return null;
  try {
    const res = await db.execute(
      sql`SELECT id, slug, title, summary, work_type, seniority, skills,
                 hours_min, hours_max, location_policy, allowed_countries, allowed_regions,
                 tz_min_offset, tz_max_offset, pay_min, pay_max, currency, pay_period, pay_source,
                 apply_url, source_url, posted_at, valid_through, approved_at, updated_at,
                 risk_band, link_checked_at, company_id, company_slug, company_name,
                 company_domain, company_tier, category_slug, category_name,
                 source_name, source_kind, source_attribution
          FROM public.public_jobs
          WHERE slug = ${slug}
          LIMIT 1`,
    );
    const row = res.rows[0];
    return row ? mapJobRow(row) : null;
  } catch (err) {
    throw mapDbError(err);
  }
}

export async function getJobById(db: QueryableDb, id: string): Promise<JobPublic | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return null;
  }
  try {
    const res = await db.execute(
      sql`SELECT id, slug, title, summary, work_type, seniority, skills,
                 hours_min, hours_max, location_policy, allowed_countries, allowed_regions,
                 tz_min_offset, tz_max_offset, pay_min, pay_max, currency, pay_period, pay_source,
                 apply_url, source_url, posted_at, valid_through, approved_at, updated_at,
                 risk_band, link_checked_at, company_id, company_slug, company_name,
                 company_domain, company_tier, category_slug, category_name,
                 source_name, source_kind, source_attribution
          FROM public.public_jobs
          WHERE id = ${id}::uuid
          LIMIT 1`,
    );
    const row = res.rows[0];
    return row ? mapJobRow(row) : null;
  } catch (err) {
    throw mapDbError(err);
  }
}

export async function getCompanyBySlug(
  db: QueryableDb,
  slug: string,
): Promise<{ company: CompanyPublic; roles: JobPublic[] } | null> {
  if (!slug || slug.length > 80) return null;
  try {
    const companyRes = await db.execute(
      sql`SELECT id, slug, name, domain, website_url, careers_url, hq_country,
                 verification_tier, updated_at, live_roles
          FROM public.public_companies
          WHERE slug = ${slug}
          LIMIT 1`,
    );
    const companyRow = companyRes.rows[0];
    if (!companyRow) return null;

    const company = mapCompanyRow(companyRow);
    const rolesRes = await listJobs(db, { company: company.slug, pageSize: 50, page: 1 });
    return { company, roles: rolesRes.items };
  } catch (err) {
    throw mapDbError(err);
  }
}

export async function listCategories(db: QueryableDb): Promise<CategoryPublic[]> {
  try {
    const res = await db.execute(
      sql`SELECT slug, name, sort_order, live_roles
          FROM public.public_categories
          ORDER BY sort_order ASC, name ASC`,
    );
    return res.rows.map(mapCategoryRow);
  } catch (err) {
    throw mapDbError(err);
  }
}

export async function listMatchIndexJobs(db: QueryableDb, limit = 150): Promise<JobPublic[]> {
  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 250);
  try {
    const res = await db.execute(
      sql`SELECT id, slug, title, summary, work_type, seniority, skills,
                 hours_min, hours_max, location_policy, allowed_countries, allowed_regions,
                 tz_min_offset, tz_max_offset, pay_min, pay_max, currency, pay_period, pay_source,
                 apply_url, source_url, posted_at, valid_through, approved_at, updated_at,
                 risk_band, link_checked_at, company_id, company_slug, company_name,
                 company_domain, company_tier, category_slug, category_name,
                 source_name, source_kind, source_attribution
          FROM public.public_jobs
          ORDER BY posted_at DESC NULLS LAST, approved_at DESC NULLS LAST, id DESC
          LIMIT ${safeLimit}`,
    );
    return res.rows.map(mapJobRow);
  } catch (err) {
    throw mapDbError(err);
  }
}

export async function listPublicCompanies(
  db: QueryableDb,
  limit = 200,
): Promise<CompanyPublic[]> {
  try {
    const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 500);
    const res = await db.execute(
      sql`SELECT id, slug, name, domain, website_url, careers_url, hq_country,
                 verification_tier, updated_at, live_roles
          FROM public.public_companies
          ORDER BY live_roles DESC, name ASC
          LIMIT ${safeLimit}`,
    );
    return res.rows.map(mapCompanyRow);
  } catch (err) {
    throw mapDbError(err);
  }
}

export interface JobSlugDisposition {
  outcome: 'live' | 'gone' | 'missing';
  title: string | null;
  categorySlug: string | null;
  categoryName: string | null;
  workType: JobPublic['workType'] | null;
}

export async function callGetJobSlugDisposition(
  db: QueryableDb,
  slug: string,
): Promise<JobSlugDisposition> {
  if (!slug || slug.length > 140) {
    return { outcome: 'missing', title: null, categorySlug: null, categoryName: null, workType: null };
  }
  try {
    const res = await db.execute(
      sql`SELECT outcome, title, category_slug, category_name, work_type
          FROM public.get_job_slug_disposition(${slug})`,
    );
    const row = res.rows[0];
    if (!row || (row.outcome !== 'live' && row.outcome !== 'gone')) {
      return {
        outcome: 'missing',
        title: null,
        categorySlug: null,
        categoryName: null,
        workType: null,
      };
    }
    const rawWt = typeof row.work_type === 'string' ? row.work_type : null;
    const workType =
      rawWt === 'full_time' ||
      rawWt === 'part_time' ||
      rawWt === 'freelance' ||
      rawWt === 'ai_training'
        ? rawWt
        : null;
    return {
      outcome: row.outcome,
      title: typeof row.title === 'string' ? row.title : null,
      categorySlug: typeof row.category_slug === 'string' ? row.category_slug : null,
      categoryName: typeof row.category_name === 'string' ? row.category_name : null,
      workType,
    };
  } catch (err) {
    // Gracefully handle DBs where 0005 hasn't been migrated yet (PostgreSQL 42883 undefined_function)
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (code === '42883') {
      return {
        outcome: 'missing',
        title: null,
        categorySlug: null,
        categoryName: null,
        workType: null,
      };
    }
    throw mapDbError(err);
  }
}

export async function listReferralPrograms(
  db: QueryableDb,
  kind?: ProgramKind,
): Promise<ReferralProgramPublic[]> {
  const parsedKind = kind !== undefined ? ProgramKindSchema.parse(kind) : undefined;
  try {
    const res = parsedKind
      ? await db.execute(
          sql`SELECT id, slug, name, program_kind, hires_for, payout_text, who_can_refer,
                     geography, program_url, terms_url, membership_required, affiliate_url,
                     terms_checked_at, updated_at, company_slug, company_name
              FROM public.public_referral_programs
              WHERE program_kind = ${parsedKind}
              ORDER BY program_kind ASC, name ASC`,
        )
      : await db.execute(
          sql`SELECT id, slug, name, program_kind, hires_for, payout_text, who_can_refer,
                     geography, program_url, terms_url, membership_required, affiliate_url,
                     terms_checked_at, updated_at, company_slug, company_name
              FROM public.public_referral_programs
              ORDER BY program_kind ASC, name ASC`,
        );
    return res.rows.map(mapReferralProgramRow);
  } catch (err) {
    throw mapDbError(err);
  }
}

export async function getReferralProgramBySlug(
  db: QueryableDb,
  slug: string,
): Promise<ReferralProgramPublic | null> {
  if (!slug || slug.length > 100) return null;
  try {
    const res = await db.execute(
      sql`SELECT id, slug, name, program_kind, hires_for, payout_text, who_can_refer,
                 geography, program_url, terms_url, membership_required, affiliate_url,
                 terms_checked_at, updated_at, company_slug, company_name
          FROM public.public_referral_programs
          WHERE slug = ${slug}
          LIMIT 1`,
    );
    const row = res.rows[0];
    return row ? mapReferralProgramRow(row) : null;
  } catch (err) {
    throw mapDbError(err);
  }
}

// ---------------------------------------------------------------------------
// SECURITY DEFINER function callers (usable by rws_web / rws_public)
// ---------------------------------------------------------------------------

export async function callRateLimitHit(db: QueryableDb, raw: RateLimitInput): Promise<boolean> {
  const input = RateLimitInputSchema.parse(raw);
  try {
    const res = await db.execute(
      sql`SELECT public.rate_limit_hit(${input.bucket}, ${input.keyHash}, ${input.windowSeconds}, ${input.maxHits}) AS allowed`,
    );
    return Boolean(res.rows[0]?.allowed);
  } catch (err) {
    throw mapDbError(err);
  }
}

function textArraySql(values: string[]): SQL {
  if (values.length === 0) {
    return sql`ARRAY[]::text[]`;
  }
  return sql`ARRAY[${sql.join(
    values.map((v) => sql`${v}`),
    sql`, `,
  )}]::text[]`;
}

export async function callSubscribe(db: QueryableDb, raw: SubscribeInput): Promise<string> {
  const input = SubscribeInputSchema.parse(raw);
  try {
    const res = await db.execute(
      sql`SELECT public.subscribe(${input.email}, ${textArraySql(input.interests)}, ${input.consentVersion}, ${input.tokenHash}) AS status`,
    );
    return String(res.rows[0]?.status ?? 'ok');
  } catch (err) {
    throw mapDbError(err);
  }
}

export async function callConfirmSubscription(
  db: QueryableDb,
  raw: TokenHashInput,
): Promise<boolean> {
  const input = TokenHashInputSchema.parse(raw);
  try {
    const res = await db.execute(
      sql`SELECT public.confirm_subscription(${input.tokenHash}) AS confirmed`,
    );
    return Boolean(res.rows[0]?.confirmed);
  } catch (err) {
    throw mapDbError(err);
  }
}

export async function callUnsubscribe(db: QueryableDb, raw: TokenHashInput): Promise<boolean> {
  const input = TokenHashInputSchema.parse(raw);
  try {
    const res = await db.execute(
      sql`SELECT public.unsubscribe(${input.tokenHash}) AS unsubscribed`,
    );
    return Boolean(res.rows[0]?.unsubscribed);
  } catch (err) {
    throw mapDbError(err);
  }
}

export async function callReportJob(db: QueryableDb, raw: ReportInput): Promise<string> {
  const input = ReportInputSchema.parse(raw);
  try {
    const res = await db.execute(
      sql`SELECT public.report_job(${input.jobId}::uuid, ${input.reason}, ${input.details ?? null}, ${input.reporterHash}) AS status`,
    );
    return String(res.rows[0]?.status ?? 'ok');
  } catch (err) {
    throw mapDbError(err);
  }
}

export async function callLogClick(db: QueryableDb, raw: ClickInput): Promise<string | null> {
  const input = ClickInputSchema.parse(raw);
  try {
    const res = await db.execute(
      sql`SELECT public.log_click(${input.kind}, ${input.targetId}::uuid, ${input.channel}, ${input.country ?? null}) AS target_url`,
    );
    const targetUrl = res.rows[0]?.target_url;
    return typeof targetUrl === 'string' ? targetUrl : null;
  } catch (err) {
    throw mapDbError(err);
  }
}
