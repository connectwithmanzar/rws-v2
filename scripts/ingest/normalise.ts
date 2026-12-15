import crypto from 'node:crypto';
import type {
  LocationPolicy,
  PayPeriod,
  PaySource,
  Seniority,
  WorkType,
} from '../../src/schemas/jobs';
import {
  classifyCategorySlug,
  classifySeniority,
  classifyWorkType,
  extractDomainFromUrl,
  extractSkills,
  normalizeTitleForDedupe,
  parseLocationPolicy,
  slugify,
} from './remote-filter';
import type { RawPostingInput, SourceKind, SourceRecord } from './types';

export interface WorkerSqlExecutor {
  query<Row extends Record<string, unknown> = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ): Promise<{ rows: Row[] }>;
}

export interface NormalisedJobDraft {
  companyId: string;
  sourceId: string;
  rawPostingId: string;
  categoryId: string | null;
  externalId: string;
  title: string;
  slug: string;
  workType: WorkType;
  seniority: Seniority | null;
  skills: string[];
  hoursMin: number | null;
  hoursMax: number | null;
  locationPolicy: LocationPolicy;
  allowedCountries: string[];
  allowedRegions: string[];
  payMin: number | null;
  payMax: number | null;
  currency: string | null;
  payPeriod: PayPeriod | null;
  paySource: PaySource | null;
  applyUrl: string;
  sourceUrl: string;
  postedAt: Date | null;
}

export type UpsertOutcome = 'inserted' | 'updated' | 'unchanged' | 'deduped';

function sourcePriority(kind: SourceKind): number {
  switch (kind) {
    case 'greenhouse_board':
    case 'lever_board':
    case 'ashby_board':
      return 3;
    case 'manual':
      return 2;
    case 'remotive_api':
    case 'remoteok_api':
      return 1;
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

export async function loadCategoryMap(db: WorkerSqlExecutor): Promise<Map<string, string>> {
  const res = await db.query<{ id: string; slug: string }>(
    `SELECT id, slug FROM public.categories WHERE deleted_at IS NULL`,
  );
  return new Map(res.rows.map((r) => [r.slug, r.id]));
}

export async function findOrCreateCompany(
  db: WorkerSqlExecutor,
  opts: {
    sourceCompanyId: string | null;
    companyName: string;
    companyDomain: string | null;
    applyUrl: string;
  },
): Promise<string> {
  if (opts.sourceCompanyId) {
    return opts.sourceCompanyId;
  }

  const domain = opts.companyDomain ?? extractDomainFromUrl(opts.applyUrl);
  if (domain) {
    const byDomain = await db.query<{ id: string }>(
      `SELECT id FROM public.companies WHERE domain = $1 AND deleted_at IS NULL LIMIT 1`,
      [domain],
    );
    if (byDomain.rows[0]?.id) {
      return byDomain.rows[0].id;
    }
  }

  const cleanName = opts.companyName.trim().slice(0, 160) || 'Unknown Employer';
  const byName = await db.query<{ id: string }>(
    `SELECT id FROM public.companies WHERE lower(name) = lower($1) AND deleted_at IS NULL LIMIT 1`,
    [cleanName],
  );
  if (byName.rows[0]?.id) {
    return byName.rows[0].id;
  }

  const baseSlug = slugify(cleanName, 66);
  const suffix = crypto
    .createHash('sha256')
    .update(`${cleanName.toLowerCase()}|${domain ?? ''}`)
    .digest('hex')
    .slice(0, 8);
  const slug = `${baseSlug}-${suffix}`.slice(0, 80);

  const websiteUrl = domain ? `https://${domain}` : null;
  try {
    const inserted = await db.query<{ id: string }>(
      `INSERT INTO public.companies (name, slug, domain, website_url, verification_tier)
       VALUES ($1, $2, $3, $4, 'unverified')
       RETURNING id`,
      [cleanName, slug, domain, websiteUrl],
    );
    if (inserted.rows[0]?.id) {
      return inserted.rows[0].id;
    }
  } catch (err) {
    const code = typeof err === 'object' && err !== null && 'code' in err ? err.code : undefined;
    if (code === '23505') {
      if (domain) {
        const retryDomain = await db.query<{ id: string }>(
          `SELECT id FROM public.companies WHERE domain = $1 AND deleted_at IS NULL LIMIT 1`,
          [domain],
        );
        if (retryDomain.rows[0]?.id) return retryDomain.rows[0].id;
      }
      const retrySlug = await db.query<{ id: string }>(
        `SELECT id FROM public.companies WHERE slug = $1 AND deleted_at IS NULL LIMIT 1`,
        [slug],
      );
      if (retrySlug.rows[0]?.id) return retrySlug.rows[0].id;
    }
    throw err;
  }

  throw new Error(`Unable to resolve company row for "${cleanName}"`);
}

export function buildNormalisedDraft(
  posting: RawPostingInput,
  source: SourceRecord,
  companyId: string,
  rawPostingId: string,
  categoryMap: Map<string, string>,
): NormalisedJobDraft {
  const title = posting.title.trim().slice(0, 200);
  const shortHash = crypto
    .createHash('sha256')
    .update(`${source.id}:${posting.externalId}`)
    .digest('hex')
    .slice(0, 8);
  const slug = `${slugify(posting.companyName, 40)}-${slugify(title, 70)}-${shortHash}`
    .replace(/-{2,}/g, '-')
    .slice(0, 140);

  const workType = classifyWorkType(title, posting.workTypeHint ?? null, posting.descriptionText);
  const seniority = classifySeniority(title);
  const catSlug = classifyCategorySlug(title, posting.categoryHint ?? null);
  const categoryId = categoryMap.get(catSlug) ?? categoryMap.get('other') ?? null;
  const skills = extractSkills(title, posting.tags ?? [], posting.descriptionText);
  const location = parseLocationPolicy(posting.locationText);

  const hoursMin = posting.hoursMin ?? null;
  let hoursMax = posting.hoursMax ?? null;
  if (hoursMin !== null && hoursMax !== null && hoursMax < hoursMin) {
    hoursMax = hoursMin;
  }

  let payMin = posting.payMin ?? null;
  let payMax = posting.payMax ?? null;
  let currency = posting.currency ?? null;
  let payPeriod = posting.payPeriod ?? null;
  let paySource = posting.paySource ?? null;

  if (payMin !== null && payMax !== null && payMax < payMin) {
    payMax = payMin;
  }
  if ((payMin === null && payMax === null) || !currency || !payPeriod) {
    payMin = null;
    payMax = null;
    currency = null;
    payPeriod = null;
    paySource = null;
  }

  return {
    companyId,
    sourceId: source.id,
    rawPostingId,
    categoryId,
    externalId: posting.externalId,
    title,
    slug,
    workType,
    seniority,
    skills,
    hoursMin,
    hoursMax,
    locationPolicy: location.locationPolicy,
    allowedCountries: location.allowedCountries,
    allowedRegions: location.allowedRegions,
    payMin,
    payMax,
    currency,
    payPeriod,
    paySource,
    applyUrl: posting.applyUrl,
    sourceUrl: posting.sourceUrl,
    postedAt: posting.postedAt ?? null,
  };
}

async function enqueueVetTask(
  db: WorkerSqlExecutor,
  jobId: string,
  contentHash: string,
  minDelayHours: number,
): Promise<void> {
  const key = `vet:${jobId}:${contentHash}`.slice(0, 200);
  const delayHours = Math.max(0, Math.min(168, Math.trunc(minDelayHours)));
  await db.query(
    `INSERT INTO public.job_queue (queue, idempotency_key, payload, run_after)
     VALUES ('vet', $1, $2::jsonb, now() + make_interval(hours => $3))
     ON CONFLICT (idempotency_key) DO NOTHING`,
    [key, JSON.stringify({ job_id: jobId, content_hash: contentHash }), delayHours],
  );
}

export async function upsertRawAndNormalisedJob(
  db: WorkerSqlExecutor,
  source: SourceRecord,
  posting: RawPostingInput,
  categoryMap: Map<string, string>,
): Promise<UpsertOutcome> {
  const existingRaw = await db.query<{
    id: string;
    content_hash: string;
    processed_at: string | null;
  }>(
    `SELECT id, content_hash, processed_at::text
     FROM public.raw_postings
     WHERE source_id = $1 AND external_id = $2
     LIMIT 1`,
    [source.id, posting.externalId],
  );

  if (
    existingRaw.rows[0] &&
    existingRaw.rows[0].content_hash === posting.contentHash &&
    existingRaw.rows[0].processed_at !== null
  ) {
    return 'unchanged';
  }

  const rawRes = await db.query<{ id: string }>(
    `INSERT INTO public.raw_postings (source_id, external_id, payload, content_hash, fetched_at, purge_after)
     VALUES ($1, $2, $3::jsonb, $4, now(), now() + interval '30 days')
     ON CONFLICT (source_id, external_id) DO UPDATE
       SET payload = EXCLUDED.payload,
           content_hash = EXCLUDED.content_hash,
           fetched_at = now(),
           purge_after = now() + interval '30 days'
     RETURNING id`,
    [source.id, posting.externalId, JSON.stringify(posting.rawPayload), posting.contentHash],
  );
  const rawPostingId = rawRes.rows[0]?.id;
  if (!rawPostingId) {
    throw new Error('Failed to persist raw_postings row');
  }

  const companyId = await findOrCreateCompany(db, {
    sourceCompanyId: source.companyId,
    companyName: posting.companyName,
    companyDomain: posting.companyDomain ?? null,
    applyUrl: posting.applyUrl,
  });

  const draft = buildNormalisedDraft(posting, source, companyId, rawPostingId, categoryMap);

  // 1. Check same-source existing job
  const sameSourceJob = await db.query<{ id: string }>(
    `SELECT id FROM public.jobs
     WHERE source_id = $1 AND external_id = $2
     LIMIT 1`,
    [source.id, posting.externalId],
  );

  if (sameSourceJob.rows[0]?.id) {
    const jobId = sameSourceJob.rows[0].id;
    await db.query(
      `UPDATE public.jobs
       SET raw_posting_id = $2,
           category_id = COALESCE($3, category_id),
           title = $4,
           work_type = $5,
           seniority = COALESCE($6, seniority),
           skills = $7::text[],
           hours_min = COALESCE($8, hours_min),
           hours_max = COALESCE($9, hours_max),
           location_policy = $10,
           allowed_countries = $11::text[],
           allowed_regions = $12::text[],
           pay_min = COALESCE($13, pay_min),
           pay_max = COALESCE($14, pay_max),
           currency = COALESCE($15, currency),
           pay_period = COALESCE($16, pay_period),
           pay_source = COALESCE($17, pay_source),
           apply_url = $18,
           source_url = $19,
           posted_at = COALESCE($20, posted_at)
       WHERE id = $1`,
      [
        jobId,
        draft.rawPostingId,
        draft.categoryId,
        draft.title,
        draft.workType,
        draft.seniority,
        draft.skills,
        draft.hoursMin,
        draft.hoursMax,
        draft.locationPolicy,
        draft.allowedCountries,
        draft.allowedRegions,
        draft.payMin,
        draft.payMax,
        draft.currency,
        draft.payPeriod,
        draft.paySource,
        draft.applyUrl,
        draft.sourceUrl,
        draft.postedAt,
      ],
    );
    await enqueueVetTask(db, jobId, posting.contentHash, source.minDelayHours);
    await db.query(`UPDATE public.raw_postings SET processed_at = now() WHERE id = $1`, [
      rawPostingId,
    ]);
    return 'updated';
  }

  // 2. Cross-source dedupe by company + normalized title (prefer employer ATS)
  const candidates = await db.query<{
    id: string;
    title: string;
    source_kind: SourceKind;
  }>(
    `SELECT j.id, j.title, s.kind AS source_kind
     FROM public.jobs j
     JOIN public.sources s ON s.id = j.source_id
     WHERE j.company_id = $1
       AND j.deleted_at IS NULL
       AND j.status NOT IN ('rejected', 'expired', 'withdrawn')`,
    [companyId],
  );

  const incomingNormTitle = normalizeTitleForDedupe(draft.title);
  const dupMatch = candidates.rows.find(
    (c) => normalizeTitleForDedupe(c.title) === incomingNormTitle,
  );

  if (dupMatch) {
    const existingPri = sourcePriority(dupMatch.source_kind);
    const incomingPri = sourcePriority(source.kind);

    if (incomingPri > existingPri) {
      await db.query(
        `UPDATE public.jobs
         SET source_id = $2,
             external_id = $3,
             raw_posting_id = $4,
             apply_url = $5,
             source_url = $6,
             pay_min = COALESCE($7, pay_min),
             pay_max = COALESCE($8, pay_max),
             currency = COALESCE($9, currency),
             pay_period = COALESCE($10, pay_period),
             pay_source = COALESCE($11, pay_source),
             location_policy = $12,
             allowed_countries = $13::text[],
             allowed_regions = $14::text[],
             posted_at = COALESCE($15, posted_at)
         WHERE id = $1`,
        [
          dupMatch.id,
          draft.sourceId,
          draft.externalId,
          draft.rawPostingId,
          draft.applyUrl,
          draft.sourceUrl,
          draft.payMin,
          draft.payMax,
          draft.currency,
          draft.payPeriod,
          draft.paySource,
          draft.locationPolicy,
          draft.allowedCountries,
          draft.allowedRegions,
          draft.postedAt,
        ],
      );
      await enqueueVetTask(db, dupMatch.id, posting.contentHash, source.minDelayHours);
      await db.query(`UPDATE public.raw_postings SET processed_at = now() WHERE id = $1`, [
        rawPostingId,
      ]);
      return 'updated';
    }

    await db.query(`UPDATE public.raw_postings SET processed_at = now() WHERE id = $1`, [
      rawPostingId,
    ]);
    return 'deduped';
  }

  // 3. Insert fresh job row with summary ALWAYS NULL (summary is authored by us in chunk 5/admin)
  const insertedJob = await db.query<{ id: string }>(
    `INSERT INTO public.jobs (
       company_id, source_id, raw_posting_id, category_id, external_id,
       title, slug, summary, work_type, seniority, skills,
       hours_min, hours_max, location_policy, allowed_countries, allowed_regions,
       pay_min, pay_max, currency, pay_period, pay_source,
       apply_url, source_url, posted_at, status
     ) VALUES (
       $1, $2, $3, $4, $5,
       $6, $7, NULL, $8, $9, $10::text[],
       $11, $12, $13, $14::text[], $15::text[],
       $16, $17, $18, $19, $20,
       $21, $22, $23, 'ingested'
     )
     RETURNING id`,
    [
      draft.companyId,
      draft.sourceId,
      draft.rawPostingId,
      draft.categoryId,
      draft.externalId,
      draft.title,
      draft.slug,
      draft.workType,
      draft.seniority,
      draft.skills,
      draft.hoursMin,
      draft.hoursMax,
      draft.locationPolicy,
      draft.allowedCountries,
      draft.allowedRegions,
      draft.payMin,
      draft.payMax,
      draft.currency,
      draft.payPeriod,
      draft.paySource,
      draft.applyUrl,
      draft.sourceUrl,
      draft.postedAt,
    ],
  );
  const newJobId = insertedJob.rows[0]?.id;
  if (!newJobId) {
    throw new Error('Failed to insert normalised jobs row');
  }

  await enqueueVetTask(db, newJobId, posting.contentHash, source.minDelayHours);
  await db.query(`UPDATE public.raw_postings SET processed_at = now() WHERE id = $1`, [
    rawPostingId,
  ]);
  return 'inserted';
}
