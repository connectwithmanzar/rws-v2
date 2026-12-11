import type {
  CategoryPublic,
  JobFilters,
  JobListResponse,
  JobPublic,
  PayPeriod,
} from '../../schemas/jobs';

const PREVIEW_CATEGORIES: CategoryPublic[] = [
  { slug: 'software-engineering', name: 'Software Engineering', sortOrder: 1, liveRoles: 6 },
  { slug: 'design-ux', name: 'Design & UX', sortOrder: 2, liveRoles: 3 },
  { slug: 'product-management', name: 'Product Management', sortOrder: 3, liveRoles: 2 },
  { slug: 'data-analytics', name: 'Data & Analytics', sortOrder: 4, liveRoles: 2 },
  { slug: 'ai-training-data', name: 'AI Training & Data', sortOrder: 5, liveRoles: 5 },
  { slug: 'customer-support', name: 'Customer Support', sortOrder: 6, liveRoles: 3 },
  { slug: 'writing-content', name: 'Writing & Content', sortOrder: 7, liveRoles: 2 },
  { slug: 'operations-admin', name: 'Operations & Admin', sortOrder: 8, liveRoles: 2 },
];

function makeUuid(index: number): string {
  const suffix = String(index).padStart(12, '0');
  return `70000000-0000-4000-8000-${suffix}`;
}

function isoDaysAgo(daysAgo: number): string {
  const d = new Date('2026-12-11T12:00:00.000Z');
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString();
}

const PREVIEW_JOBS_DATA: JobPublic[] = [
  {
    id: makeUuid(1),
    slug: 'staff-distributed-systems-engineer-sample',
    title: 'Staff Distributed Systems Engineer (TypeScript & Postgres)',
    summary:
      'Architect asynchronous PostgreSQL ingestion pipelines and resilient Cloudflare edge workers with transparent base compensation.',
    workType: 'full_time',
    seniority: 'lead',
    skills: ['TypeScript', 'PostgreSQL', 'Cloudflare Workers', 'Node.js'],
    hoursMin: 40,
    hoursMax: 40,
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    tzMinOffset: null,
    tzMaxOffset: null,
    payMin: 165000,
    payMax: 205000,
    currency: 'USD',
    payPeriod: 'year',
    paySource: 'posting',
    applyUrl: 'https://boards.greenhouse.io/sample-co-1/jobs/1',
    sourceUrl: 'https://boards.greenhouse.io/sample-co-1/jobs/1',
    postedAt: isoDaysAgo(1),
    validThrough: null,
    approvedAt: isoDaysAgo(1),
    updatedAt: isoDaysAgo(1),
    riskBand: 'low',
    linkCheckedAt: isoDaysAgo(0),
    companyId: makeUuid(101),
    companySlug: 'sample-co-1',
    companyName: 'Northstar Systems',
    companyDomain: 'northstar.example',
    companyTier: 'A',
    categorySlug: 'software-engineering',
    categoryName: 'Software Engineering',
    sourceName: 'Greenhouse ATS',
    sourceKind: 'greenhouse_board',
    sourceAttribution: 'Found on Greenhouse ATS',
  },
  {
    id: makeUuid(2),
    slug: 'ai-code-evaluation-specialist-python-ts',
    title: 'Part-Time AI Code Evaluation Specialist (Python & TypeScript)',
    summary:
      'Review multi-turn TypeScript and Python coding benchmarks asynchronously 15–25 hours per week with flexible daily blocks.',
    workType: 'ai_training',
    seniority: 'mid',
    skills: ['Python', 'TypeScript', 'SQL', 'Code Review'],
    hoursMin: 15,
    hoursMax: 25,
    locationPolicy: 'countries',
    allowedCountries: ['US', 'CA', 'GB', 'IN'],
    allowedRegions: [],
    tzMinOffset: null,
    tzMaxOffset: null,
    payMin: 45,
    payMax: 65,
    currency: 'USD',
    payPeriod: 'hour',
    paySource: 'posting',
    applyUrl: 'https://jobs.lever.co/sample-co-2/2',
    sourceUrl: 'https://jobs.lever.co/sample-co-2/2',
    postedAt: isoDaysAgo(2),
    validThrough: null,
    approvedAt: isoDaysAgo(2),
    updatedAt: isoDaysAgo(2),
    riskBand: 'low',
    linkCheckedAt: isoDaysAgo(0),
    companyId: makeUuid(102),
    companySlug: 'sample-co-2',
    companyName: 'Verity Labs',
    companyDomain: 'veritylabs.example',
    companyTier: 'A',
    categorySlug: 'ai-training-data',
    categoryName: 'AI Training & Data',
    sourceName: 'Lever ATS',
    sourceKind: 'lever_board',
    sourceAttribution: 'Found on Lever ATS',
  },
  {
    id: makeUuid(3),
    slug: 'freelance-accessibility-auditor-wcag',
    title: 'Freelance Accessibility Auditor (WCAG 2.2 AA)',
    summary:
      'Conduct screen-reader and keyboard navigation audits across public web products on scoped 10–20h weekly engagements.',
    workType: 'freelance',
    seniority: 'senior',
    skills: ['Accessibility', 'WCAG', 'HTML', 'Playwright'],
    hoursMin: 10,
    hoursMax: 20,
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    tzMinOffset: null,
    tzMaxOffset: null,
    payMin: 75,
    payMax: 95,
    currency: 'USD',
    payPeriod: 'hour',
    paySource: 'posting',
    applyUrl: 'https://jobs.ashbyhq.com/sample-co-3/3',
    sourceUrl: 'https://jobs.ashbyhq.com/sample-co-3/3',
    postedAt: isoDaysAgo(3),
    validThrough: null,
    approvedAt: isoDaysAgo(3),
    updatedAt: isoDaysAgo(3),
    riskBand: 'low',
    linkCheckedAt: isoDaysAgo(0),
    companyId: makeUuid(103),
    companySlug: 'sample-co-3',
    companyName: 'A11y Guild',
    companyDomain: 'a11yguild.example',
    companyTier: 'A',
    categorySlug: 'design-ux',
    categoryName: 'Design & UX',
    sourceName: 'Ashby ATS',
    sourceKind: 'ashby_board',
    sourceAttribution: 'Found on Ashby ATS',
  },
  {
    id: makeUuid(4),
    slug: 'part-time-customer-support-lead-emea',
    title: 'Part-Time Technical Customer Support Specialist',
    summary:
      'Handle async developer tickets, reproduce API edge cases, and maintain knowledge-base guides 20–24 hours per week.',
    workType: 'part_time',
    seniority: 'mid',
    skills: ['Customer Support', 'SQL', 'API Debugging', 'Technical Writing'],
    hoursMin: 20,
    hoursMax: 24,
    locationPolicy: 'regions',
    allowedCountries: [],
    allowedRegions: ['EMEA'],
    tzMinOffset: 0,
    tzMaxOffset: 180,
    payMin: 34,
    payMax: 42,
    currency: 'EUR',
    payPeriod: 'hour',
    paySource: 'posting',
    applyUrl: 'https://remotive.com/remote-jobs/support/4',
    sourceUrl: 'https://remotive.com/remote-jobs/support/4',
    postedAt: isoDaysAgo(4),
    validThrough: null,
    approvedAt: isoDaysAgo(4),
    updatedAt: isoDaysAgo(4),
    riskBand: 'low',
    linkCheckedAt: isoDaysAgo(0),
    companyId: makeUuid(104),
    companySlug: 'sample-co-4',
    companyName: 'Meridian Cloud Ops',
    companyDomain: 'meridiancloud.example',
    companyTier: 'B',
    categorySlug: 'customer-support',
    categoryName: 'Customer Support',
    sourceName: 'Remotive API',
    sourceKind: 'remotive_api',
    sourceAttribution: 'Found on Remotive',
  },
  {
    id: makeUuid(5),
    slug: 'senior-product-designer-design-systems',
    title: 'Senior Product Designer (Design Systems)',
    summary:
      'Lead flat token-based interface design systems across Astro and React web applications globally with async critiques.',
    workType: 'full_time',
    seniority: 'senior',
    skills: ['Figma', 'Design Systems', 'CSS', 'Accessibility'],
    hoursMin: 40,
    hoursMax: 40,
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    tzMinOffset: null,
    tzMaxOffset: null,
    payMin: null,
    payMax: null,
    currency: null,
    payPeriod: null,
    paySource: null,
    applyUrl: 'https://boards.greenhouse.io/sample-co-5/jobs/5',
    sourceUrl: 'https://boards.greenhouse.io/sample-co-5/jobs/5',
    postedAt: isoDaysAgo(5),
    validThrough: null,
    approvedAt: isoDaysAgo(5),
    updatedAt: isoDaysAgo(5),
    riskBand: 'low',
    linkCheckedAt: isoDaysAgo(0),
    companyId: makeUuid(105),
    companySlug: 'sample-co-5',
    companyName: 'Quartz Studio',
    companyDomain: 'quartzstudio.example',
    companyTier: 'A',
    categorySlug: 'design-ux',
    categoryName: 'Design & UX',
    sourceName: 'Greenhouse ATS',
    sourceKind: 'greenhouse_board',
    sourceAttribution: 'Found on Greenhouse ATS',
  },
];

// Expand deterministically to 25 preview roles so pagination (> 20) & multi-filter tests work out of the box.
const EXTRA_ROLES: JobPublic[] = Array.from({ length: 20 }, (_, idx) => {
  const num = idx + 6;
  const workTypes: JobPublic['workType'][] = ['full_time', 'part_time', 'freelance', 'ai_training'];
  const wt = workTypes[idx % workTypes.length]!;
  const cats = PREVIEW_CATEGORIES;
  const cat = cats[idx % cats.length]!;
  const isHourly = wt !== 'full_time';
  const countriesByRow = [['US', 'CA'], ['GB', 'DE', 'NL'], ['IN', 'SG'], []];
  const allowedCountries = countriesByRow[idx % countriesByRow.length]!;
  const locationPolicy: JobPublic['locationPolicy'] =
    allowedCountries.length === 0 ? 'anywhere' : 'countries';

  return {
    id: makeUuid(num),
    slug: `vetted-preview-role-${num}`,
    title: `${cat.name} Specialist #${num} (${wt.replace('_', ' ')})`,
    summary: `Remote ${wt.replace('_', ' ')} opening in ${cat.name} with asynchronous documentation and clear compensation.`,
    workType: wt,
    seniority: idx % 3 === 0 ? 'senior' : 'mid',
    skills: ['TypeScript', 'PostgreSQL', 'Async Writing', cat.name.split(' ')[0] ?? 'Remote'],
    hoursMin: isHourly ? 15 : 40,
    hoursMax: isHourly ? 25 : 40,
    locationPolicy,
    allowedCountries,
    allowedRegions: [],
    tzMinOffset: -300,
    tzMaxOffset: 330,
    payMin: isHourly ? 35 + idx * 2 : 95000 + idx * 3000,
    payMax: isHourly ? 50 + idx * 2 : 120000 + idx * 3000,
    currency: 'USD',
    payPeriod: isHourly ? 'hour' : 'year',
    paySource: 'posting',
    applyUrl: `https://boards.greenhouse.io/sample-co-${(idx % 5) + 1}/jobs/${num}`,
    sourceUrl: `https://boards.greenhouse.io/sample-co-${(idx % 5) + 1}/jobs/${num}`,
    postedAt: isoDaysAgo((idx % 25) + 1),
    validThrough: null,
    approvedAt: isoDaysAgo((idx % 25) + 1),
    updatedAt: isoDaysAgo((idx % 25) + 1),
    riskBand: 'low',
    linkCheckedAt: isoDaysAgo(0),
    companyId: makeUuid(100 + ((idx % 5) + 1)),
    companySlug: `sample-co-${(idx % 5) + 1}`,
    companyName: `Sample Partner ${(idx % 5) + 1}`,
    companyDomain: `sample-co-${(idx % 5) + 1}.example`,
    companyTier: idx % 2 === 0 ? 'A' : 'B',
    categorySlug: cat.slug,
    categoryName: cat.name,
    sourceName: 'Greenhouse ATS',
    sourceKind: 'greenhouse_board',
    sourceAttribution: 'Found on Greenhouse ATS',
  };
});

const ALL_PREVIEW_JOBS: JobPublic[] = [...PREVIEW_JOBS_DATA, ...EXTRA_ROLES];

const previewClickLog: Array<{ jobId: string; channel: string; country: string | null }> = [];

function annualizePay(amount: number | null, period: PayPeriod | null): number {
  if (amount === null || period === null) return 0;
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
      return 0;
    default: {
      const _exhaustive: never = period;
      return _exhaustive;
    }
  }
}

export function filterPreviewJobs(filters: JobFilters): JobListResponse {
  const referenceNow = Date.parse('2026-12-11T12:00:00.000Z');
  const activeWorkTypes =
    filters.workTypes && filters.workTypes.length > 0
      ? filters.workTypes
      : filters.workType
        ? [filters.workType]
        : [];

  let items = ALL_PREVIEW_JOBS.filter((job) => {
    if (filters.q) {
      const qLower = filters.q.toLowerCase();
      const haystack =
        `${job.title} ${job.companyName} ${job.summary ?? ''} ${job.skills.join(' ')}`.toLowerCase();
      if (!qLower.split(/\s+/).every((tok) => haystack.includes(tok))) return false;
    }
    if (activeWorkTypes.length > 0 && !activeWorkTypes.includes(job.workType)) {
      return false;
    }
    if (filters.category && job.categorySlug !== filters.category) {
      return false;
    }
    if (filters.company && job.companySlug !== filters.company) {
      return false;
    }
    if (filters.country) {
      if (job.locationPolicy !== 'anywhere' && !job.allowedCountries.includes(filters.country)) {
        return false;
      }
    }
    if (filters.payStated === true && job.payMin === null && job.payMax === null) {
      return false;
    }
    if (filters.payMin !== undefined && filters.payMin > 0) {
      const period = filters.payPeriod ?? 'year';
      const targetMult = annualizePay(filters.payMin, period);
      if (period === 'task' || period === 'project') {
        if (job.payPeriod !== period || (job.payMax ?? job.payMin ?? 0) < filters.payMin) {
          return false;
        }
      } else {
        const jobAnnual = annualizePay(job.payMax ?? job.payMin, job.payPeriod);
        if (jobAnnual < targetMult) return false;
      }
    }
    if (filters.postedDays !== undefined && job.postedAt) {
      const ageDays = (referenceNow - Date.parse(job.postedAt)) / 86_400_000;
      if (ageDays > filters.postedDays) return false;
    }
    if (
      filters.hoursMax !== undefined &&
      job.hoursMax !== null &&
      job.hoursMax > filters.hoursMax
    ) {
      return false;
    }
    return true;
  });

  switch (filters.sort) {
    case 'newest':
      items = [...items].sort(
        (a, b) => Date.parse(b.postedAt ?? '') - Date.parse(a.postedAt ?? ''),
      );
      break;
    case 'pay_desc':
      items = [...items].sort(
        (a, b) =>
          annualizePay(b.payMax ?? b.payMin, b.payPeriod) -
          annualizePay(a.payMax ?? a.payMin, a.payPeriod),
      );
      break;
    case 'hours_asc':
      items = [...items].sort(
        (a, b) => (a.hoursMax ?? a.hoursMin ?? 999) - (b.hoursMax ?? b.hoursMin ?? 999),
      );
      break;
    default: {
      const _exhaustive: never = filters.sort;
      return _exhaustive;
    }
  }

  const total = items.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / filters.pageSize);
  const start = (filters.page - 1) * filters.pageSize;
  const pageItems = items.slice(start, start + filters.pageSize);

  return {
    items: pageItems,
    total,
    page: filters.page,
    pageSize: filters.pageSize,
    totalPages,
  };
}

export function listPreviewCategories(): CategoryPublic[] {
  return PREVIEW_CATEGORIES;
}

export function trackPreviewClick(
  jobId: string,
  channel: string,
  country: string | null,
): string | null {
  const match = ALL_PREVIEW_JOBS.find((j) => j.id === jobId);
  if (!match) return null;
  previewClickLog.push({ jobId, channel, country });
  return match.applyUrl;
}

export function getPreviewClickCount(): number {
  return previewClickLog.length;
}
