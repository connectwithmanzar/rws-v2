import type { JobPublic, PayPeriod, VerificationTier, WorkType } from '../../schemas/jobs';

export interface WorkTypeSeoDef {
  urlSlug: string;
  workType: WorkType;
  label: string;
  heading: string;
}

export const WORK_TYPE_SEO_DEFS: ReadonlyArray<WorkTypeSeoDef> = [
  {
    urlSlug: 'full-time',
    workType: 'full_time',
    label: 'Full-time',
    heading: 'Remote full-time jobs',
  },
  {
    urlSlug: 'part-time',
    workType: 'part_time',
    label: 'Part-time',
    heading: 'Remote part-time jobs',
  },
  {
    urlSlug: 'freelance',
    workType: 'freelance',
    label: 'Freelance & contract',
    heading: 'Remote freelance jobs',
  },
  {
    urlSlug: 'ai-training',
    workType: 'ai_training',
    label: 'AI training & data',
    heading: 'Remote AI training & data jobs',
  },
];

export interface CountrySeoDef {
  slug: string;
  code: string;
  name: string;
}

export const COUNTRY_SEO_LIST: ReadonlyArray<CountrySeoDef> = [
  { slug: 'united-states', code: 'US', name: 'United States' },
  { slug: 'united-kingdom', code: 'GB', name: 'United Kingdom' },
  { slug: 'india', code: 'IN', name: 'India' },
  { slug: 'canada', code: 'CA', name: 'Canada' },
  { slug: 'germany', code: 'DE', name: 'Germany' },
  { slug: 'australia', code: 'AU', name: 'Australia' },
  { slug: 'brazil', code: 'BR', name: 'Brazil' },
  { slug: 'france', code: 'FR', name: 'France' },
  { slug: 'ireland', code: 'IE', name: 'Ireland' },
  { slug: 'japan', code: 'JP', name: 'Japan' },
  { slug: 'mexico', code: 'MX', name: 'Mexico' },
  { slug: 'netherlands', code: 'NL', name: 'Netherlands' },
  { slug: 'nigeria', code: 'NG', name: 'Nigeria' },
  { slug: 'philippines', code: 'PH', name: 'Philippines' },
  { slug: 'poland', code: 'PL', name: 'Poland' },
  { slug: 'portugal', code: 'PT', name: 'Portugal' },
  { slug: 'singapore', code: 'SG', name: 'Singapore' },
  { slug: 'south-africa', code: 'ZA', name: 'South Africa' },
  { slug: 'spain', code: 'ES', name: 'Spain' },
  { slug: 'sweden', code: 'SE', name: 'Sweden' },
];

export function resolveWorkTypeSeo(urlSlug: string): WorkTypeSeoDef | null {
  return WORK_TYPE_SEO_DEFS.find((item) => item.urlSlug === urlSlug.toLowerCase()) ?? null;
}

export function resolveCountrySeo(param: string): {
  def: CountrySeoDef;
  isCanonicalSlug: boolean;
} | null {
  const clean = param.trim().toLowerCase();
  const bySlug = COUNTRY_SEO_LIST.find((c) => c.slug === clean);
  if (bySlug) return { def: bySlug, isCanonicalSlug: true };
  const byCode = COUNTRY_SEO_LIST.find((c) => c.code.toLowerCase() === clean);
  if (byCode) return { def: byCode, isCanonicalSlug: false };
  return null;
}

export function isProgrammaticPageIndexable(params: {
  liveCount: number;
  introApproved: boolean;
}): boolean {
  return params.liveCount >= 3 && params.introApproved;
}

function toAnnualizedUsd(
  amount: number | null,
  currency: string | null,
  period: PayPeriod | null,
): number | null {
  if (amount === null || currency !== 'USD' || period === null) return null;
  switch (period) {
    case 'year':
      return amount;
    case 'month':
      return amount * 12;
    case 'week':
      return amount * 52;
    case 'day':
      return amount * 260;
    case 'hour':
      return amount * 2080;
    case 'task':
    case 'project':
      return null;
    default: {
      const _exhaustive: never = period;
      return _exhaustive;
    }
  }
}

export function computeMedianAnnualPayUsd(jobs: ReadonlyArray<JobPublic>): number | null {
  const values: number[] = [];
  for (const job of jobs) {
    const mid =
      job.payMin !== null && job.payMax !== null
        ? (job.payMin + job.payMax) / 2
        : (job.payMax ?? job.payMin);
    const annualized = toAnnualizedUsd(mid, job.currency, job.payPeriod);
    if (annualized !== null && annualized > 0) {
      values.push(annualized);
    }
  }
  if (values.length === 0) return null;
  values.sort((a, b) => a - b);
  const midIdx = Math.floor(values.length / 2);
  if (values.length % 2 === 1) {
    return Math.round(values[midIdx]!);
  }
  return Math.round((values[midIdx - 1]! + values[midIdx]!) / 2);
}

export interface TopCompanySummary {
  slug: string;
  name: string;
  tier: JobPublic['companyTier'];
  roleCount: number;
}

export function extractTopCompanies(
  jobs: ReadonlyArray<JobPublic>,
  limit = 6,
): TopCompanySummary[] {
  const map = new Map<string, TopCompanySummary>();
  for (const job of jobs) {
    const existing = map.get(job.companySlug);
    if (existing) {
      existing.roleCount += 1;
    } else {
      map.set(job.companySlug, {
        slug: job.companySlug,
        name: job.companyName,
        tier: job.companyTier,
        roleCount: 1,
      });
    }
  }
  return Array.from(map.values())
    .sort((a, b) => b.roleCount - a.roleCount || a.name.localeCompare(b.name))
    .slice(0, limit);
}

export function getLastUpdatedIso(jobs: ReadonlyArray<JobPublic>): string | null {
  let maxTs = -1;
  for (const job of jobs) {
    const candidate = job.approvedAt ?? job.updatedAt ?? job.postedAt;
    if (!candidate) continue;
    const ts = Date.parse(candidate);
    if (!Number.isNaN(ts) && ts > maxTs) {
      maxTs = ts;
    }
  }
  return maxTs > 0 ? new Date(maxTs).toISOString() : null;
}

export function formatVerificationTierLabel(tier: VerificationTier): string {
  switch (tier) {
    case 'A':
      return 'Tier A — Direct employer careers portal or verified corporate domain';
    case 'B':
      return 'Tier B — Reputable remote board source with corroborated domain record';
    case 'C':
      return 'Tier C — Manually reviewed company domain and contact path';
    case 'unverified':
      return 'Pending verification — manual domain check required before approval';
    default: {
      const _exhaustive: never = tier;
      return _exhaustive;
    }
  }
}
