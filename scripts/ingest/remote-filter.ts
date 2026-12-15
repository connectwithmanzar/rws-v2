import crypto from 'node:crypto';
import type { LocationPolicy, PayPeriod, Seniority, WorkType } from '../../src/schemas/jobs';

export const SHARED_BOARD_HOSTS = new Set([
  'boards.greenhouse.io',
  'job-boards.greenhouse.io',
  'boards-api.greenhouse.io',
  'jobs.lever.co',
  'api.lever.co',
  'jobs.ashbyhq.com',
  'api.ashbyhq.com',
  'remotive.com',
  'remoteok.com',
  'apply.workable.com',
  'jobs.workable.com',
  'jobs.smartrecruiters.com',
  'careers.breezy.hr',
  'bamboohr.com',
  'myworkdayjobs.com',
  'icims.com',
]);

const NON_REMOTE_PHRASES = [
  /\bon[-\s]?site\b/i,
  /\bin[-\s]?office\b/i,
  /\bhybrid\b/i,
  /\bno\s+remote\b/i,
  /\bnot\s+remote\b/i,
  /\bwork\s+from\s+office\b/i,
  /\bmust\s+(?:live|relocate)\s+(?:in|to)\b/i,
  /\bcommute\s+to\s+office\b/i,
];

const POSITIVE_REMOTE_PHRASES = [
  /\bremote\b/i,
  /\banywhere\b/i,
  /\bwork\s+from\s+home\b/i,
  /\bwfh\b/i,
  /\bfully\s+distributed\b/i,
  /\bdistributed\s+team\b/i,
];

export interface RemoteFilterInput {
  title: string;
  locationText?: string | null;
  workplaceType?: string | null;
  isRemoteFlag?: boolean | null;
  boardIsRemoteOnly?: boolean;
}

export function isRemotePosting(input: RemoteFilterInput): boolean {
  if (input.isRemoteFlag === false) return false;

  const wp = (input.workplaceType ?? '').trim().toLowerCase();
  if (wp === 'onsite' || wp === 'on_site' || wp === 'on-site' || wp === 'hybrid') {
    return false;
  }
  if (wp === 'remote' || input.isRemoteFlag === true) {
    // Still guard against contradictory "on-site only" title/location
    if (
      NON_REMOTE_PHRASES.some(
        (re) => re.test(input.title) || (input.locationText ? re.test(input.locationText) : false),
      )
    ) {
      return false;
    }
    return true;
  }

  const combined = `${input.title} ${input.locationText ?? ''}`;
  const hasExplicitRemote = POSITIVE_REMOTE_PHRASES.some((re) => re.test(combined));
  const hasNonRemote = NON_REMOTE_PHRASES.some((re) => re.test(combined));

  if (hasNonRemote && !/\bremote\s+or\s+hybrid\b/i.test(combined)) {
    return false;
  }

  if (input.boardIsRemoteOnly) {
    return !hasNonRemote;
  }

  return hasExplicitRemote;
}

export function stripHtmlToPlainText(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function canonicalContentHash(parts: {
  title: string;
  companyName: string;
  applyUrl: string;
  locationText?: string | null;
  salaryText?: string | null;
  descriptionText?: string | null;
}): string {
  const payload = JSON.stringify([
    parts.title.trim(),
    parts.companyName.trim(),
    parts.applyUrl.trim(),
    (parts.locationText ?? '').trim(),
    (parts.salaryText ?? '').trim(),
    (parts.descriptionText ?? '').trim().slice(0, 8000),
  ]);
  return crypto.createHash('sha256').update(payload).digest('hex');
}

export function slugify(input: string, maxLen = 80): string {
  const cleaned = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
  const sliced = cleaned.slice(0, maxLen).replace(/-+$/g, '');
  return sliced.length > 0 ? sliced : 'role';
}

export function normalizeTitleForDedupe(title: string): string {
  return title
    .toLowerCase()
    .replace(/\((?:remote|worldwide|global|us|uk|eu|emea|apac|latam|anywhere)[^)]*\)/gi, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\b(?:remote|worldwide|global|full[\s-]?time|part[\s-]?time)\b/gi, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function extractDomainFromUrl(urlStr: string | null | undefined): string | null {
  if (!urlStr) return null;
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) return null;
    if (SHARED_BOARD_HOSTS.has(host)) return null;
    // Also exclude subdomains of common ATS providers
    for (const shared of SHARED_BOARD_HOSTS) {
      if (host.endsWith(`.${shared}`)) return null;
    }
    return host;
  } catch {
    return null;
  }
}

export function classifyWorkType(
  title: string,
  hint?: string | null,
  text?: string | null,
): WorkType {
  const combined = `${title} ${hint ?? ''} ${(text ?? '').slice(0, 1200)}`.toLowerCase();
  if (
    /\b(ai[\s-]?train|data[\s-]?annotat|rlhf|model[\s-]?evaluat|prompt[\s-]?evaluat|search[\s-]?quality[\s-]?rater|ai[\s-]?tutor|coding[\s-]?evaluat)\b/.test(
      combined,
    )
  ) {
    return 'ai_training';
  }
  if (/\b(freelance|contractor|contract|project[\s-]?based|1099|consultant)\b/.test(combined)) {
    return 'freelance';
  }
  if (/\b(part[\s-]?time|20\s*h|15\s*h|hours\/week|flexible\s+hours)\b/.test(combined)) {
    return 'part_time';
  }
  return 'full_time';
}

export function classifySeniority(title: string): Seniority | null {
  const t = title.toLowerCase();
  if (/\b(staff|principal|lead|head|director|vp|chief|distinguished|architect)\b/.test(t)) {
    return 'lead';
  }
  if (/\b(senior|sr\.?|iii)\b/.test(t)) {
    return 'senior';
  }
  if (/\b(junior|jr\.?|entry|intern|associate|graduate|trainee|i)\b/.test(t)) {
    return 'entry';
  }
  if (/\b(mid[\s-]?level|ii)\b/.test(t)) {
    return 'mid';
  }
  return null;
}

const CATEGORY_PATTERNS: Array<{ slug: string; pattern: RegExp }> = [
  {
    slug: 'ai-training-data',
    pattern:
      /\b(ai\s*train|annotat|rlhf|rater|evaluat|llm\s*tutor|data\s*label|linguist|prompt\s*engineer)\b/i,
  },
  {
    slug: 'research-participant',
    pattern: /\b(user\s*study|research\s*participant|paid\s*study|usability\s*tester)\b/i,
  },
  {
    slug: 'software-engineering',
    pattern:
      /\b(software|engineer|developer|frontend|backend|fullstack|full-stack|devops|sre|platform|security|ios|android|rust|golang|typescript|python|infrastructure|qa\s*engineer|systems)\b/i,
  },
  {
    slug: 'data-analytics',
    pattern:
      /\b(data\s*(?:scientist|analyst|engineer)|analytics|machine\s*learning|ml\s*engineer|bi\s*analyst|statistician)\b/i,
  },
  {
    slug: 'design',
    pattern:
      /\b(design|ux|ui|product\s*designer|brand\s*designer|visual\s*designer|illustrator)\b/i,
  },
  {
    slug: 'product',
    pattern: /\b(product\s*(?:manager|owner|lead|ops)|technical\s*pm)\b/i,
  },
  {
    slug: 'marketing',
    pattern:
      /\b(marketing|seo|growth|demand\s*gen|social\s*media|communications|brand\s*manager)\b/i,
  },
  {
    slug: 'sales',
    pattern:
      /\b(sales|account\s*executive|business\s*development|bdr|sdr|solutions\s*architect|partnerships|revenue)\b/i,
  },
  {
    slug: 'customer-support',
    pattern:
      /\b(customer\s*(?:support|success|service)|support\s*(?:specialist|engineer)|helpdesk)\b/i,
  },
  {
    slug: 'writing-content',
    pattern: /\b(writer|editor|copywriter|technical\s*writer|content|journalist|documentation)\b/i,
  },
  {
    slug: 'finance-legal',
    pattern: /\b(finance|accountant|controller|payroll|legal|counsel|compliance|paralegal|tax)\b/i,
  },
  {
    slug: 'operations-admin',
    pattern:
      /\b(operations|executive\s*assistant|admin|people\s*ops|recruiter|talent|hr|coordinator|chief\s*of\s*staff)\b/i,
  },
];

export function classifyCategorySlug(title: string, hint?: string | null): string {
  const text = `${hint ?? ''} ${title}`;
  for (const rule of CATEGORY_PATTERNS) {
    if (rule.pattern.test(text)) return rule.slug;
  }
  return 'other';
}

const KNOWN_SKILLS = [
  'TypeScript',
  'JavaScript',
  'Python',
  'Go',
  'Rust',
  'Java',
  'React',
  'Astro',
  'Node.js',
  'Postgres',
  'PostgreSQL',
  'SQL',
  'GraphQL',
  'AWS',
  'Cloudflare',
  'Kubernetes',
  'Docker',
  'Terraform',
  'Figma',
  'Product Management',
  'SEO',
  'Technical Writing',
  'Customer Support',
  'Data Analysis',
  'Machine Learning',
  'AI Evaluation',
  'RLHF',
  'QA',
  'Linux',
];

export function extractSkills(
  title: string,
  tags: string[],
  description?: string | null,
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  for (const tag of tags) {
    const clean = tag.trim().slice(0, 40);
    if (clean.length >= 2 && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      result.push(clean);
    }
    if (result.length >= 12) return result;
  }

  const haystack = `${title}\n${(description ?? '').slice(0, 3000)}`;
  for (const skill of KNOWN_SKILLS) {
    if (result.length >= 12) break;
    if (seen.has(skill.toLowerCase())) continue;
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(haystack)) {
      seen.add(skill.toLowerCase());
      result.push(skill);
    }
  }

  return result;
}

const COUNTRY_NAME_TO_ISO2: Record<string, string> = {
  us: 'US',
  usa: 'US',
  'united states': 'US',
  uk: 'GB',
  gb: 'GB',
  'united kingdom': 'GB',
  canada: 'CA',
  ca: 'CA',
  germany: 'DE',
  de: 'DE',
  france: 'FR',
  fr: 'FR',
  spain: 'ES',
  es: 'ES',
  india: 'IN',
  in: 'IN',
  australia: 'AU',
  au: 'AU',
  brazil: 'BR',
  br: 'BR',
  netherlands: 'NL',
  nl: 'NL',
  poland: 'PL',
  pl: 'PL',
  portugal: 'PT',
  pt: 'PT',
  ireland: 'IE',
  ie: 'IE',
  singapore: 'SG',
  sg: 'SG',
  japan: 'JP',
  jp: 'JP',
  mexico: 'MX',
  mx: 'MX',
  philippines: 'PH',
  ph: 'PH',
};

export interface ParsedLocation {
  locationPolicy: LocationPolicy;
  allowedCountries: string[];
  allowedRegions: string[];
}

export function parseLocationPolicy(locationText?: string | null): ParsedLocation {
  const raw = (locationText ?? '').trim();
  if (!raw) {
    return { locationPolicy: 'unknown', allowedCountries: [], allowedRegions: [] };
  }
  const lower = raw.toLowerCase();

  if (/\b(worldwide|anywhere|global|all\s+countries)\b/i.test(lower)) {
    return { locationPolicy: 'anywhere', allowedCountries: [], allowedRegions: [] };
  }

  const regions = new Set<string>();
  if (/\b(emea|europe|eu)\b/i.test(lower)) regions.add('EMEA');
  if (/\b(apac|asia)\b/i.test(lower)) regions.add('APAC');
  if (/\b(latam|latin\s+america|south\s+america)\b/i.test(lower)) regions.add('LATAM');
  if (/\b(north\s+america|americas|na)\b/i.test(lower)) regions.add('NA');

  const countries = new Set<string>();
  for (const [name, code] of Object.entries(COUNTRY_NAME_TO_ISO2)) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(raw)) {
      countries.add(code);
    }
  }

  // Also capture explicit uppercase ISO-2 codes like "US, CA, GB"
  for (const token of raw.split(/[\s,;/|()]+/)) {
    if (/^[A-Z]{2}$/.test(token) && token !== 'EU' && token !== 'NA') {
      countries.add(token);
    }
  }

  if (countries.size > 0) {
    return {
      locationPolicy: 'countries',
      allowedCountries: [...countries].sort(),
      allowedRegions: [...regions].sort(),
    };
  }

  if (regions.size > 0) {
    return {
      locationPolicy: 'regions',
      allowedCountries: [],
      allowedRegions: [...regions].sort(),
    };
  }

  if (/\b(utc|gmt|est|pst|cet|ist)\b/i.test(lower)) {
    return { locationPolicy: 'timezones', allowedCountries: [], allowedRegions: [] };
  }

  return { locationPolicy: 'unknown', allowedCountries: [], allowedRegions: [] };
}

export interface ParsedPay {
  payMin: number | null;
  payMax: number | null;
  currency: string | null;
  payPeriod: PayPeriod | null;
}

const SYMBOL_TO_CURRENCY: Record<string, string> = {
  $: 'USD',
  '€': 'EUR',
  '£': 'GBP',
  '₹': 'INR',
};

export function parseSalaryText(rawText?: string | null): ParsedPay {
  if (!rawText || !rawText.trim()) {
    return { payMin: null, payMax: null, currency: null, payPeriod: null };
  }
  const text = rawText.replace(/,/g, '');

  const currMatch = text.match(/\b(USD|EUR|GBP|CAD|AUD|INR|SGD|CHF)\b/i);
  const symMatch = text.match(/([$€£₹])/);
  const currency =
    currMatch?.[1]?.toUpperCase() ??
    (symMatch?.[1] ? (SYMBOL_TO_CURRENCY[symMatch[1]] ?? null) : null);

  let payPeriod: PayPeriod | null = null;
  if (/(\/\s*h(?:ou)?r|per\s+hour|\bhourly\b)/i.test(text)) payPeriod = 'hour';
  else if (/(\/\s*day|per\s+day|\bdaily\b)/i.test(text)) payPeriod = 'day';
  else if (/(\/\s*w(?:ee)?k|per\s+week|\bweekly\b)/i.test(text)) payPeriod = 'week';
  else if (/(\/\s*mo(?:nth)?|per\s+month|\bmonthly\b)/i.test(text)) payPeriod = 'month';
  else if (/(\/\s*task|per\s+task)/i.test(text)) payPeriod = 'task';
  else if (/(\/\s*project|per\s+project)/i.test(text)) payPeriod = 'project';
  else if (/(\/\s*y(?:ea)?r|per\s+(?:year|annum)|\bannual(?:ly)?\b|\bp\.?a\.?\b)/i.test(text))
    payPeriod = 'year';

  const nums: number[] = [];
  const numRegex = /(?:[$€£₹]\s*)?(\d+(?:\.\d+)?)\s*(k)?/gi;
  let m: RegExpExecArray | null;
  while ((m = numRegex.exec(text)) !== null) {
    const val = Number(m[1]);
    if (!Number.isFinite(val)) continue;
    const scaled = m[2] ? val * 1000 : val;
    nums.push(scaled);
    if (nums.length >= 2) break;
  }

  if (nums.length === 0 || !currency) {
    return { payMin: null, payMax: null, currency: null, payPeriod: null };
  }

  let payMin = nums[0] ?? null;
  let payMax = nums[1] ?? payMin;
  if (payMin !== null && payMax !== null && payMax < payMin) {
    const tmp = payMin;
    payMin = payMax;
    payMax = tmp;
  }

  // Infer annual period when amounts are clearly annual salaries (e.g. $90k - $120k)
  if (!payPeriod && payMin !== null) {
    if (payMin >= 15_000) payPeriod = 'year';
    else if (payMin >= 10 && payMin <= 300) payPeriod = 'hour';
  }

  if (!payPeriod) {
    return { payMin: null, payMax: null, currency: null, payPeriod: null };
  }

  return { payMin, payMax, currency, payPeriod };
}

export function extractHoursRange(text?: string | null): {
  hoursMin: number | null;
  hoursMax: number | null;
} {
  if (!text) return { hoursMin: null, hoursMax: null };
  const rangeMatch = text.match(
    /\b(\d{1,2})\s*[-–to]{1,3}\s*(\d{1,2})\s*(?:hours|hrs|h)\s*(?:\/|\s*per\s*)?(?:week|wk)?\b/i,
  );
  if (rangeMatch) {
    const a = Number(rangeMatch[1]);
    const b = Number(rangeMatch[2]);
    if (Number.isInteger(a) && Number.isInteger(b) && a >= 1 && b <= 80) {
      return { hoursMin: Math.min(a, b), hoursMax: Math.max(a, b) };
    }
  }
  const singleMatch = text.match(/\b(\d{1,2})\s*(?:hours|hrs)\s*(?:\/|\s*per\s*)(?:week|wk)\b/i);
  if (singleMatch) {
    const a = Number(singleMatch[1]);
    if (Number.isInteger(a) && a >= 1 && a <= 80) {
      return { hoursMin: a, hoursMax: a };
    }
  }
  return { hoursMin: null, hoursMax: null };
}
