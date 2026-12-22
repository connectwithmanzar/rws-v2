import {
  MatchProfileSchema,
  QuestionAnswersSchema,
  type MatchProfile,
  type QuestionAnswers,
} from '../../schemas/match';
import type { PayPeriod, Seniority, WorkType } from '../../schemas/jobs';
import { cleanExtractedText } from './parse';
import { findCanonicalSkills, inferCategoriesFromSkills, normalizeSkillName } from './skills';

export const PROFILE_STORAGE_KEY = 'rws_match_profile_v1';

export const DEFAULT_EMPTY_PROFILE: MatchProfile = {
  workTypes: [],
  hoursPerWeek: null,
  country: null,
  categories: [],
  skills: [],
  minPay: null,
  payPeriod: 'hour',
  seniority: null,
  source: 'questions',
};

const COUNTRY_NAME_PATTERNS: ReadonlyArray<{ code: string; pattern: RegExp }> = [
  {
    code: 'US',
    pattern: /\b(united states|usa|u\.s\.a\.|san francisco|new york|austin, tx|seattle, wa)\b/i,
  },
  {
    code: 'GB',
    pattern: /\b(united kingdom|england|scotland|wales|london, uk|manchester, uk|edinburgh)\b/i,
  },
  {
    code: 'IN',
    pattern:
      /\b(india|bengaluru|bangalore|mumbai|hyderabad|pune|chennai|new delhi|gurgaon|noida)\b/i,
  },
  { code: 'CA', pattern: /\b(canada|toronto|vancouver|montreal|ottawa|calgary)\b/i },
  { code: 'DE', pattern: /\b(germany|deutschland|berlin|munich|hamburg|frankfurt)\b/i },
  { code: 'AU', pattern: /\b(australia|sydney|melbourne|brisbane|perth)\b/i },
  { code: 'BR', pattern: /\b(brazil|brasil|sao paulo|são paulo|rio de janeiro)\b/i },
  { code: 'FR', pattern: /\b(france|paris|lyon|marseille)\b/i },
  { code: 'IE', pattern: /\b(ireland|dublin|cork|galway)\b/i },
  { code: 'JP', pattern: /\b(japan|tokyo|osaka|kyoto)\b/i },
  { code: 'MX', pattern: /\b(mexico|méxico|mexico city|guadalajara|monterrey)\b/i },
  { code: 'NL', pattern: /\b(netherlands|amsterdam|rotterdam|utrecht)\b/i },
  { code: 'NG', pattern: /\b(nigeria|lagos|abuja)\b/i },
  { code: 'PH', pattern: /\b(philippines|manila|cebu|makati|quezon city)\b/i },
  { code: 'PL', pattern: /\b(poland|warsaw|krakow|kraków|wroclaw)\b/i },
  { code: 'PT', pattern: /\b(portugal|lisbon|porto)\b/i },
  { code: 'SG', pattern: /\b(singapore)\b/i },
  { code: 'ZA', pattern: /\b(south africa|cape town|johannesburg)\b/i },
  { code: 'ES', pattern: /\b(spain|españa|madrid|barcelona|valencia)\b/i },
  { code: 'SE', pattern: /\b(sweden|stockholm|gothenburg|malmo)\b/i },
];

function extractCountryFromText(text: string): string | null {
  const headerSlice = text.slice(0, 1200);
  for (const item of COUNTRY_NAME_PATTERNS) {
    if (item.pattern.test(headerSlice)) return item.code;
  }
  for (const item of COUNTRY_NAME_PATTERNS) {
    if (item.pattern.test(text)) return item.code;
  }
  return null;
}

function extractSeniorityFromText(text: string): Seniority | null {
  const top = text.slice(0, 1600);
  if (
    /\b(principal|staff engineer|vp |head of|director|distinguished|tech lead|team lead)\b/i.test(
      top,
    )
  ) {
    return 'lead';
  }
  if (/\b(senior|sr\.|lead)\b/i.test(top)) {
    return 'senior';
  }
  if (/\b(junior|entry[- ]?level|associate|intern|graduate)\b/i.test(top)) {
    return 'entry';
  }
  if (/\b(mid[- ]?level|specialist|engineer|analyst|designer|coordinator)\b/i.test(top)) {
    return 'mid';
  }
  return null;
}

function extractWorkTypesAndHours(
  text: string,
  categories: ReadonlyArray<string>,
): { workTypes: WorkType[]; hoursPerWeek: number | null } {
  const workTypes = new Set<WorkType>();

  if (/\b(full[- ]?time|permanent|salaried)\b/i.test(text)) {
    workTypes.add('full_time');
  }
  if (/\b(part[- ]?time|fractional|20\s*hrs?|15\s*hrs?)\b/i.test(text)) {
    workTypes.add('part_time');
  }
  if (
    /\b(freelance|freelancer|contractor|consulting|fractional|independent consultant)\b/i.test(text)
  ) {
    workTypes.add('freelance');
  }
  if (
    categories.includes('ai-training-data') ||
    /\b(ai trainer|rlhf|llm evaluation|data annotation|prompt engineer|model evaluation)\b/i.test(
      text,
    )
  ) {
    workTypes.add('ai_training');
  }

  let hoursPerWeek: number | null = null;
  const hoursMatch = text.match(
    /\b(?:up to\s+)?(\d{1,2})\s*(?:-|to)?\s*(\d{1,2})?\s*(?:hours?|hrs?)\s*(?:\/|\s*per\s*)\s*(?:week|wk)\b/i,
  );
  if (hoursMatch) {
    const first = Number(hoursMatch[1]);
    const second = hoursMatch[2] ? Number(hoursMatch[2]) : first;
    const candidate = Math.max(first, second);
    if (candidate >= 5 && candidate <= 60) {
      hoursPerWeek = candidate;
    }
  } else if (workTypes.has('part_time') && !workTypes.has('full_time')) {
    hoursPerWeek = 25;
  } else if (workTypes.has('full_time') && !workTypes.has('part_time')) {
    hoursPerWeek = 40;
  }

  return { workTypes: Array.from(workTypes), hoursPerWeek };
}

function extractTargetPay(text: string): { minPay: number | null; payPeriod: PayPeriod } {
  const hourlyMatch = text.match(
    /\b(?:target|minimum|expected|rate|pay)?[:\s]*\$(\d{2,3})(?:\s*(?:-|–|to)\s*\$\d{2,3})?\s*(?:\/|\s*per\s*)(?:hr|hour)\b/i,
  );
  if (hourlyMatch?.[1]) {
    const val = Number(hourlyMatch[1]);
    if (val >= 10 && val <= 1000) {
      return { minPay: val, payPeriod: 'hour' };
    }
  }

  const annualMatch = text.match(
    /\b(?:target|minimum|expected|salary)?[:\s]*\$(\d{2,3})(?:,000|k)\s*(?:\/|\s*per\s*)?(?:year|yr|annual)?\b/i,
  );
  if (annualMatch?.[1]) {
    const rawNum = Number(annualMatch[1]);
    const val = rawNum * 1000;
    if (val >= 20_000 && val <= 1_000_000) {
      return { minPay: val, payPeriod: 'year' };
    }
  }

  return { minPay: null, payPeriod: 'hour' };
}

export function extractProfileFromText(rawText: string): MatchProfile {
  const cleaned = cleanExtractedText(rawText);
  const matched = findCanonicalSkills(cleaned);
  const skills = matched.slice(0, 28).map((m) => m.canonical);
  const categories = inferCategoriesFromSkills(matched, cleaned);
  const { workTypes, hoursPerWeek } = extractWorkTypesAndHours(cleaned, categories);
  const country = extractCountryFromText(cleaned);
  const seniority = extractSeniorityFromText(cleaned);
  const { minPay, payPeriod } = extractTargetPay(cleaned);

  return MatchProfileSchema.parse({
    workTypes,
    hoursPerWeek,
    country,
    categories,
    skills,
    minPay,
    payPeriod,
    seniority,
    source: 'cv',
  });
}

export function buildProfileFromQuestions(rawAnswers: QuestionAnswers): MatchProfile {
  const parsed = QuestionAnswersSchema.parse(rawAnswers);
  const dedupedSkills: string[] = [];
  const seen = new Set<string>();
  for (const s of parsed.skills) {
    const norm = normalizeSkillName(s);
    if (!norm) continue;
    const key = norm.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    dedupedSkills.push(norm);
  }

  return MatchProfileSchema.parse({
    workTypes: parsed.workTypes,
    hoursPerWeek: parsed.hoursPerWeek,
    country: parsed.country,
    categories: parsed.categories,
    skills: dedupedSkills.slice(0, 30),
    minPay: parsed.minPay && parsed.minPay > 0 ? parsed.minPay : null,
    payPeriod: parsed.payPeriod,
    seniority: null,
    source: 'questions',
  });
}

export function loadDeviceProfile(): MatchProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = MatchProfileSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function saveDeviceProfile(profile: MatchProfile): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const validated = MatchProfileSchema.parse(profile);
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(validated));
    return true;
  } catch {
    return false;
  }
}

export function clearDeviceProfile(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(PROFILE_STORAGE_KEY);
  } catch {
    // Ignore storage denial
  }
}
