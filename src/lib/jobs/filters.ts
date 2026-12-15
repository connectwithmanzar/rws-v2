import {
  JobFiltersSchema,
  JobSortSchema,
  PayPeriodSchema,
  WorkTypeSchema,
  type JobFilters,
  type JobPublic,
  type JobSort,
  type PayPeriod,
  type WorkType,
} from '../../schemas/jobs';

export const WORK_TYPE_LABELS: Record<WorkType, string> = {
  full_time: 'Full-time',
  part_time: 'Part-time',
  freelance: 'Freelance',
  ai_training: 'AI training',
};

export const PAY_PERIOD_LABELS: Record<PayPeriod, string> = {
  hour: '/ hour',
  task: '/ task',
  day: '/ day',
  week: '/ week',
  month: '/ month',
  year: '/ year',
  project: '/ project',
};

export const COUNTRY_OPTIONS: ReadonlyArray<{ code: string; name: string }> = [
  { code: 'AU', name: 'Australia' },
  { code: 'BR', name: 'Brazil' },
  { code: 'CA', name: 'Canada' },
  { code: 'FR', name: 'France' },
  { code: 'DE', name: 'Germany' },
  { code: 'IN', name: 'India' },
  { code: 'IE', name: 'Ireland' },
  { code: 'JP', name: 'Japan' },
  { code: 'MX', name: 'Mexico' },
  { code: 'NL', name: 'Netherlands' },
  { code: 'NG', name: 'Nigeria' },
  { code: 'PH', name: 'Philippines' },
  { code: 'PL', name: 'Poland' },
  { code: 'PT', name: 'Portugal' },
  { code: 'SG', name: 'Singapore' },
  { code: 'ZA', name: 'South Africa' },
  { code: 'ES', name: 'Spain' },
  { code: 'SE', name: 'Sweden' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'US', name: 'United States' },
];

/**
 * Safely parses URLSearchParams into validated JobFilters.
 * Invalid values are silently dropped (never throws or returns HTTP 500).
 */
export function parseJobSearchParams(searchParams: URLSearchParams): JobFilters {
  const rawQ = searchParams.get('q')?.trim();
  const qRes = rawQ ? JobFiltersSchema.shape.q.safeParse(rawQ) : null;

  const typeTokens = searchParams
    .getAll('type')
    .flatMap((entry) => entry.split(','))
    .map((token) => token.trim())
    .filter(Boolean);

  const workTypesSet = new Set<WorkType>();
  for (const token of typeTokens) {
    const parsed = WorkTypeSchema.safeParse(token);
    if (parsed.success) {
      workTypesSet.add(parsed.data);
    }
  }
  const workTypes = Array.from(workTypesSet);

  const rawCategory = searchParams.get('category')?.trim().toLowerCase();
  const catRes = rawCategory ? JobFiltersSchema.shape.category.safeParse(rawCategory) : null;

  const rawCompany = searchParams.get('company')?.trim().toLowerCase();
  const compRes = rawCompany ? JobFiltersSchema.shape.company.safeParse(rawCompany) : null;

  const rawCountry = searchParams.get('country')?.trim().toUpperCase();
  const countryRes = rawCountry ? JobFiltersSchema.shape.country.safeParse(rawCountry) : null;

  const rawPayMin = searchParams.get('pay_min')?.trim();
  const payMinNum = rawPayMin !== undefined && rawPayMin !== '' ? Number(rawPayMin) : NaN;
  const payMinRes = Number.isFinite(payMinNum)
    ? JobFiltersSchema.shape.payMin.safeParse(payMinNum)
    : null;

  const rawPeriod = searchParams.get('period')?.trim().toLowerCase();
  const periodRes = rawPeriod ? PayPeriodSchema.safeParse(rawPeriod) : null;

  const rawPayStated = searchParams.get('pay_stated')?.trim().toLowerCase();
  const payStated =
    rawPayStated === '1' || rawPayStated === 'true'
      ? true
      : rawPayStated === '0' || rawPayStated === 'false'
        ? false
        : undefined;

  const rawHoursMax = searchParams.get('hours_max')?.trim();
  const hoursNum = rawHoursMax !== undefined && rawHoursMax !== '' ? Number(rawHoursMax) : NaN;
  const hoursRes = Number.isFinite(hoursNum)
    ? JobFiltersSchema.shape.hoursMax.safeParse(hoursNum)
    : null;

  const rawPosted = searchParams.get('posted')?.trim();
  const postedNum = rawPosted !== undefined && rawPosted !== '' ? Number(rawPosted) : NaN;
  const postedDays =
    postedNum === 7 || postedNum === 14 || postedNum === 30 ? postedNum : undefined;

  const rawSort = searchParams.get('sort')?.trim().toLowerCase();
  const normalizedSort = rawSort === 'pay' ? 'pay_desc' : rawSort;
  const sortRes = normalizedSort ? JobSortSchema.safeParse(normalizedSort) : null;
  const sort: JobSort = sortRes?.success ? sortRes.data : 'newest';

  const rawPage = searchParams.get('page')?.trim();
  const pageNum = rawPage !== undefined && rawPage !== '' ? Number(rawPage) : NaN;
  const pageRes = Number.isFinite(pageNum) ? JobFiltersSchema.shape.page.safeParse(pageNum) : null;

  const rawPageSize = searchParams.get('page_size')?.trim() ?? searchParams.get('pageSize')?.trim();
  const pageSizeNum = rawPageSize !== undefined && rawPageSize !== '' ? Number(rawPageSize) : NaN;
  const pageSizeRes = Number.isFinite(pageSizeNum)
    ? JobFiltersSchema.shape.pageSize.safeParse(pageSizeNum)
    : null;

  return {
    q: qRes?.success && qRes.data ? qRes.data : undefined,
    workTypes: workTypes.length > 0 ? workTypes : undefined,
    workType: workTypes.length === 1 ? workTypes[0] : undefined,
    category: catRes?.success ? catRes.data : undefined,
    company: compRes?.success ? compRes.data : undefined,
    country: countryRes?.success ? countryRes.data : undefined,
    payStated,
    payMin: payMinRes?.success && (payMinRes.data ?? 0) > 0 ? payMinRes.data : undefined,
    payPeriod:
      payMinRes?.success && (payMinRes.data ?? 0) > 0
        ? periodRes?.success
          ? periodRes.data
          : 'year'
        : undefined,
    hoursMax: hoursRes?.success ? hoursRes.data : undefined,
    postedDays,
    sort,
    page: pageRes?.success ? pageRes.data : 1,
    pageSize: pageSizeRes?.success ? pageSizeRes.data : 20,
  };
}

export function serializeJobSearchParams(filters: JobFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);

  const types =
    filters.workTypes && filters.workTypes.length > 0
      ? filters.workTypes
      : filters.workType
        ? [filters.workType]
        : [];
  for (const wt of types) {
    params.append('type', wt);
  }

  if (filters.category) params.set('category', filters.category);
  if (filters.company) params.set('company', filters.company);
  if (filters.country) params.set('country', filters.country);
  if (filters.payStated === true) params.set('pay_stated', '1');
  if (filters.payMin !== undefined && filters.payMin > 0) {
    params.set('pay_min', String(filters.payMin));
    if (filters.payPeriod) params.set('period', filters.payPeriod);
  }
  if (filters.hoursMax !== undefined) params.set('hours_max', String(filters.hoursMax));
  if (filters.postedDays !== undefined) params.set('posted', String(filters.postedDays));
  if (filters.sort && filters.sort !== 'newest') params.set('sort', filters.sort);
  if (filters.page > 1) params.set('page', String(filters.page));
  return params;
}

export function hasActiveJobFilters(filters: JobFilters): boolean {
  const typesCount = filters.workTypes?.length ?? (filters.workType ? 1 : 0);
  return Boolean(
    filters.q ||
    typesCount > 0 ||
    filters.category ||
    filters.company ||
    filters.country ||
    filters.payStated !== undefined ||
    (filters.payMin !== undefined && filters.payMin > 0) ||
    filters.hoursMax !== undefined ||
    filters.postedDays !== undefined ||
    filters.sort !== 'newest' ||
    filters.page > 1,
  );
}

function formatMoneyAmount(amount: number, currency: string): string {
  const formatted =
    amount >= 1000 && Number.isInteger(amount) && amount % 1000 === 0
      ? `${amount / 1000}k`
      : amount.toLocaleString('en-US', { maximumFractionDigits: 2 });

  if (currency === 'USD') return `$${formatted}`;
  if (currency === 'EUR') return `€${formatted}`;
  if (currency === 'GBP') return `£${formatted}`;
  return `${currency} ${formatted}`;
}

export function formatPayDisplay(
  job: Pick<JobPublic, 'payMin' | 'payMax' | 'currency' | 'payPeriod'>,
): {
  text: string;
  isMissing: boolean;
} {
  if ((job.payMin === null && job.payMax === null) || !job.payPeriod) {
    return { text: 'Pay not stated', isMissing: true };
  }
  const currency = job.currency ?? 'USD';
  const unit = PAY_PERIOD_LABELS[job.payPeriod];

  if (job.payMin !== null && job.payMax !== null && job.payMin !== job.payMax) {
    return {
      text: `${formatMoneyAmount(job.payMin, currency)} – ${formatMoneyAmount(job.payMax, currency)} ${unit}`,
      isMissing: false,
    };
  }
  const single = job.payMax ?? job.payMin ?? 0;
  return {
    text: `${formatMoneyAmount(single, currency)} ${unit}`,
    isMissing: false,
  };
}

export function formatLocationRule(
  job: Pick<JobPublic, 'locationPolicy' | 'allowedCountries' | 'allowedRegions'>,
): string {
  switch (job.locationPolicy) {
    case 'anywhere':
      return 'Anywhere globally';
    case 'countries': {
      if (job.allowedCountries.length === 0) return 'Selected countries';
      const head = job.allowedCountries.slice(0, 4).join(', ');
      const rest = job.allowedCountries.length - 4;
      return rest > 0 ? `${head} +${rest}` : head;
    }
    case 'regions':
      return job.allowedRegions.length > 0
        ? `Regions: ${job.allowedRegions.join(', ')}`
        : 'Regional remote';
    case 'timezones':
      return 'Timezone overlap';
    case 'unknown':
      return 'Remote (check posting)';
    default: {
      const _exhaustive: never = job.locationPolicy;
      return _exhaustive;
    }
  }
}

export function formatHoursLabel(
  job: Pick<JobPublic, 'hoursMin' | 'hoursMax' | 'workType'>,
): string | null {
  if (job.hoursMin !== null && job.hoursMax !== null) {
    return job.hoursMin === job.hoursMax
      ? `${job.hoursMin}h / week`
      : `${job.hoursMin}–${job.hoursMax}h / week`;
  }
  if (job.hoursMax !== null) return `Up to ${job.hoursMax}h / week`;
  if (job.hoursMin !== null) return `${job.hoursMin}+ h / week`;
  if (job.workType === 'full_time') return 'Full-time hours';
  return null;
}

export function formatRelativeAge(isoDate: string | null, nowMs: number = Date.now()): string {
  if (!isoDate) return 'Recently checked';
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return 'Recently checked';
  const diffDays = Math.max(0, Math.floor((nowMs - ts) / 86_400_000));
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return '1d ago';
  if (diffDays < 14) return `${diffDays}d ago`;
  const weeks = Math.floor(diffDays / 7);
  return `${weeks}w ago`;
}

export function getCompanyInitials(companyName: string): string {
  const words = companyName
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'RW';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ''}${words[1]![0] ?? ''}`.toUpperCase();
}
