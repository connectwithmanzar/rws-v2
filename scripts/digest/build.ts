import { pathToFileURL } from 'node:url';
import { validateActionsEnv, type RawEnvMap } from '../../src/env';
import {
  buildDefaultDigestIntro,
  buildDefaultDigestSubject,
  formatTelegramChannelDraft,
  formatWhatsAppChannelDraft,
  getIsoWeekStartUtc,
  jobPublicToDigestRole,
  pickWeeklyDigestRoles,
  type DigestCandidateJob,
} from '../../src/lib/digest/format';
import type { DigestRoleItem } from '../../src/schemas/alerts';
import type { LocationPolicy, PayPeriod, VerificationTier, WorkType } from '../../src/schemas/jobs';
import type { WorkerSqlExecutor } from '../ingest/normalise';
import { workerDb } from '../lib/workerDb';

export interface DigestBuildOptions {
  siteOrigin?: string;
  weekStart?: string;
  dateLabel?: string;
  maxRoles?: number;
  geminiApiKey?: string;
  aiModel?: string;
  fetchImpl?: typeof fetch;
}

export interface DigestBuildResult {
  weekStart: string;
  rolesIncluded: number;
  digestIssueCreated: boolean;
  telegramDraftCreated: boolean;
  whatsappDraftCreated: boolean;
}

interface ApprovedJobRow extends Record<string, unknown> {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  work_type: WorkType;
  seniority: string | null;
  category_slug: string | null;
  category_name: string | null;
  skills: string[] | null;
  hours_min: string | number | null;
  hours_max: string | number | null;
  location_policy: LocationPolicy;
  allowed_countries: string[] | null;
  allowed_regions: string[] | null;
  pay_min: string | number | null;
  pay_max: string | number | null;
  currency: string | null;
  pay_period: PayPeriod | null;
  pay_source: string;
  posted_at: string | null;
  approved_at: string | null;
  company_slug: string;
  company_name: string;
  company_domain: string | null;
  company_tier: VerificationTier;
}

async function generateOptionalIntro(params: {
  roles: readonly DigestRoleItem[];
  weekStart: string;
  geminiApiKey?: string;
  aiModel?: string;
  fetchImpl?: typeof fetch;
}): Promise<string> {
  const fallback = buildDefaultDigestIntro(params.roles);
  const apiKey = params.geminiApiKey?.trim();
  if (!apiKey || params.roles.length === 0) {
    return fallback;
  }

  const model = params.aiModel?.trim() || 'gemini-flash-lite-latest';
  const fetcher = params.fetchImpl ?? fetch;

  // Only approved public role titles/types/companies are sent — zero subscriber or PII data.
  const roleSummaryList = params.roles
    .map((r, i) => `${i + 1}. ${r.title} (${r.workTypeLabel}, ${r.payLabel}) at ${r.companyName}`)
    .join('\n');

  const prompt = [
    'Write a crisp, factual 2-sentence intro (max 45 words) for a weekly remote-job newsletter.',
    'Do not exaggerate, promise income, or invent facts not listed below.',
    `Week: ${params.weekStart}`,
    'Roles:',
    roleSummaryList,
  ].join('\n');

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetcher(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 120,
        },
      }),
    });
    if (!res.ok) return fallback;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text || text.length < 20 || text.length > 600) {
      return fallback;
    }
    return text.replace(/\s+/g, ' ');
  } catch {
    return fallback;
  }
}

export async function runDigestBuild(
  exec: WorkerSqlExecutor,
  options: DigestBuildOptions = {},
): Promise<DigestBuildResult> {
  const siteOrigin = (options.siteOrigin ?? 'https://rws.workers.dev').replace(/\/+$/, '');
  const now = new Date();
  const weekStart = options.weekStart ?? getIsoWeekStartUtc(now);
  const dateLabel = options.dateLabel ?? now.toISOString().slice(0, 10);
  const maxRoles = options.maxRoles ?? 8;

  const jobsRes = await exec.query<ApprovedJobRow>(
    `SELECT j.id, j.slug, j.title, j.summary, j.work_type, j.seniority,
            cat.slug AS category_slug, cat.name AS category_name,
            j.skills, j.hours_min, j.hours_max, j.location_policy,
            j.allowed_countries, j.allowed_regions, j.pay_min, j.pay_max,
            j.currency, j.pay_period, j.pay_source, j.posted_at, j.approved_at,
            c.slug AS company_slug, c.name AS company_name, c.domain AS company_domain,
            c.verification_tier AS company_tier
     FROM public.jobs j
     JOIN public.companies c ON c.id = j.company_id
     LEFT JOIN public.categories cat ON cat.id = j.category_id
     WHERE j.status = 'approved'
       AND j.deleted_at IS NULL
       AND j.link_status <> 'dead'
     ORDER BY j.approved_at DESC NULLS LAST, j.created_at DESC
     LIMIT 60`,
  );

  const candidates: DigestCandidateJob[] = jobsRes.rows.map((row) => ({
    id: String(row.id),
    slug: String(row.slug),
    title: String(row.title),
    summary: row.summary ?? null,
    workType: row.work_type,
    locationPolicy: row.location_policy,
    allowedCountries: row.allowed_countries ?? [],
    allowedRegions: row.allowed_regions ?? [],
    payMin: row.pay_min !== null ? Number(row.pay_min) : null,
    payMax: row.pay_max !== null ? Number(row.pay_max) : null,
    currency: row.currency ?? null,
    payPeriod: row.pay_period ?? null,
    postedAt: row.posted_at ? String(row.posted_at) : null,
    approvedAt: row.approved_at ? String(row.approved_at) : null,
    companyName: String(row.company_name),
  }));

  const picked = pickWeeklyDigestRoles(candidates, maxRoles);
  if (picked.length === 0) {
    return {
      weekStart,
      rolesIncluded: 0,
      digestIssueCreated: false,
      telegramDraftCreated: false,
      whatsappDraftCreated: false,
    };
  }

  const digestRoles = picked.map((job) => jobPublicToDigestRole(job, siteOrigin));
  const roleIds = digestRoles.map((r) => r.id);

  let digestIssueCreated = false;
  const existingIssueRes = await exec.query<{ id: string }>(
    `SELECT id
     FROM public.digest_issues
     WHERE week_start = $1::date
       AND status <> 'cancelled'
     LIMIT 1`,
    [weekStart],
  );

  if (existingIssueRes.rows.length === 0) {
    const subject = buildDefaultDigestSubject(weekStart, digestRoles.length);
    const intro = await generateOptionalIntro({
      roles: digestRoles,
      weekStart,
      geminiApiKey: options.geminiApiKey,
      aiModel: options.aiModel,
      fetchImpl: options.fetchImpl,
    });

    await exec.query(
      `INSERT INTO public.digest_issues (week_start, status, subject, intro, job_ids)
       VALUES ($1::date, 'draft', $2::text, $3::text, $4::uuid[])`,
      [weekStart, subject, intro, roleIds],
    );
    digestIssueCreated = true;
  }

  let telegramDraftCreated = false;
  const existingTgRes = await exec.query<{ id: string }>(
    `SELECT id
     FROM public.channel_posts
     WHERE channel = 'telegram'
       AND status <> 'cancelled'
       AND created_at >= $1::timestamptz
     LIMIT 1`,
    [`${weekStart}T00:00:00Z`],
  );

  if (existingTgRes.rows.length === 0) {
    const tgBody = formatTelegramChannelDraft(digestRoles, siteOrigin, dateLabel);
    await exec.query(
      `INSERT INTO public.channel_posts (channel, status, body, job_ids)
       VALUES ('telegram', 'draft', $1::text, $2::uuid[])`,
      [tgBody, roleIds.slice(0, 5)],
    );
    telegramDraftCreated = true;
  }

  let whatsappDraftCreated = false;
  const existingWaRes = await exec.query<{ id: string }>(
    `SELECT id
     FROM public.channel_posts
     WHERE channel = 'whatsapp'
       AND status <> 'cancelled'
       AND created_at >= $1::timestamptz
     LIMIT 1`,
    [`${weekStart}T00:00:00Z`],
  );

  if (existingWaRes.rows.length === 0) {
    const waBody = formatWhatsAppChannelDraft(digestRoles, siteOrigin, dateLabel);
    await exec.query(
      `INSERT INTO public.channel_posts (channel, status, body, job_ids)
       VALUES ('whatsapp', 'draft', $1::text, $2::uuid[])`,
      [waBody, roleIds.slice(0, 5)],
    );
    whatsappDraftCreated = true;
  }

  return {
    weekStart,
    rolesIncluded: digestRoles.length,
    digestIssueCreated,
    telegramDraftCreated,
    whatsappDraftCreated,
  };
}

function parseCliArgs(argv: readonly string[]): { target?: 'main' | 'preview' } {
  let target: 'main' | 'preview' | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--target') {
      const next = argv[i + 1];
      if (next === 'main' || next === 'preview') {
        target = next;
        i += 1;
      }
    }
  }
  return { target };
}

async function main(): Promise<void> {
  const args = parseCliArgs(process.argv.slice(2));
  const rawEnv = process.env as RawEnvMap;
  const env = validateActionsEnv(rawEnv);
  const handle = await workerDb({ env: rawEnv, target: args.target });

  try {
    const summary = await runDigestBuild(handle.pool, {
      siteOrigin: typeof rawEnv.PUBLIC_SITE_URL === 'string' ? rawEnv.PUBLIC_SITE_URL : undefined,
      geminiApiKey: env.GEMINI_API_KEY,
      aiModel: env.AI_MODEL,
    });
    console.info(
      JSON.stringify({ event: 'digest_build_complete', target: handle.target, ...summary }),
    );
  } finally {
    await handle.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(JSON.stringify({ event: 'digest_build_failed', error: (err as Error).message }));
    process.exitCode = 1;
  });
}
