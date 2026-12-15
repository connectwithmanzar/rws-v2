import type { JobPublic } from '../../schemas/jobs';
import type { MatchBand, MatchIndexItem, MatchProfile, MatchResult } from '../../schemas/match';
import { WORK_TYPE_LABELS } from '../jobs/filters';
import { normalizePayToUsdHourly } from './pay';
import { getSkillEntry, normalizeCategorySlug, normalizeSkillName } from './skills';

export const ROLE_CATEGORY_OPTIONS: ReadonlyArray<{ slug: string; name: string }> = [
  { slug: 'software-engineering', name: 'Software engineering' },
  { slug: 'ai-training-data', name: 'AI training and data work' },
  { slug: 'data-analytics', name: 'Data and analytics' },
  { slug: 'design', name: 'Design' },
  { slug: 'product', name: 'Product' },
  { slug: 'marketing', name: 'Marketing' },
  { slug: 'sales', name: 'Sales and business development' },
  { slug: 'customer-support', name: 'Customer support' },
  { slug: 'writing-content', name: 'Writing and content' },
  { slug: 'operations-admin', name: 'Operations and admin' },
  { slug: 'finance-legal', name: 'Finance and legal' },
  { slug: 'research-participant', name: 'Paid research studies' },
];

export const MATCH_BAND_LABELS: Record<MatchBand, string> = {
  strong: 'Strong match',
  good: 'Good match',
  stretch: 'Stretch match',
};

const EMEA_COUNTRIES = new Set([
  'GB',
  'DE',
  'FR',
  'NL',
  'IE',
  'PL',
  'PT',
  'ES',
  'SE',
  'NG',
  'ZA',
  'CH',
  'NO',
  'DK',
  'IT',
  'BE',
  'AT',
  'FI',
]);
const EUROPE_COUNTRIES = new Set([
  'GB',
  'DE',
  'FR',
  'NL',
  'IE',
  'PL',
  'PT',
  'ES',
  'SE',
  'CH',
  'NO',
  'DK',
  'IT',
  'BE',
  'AT',
  'FI',
]);
const APAC_COUNTRIES = new Set(['IN', 'AU', 'SG', 'JP', 'PH', 'NZ', 'KR', 'ID', 'VN']);
const LATAM_COUNTRIES = new Set(['BR', 'MX', 'AR', 'CO', 'CL', 'PE', 'UY']);
const NAMER_COUNTRIES = new Set(['US', 'CA']);

function isCountryInRegions(country: string, regions: ReadonlyArray<string>): boolean {
  const code = country.toUpperCase();
  for (const rawRegion of regions) {
    const r = rawRegion.trim().toLowerCase();
    if (r === 'global' || r === 'worldwide' || r === 'anywhere') return true;
    if ((r === 'emea' || r.includes('europe, middle east')) && EMEA_COUNTRIES.has(code))
      return true;
    if ((r === 'europe' || r === 'eu' || r === 'eea') && EUROPE_COUNTRIES.has(code)) return true;
    if ((r === 'apac' || r.includes('asia')) && APAC_COUNTRIES.has(code)) return true;
    if ((r === 'latam' || r.includes('latin america')) && LATAM_COUNTRIES.has(code)) return true;
    if ((r === 'namer' || r.includes('north america')) && NAMER_COUNTRIES.has(code)) return true;
    if (r === 'americas' && (NAMER_COUNTRIES.has(code) || LATAM_COUNTRIES.has(code))) return true;
    if (r === 'uk' && code === 'GB') return true;
  }
  return false;
}

export interface CountryEligibility {
  eligible: boolean;
  via: 'anywhere' | 'country' | 'region' | 'timezone' | 'unknown';
}

export function isCountryEligibleForJob(
  job: Pick<MatchIndexItem, 'locationPolicy' | 'allowedCountries' | 'allowedRegions'>,
  country: string | null,
): CountryEligibility {
  if (!country) {
    return { eligible: true, via: 'anywhere' };
  }
  const upper = country.toUpperCase();
  switch (job.locationPolicy) {
    case 'anywhere':
      return { eligible: true, via: 'anywhere' };
    case 'countries':
      return {
        eligible: job.allowedCountries.map((c) => c.toUpperCase()).includes(upper),
        via: 'country',
      };
    case 'regions':
      return {
        eligible: isCountryInRegions(upper, job.allowedRegions),
        via: 'region',
      };
    case 'timezones':
      return { eligible: true, via: 'timezone' };
    case 'unknown':
      return { eligible: false, via: 'unknown' };
    default: {
      const _exhaustive: never = job.locationPolicy;
      return _exhaustive;
    }
  }
}

function buildMatchReason(params: {
  matchedSkills: string[];
  categoryMatched: boolean;
  categoryName: string | null;
  country: string | null;
  countryVia: CountryEligibility['via'];
  workTypeMatched: boolean;
  workType: MatchIndexItem['workType'];
  hoursFit: 'fits' | 'unknown' | 'stretch';
  hoursPerWeek: number | null;
  payFit: 'meets' | 'near' | 'unstated' | 'none';
}): string {
  const parts: string[] = [];

  if (params.matchedSkills.length > 0) {
    const shown = params.matchedSkills.slice(0, 3).join(', ');
    const extra = params.matchedSkills.length > 3 ? ` +${params.matchedSkills.length - 3}` : '';
    parts.push(`Matches ${shown}${extra}`);
  } else if (params.categoryMatched && params.categoryName) {
    parts.push(`${params.categoryName} role`);
  }

  if (params.country) {
    if (params.countryVia === 'anywhere') {
      parts.push(`Open globally (${params.country} eligible)`);
    } else if (params.countryVia === 'country' || params.countryVia === 'region') {
      parts.push(`Eligible from ${params.country}`);
    } else if (params.countryVia === 'timezone') {
      parts.push(`Check timezone overlap for ${params.country}`);
    }
  }

  if (params.workTypeMatched) {
    parts.push(`Fits ${WORK_TYPE_LABELS[params.workType].toLowerCase()}`);
  }

  if (params.hoursFit === 'fits' && params.hoursPerWeek !== null) {
    parts.push(`Fits <= ${params.hoursPerWeek}h/wk`);
  }

  if (params.payFit === 'meets') {
    parts.push('Pay meets minimum target');
  } else if (params.payFit === 'near') {
    parts.push('Pay close to target');
  }

  if (parts.length === 0) {
    return `${WORK_TYPE_LABELS[params.workType]} role worth reviewing`;
  }
  return parts.slice(0, 3).join(' · ');
}

export function scoreRoleAgainstProfile(
  job: MatchIndexItem,
  profile: MatchProfile,
): MatchResult | null {
  // 1. Country eligibility (hard filter)
  const countryCheck = isCountryEligibleForJob(job, profile.country);
  if (!countryCheck.eligible) {
    return null;
  }

  // 2. Minimum weekly hours hard filter
  if (
    profile.hoursPerWeek !== null &&
    job.hoursMin !== null &&
    job.hoursMin > profile.hoursPerWeek + 8
  ) {
    return null;
  }

  // 3. Minimum pay hard filter (normalized USD/hour)
  const userMinUsdHourly =
    profile.minPay !== null && profile.minPay > 0
      ? normalizePayToUsdHourly(profile.minPay, 'USD', profile.payPeriod)
      : null;
  const jobPayUsdHourly = job.payUsdHourlyMax ?? job.payUsdHourlyMin;
  let payFit: 'meets' | 'near' | 'unstated' | 'none' = 'none';
  let payScore = 0;

  if (userMinUsdHourly !== null) {
    if (jobPayUsdHourly === null) {
      payFit = 'unstated';
      payScore = 0;
    } else if (jobPayUsdHourly >= userMinUsdHourly) {
      payFit = 'meets';
      payScore = 15;
    } else if (jobPayUsdHourly >= userMinUsdHourly * 0.85) {
      payFit = 'near';
      payScore = 2;
    } else {
      return null;
    }
  }

  // 4. Work type fit
  let workTypeMatched = false;
  let workTypeScore: number;
  if (profile.workTypes.length > 0) {
    if (profile.workTypes.includes(job.workType)) {
      workTypeMatched = true;
      workTypeScore = 24;
    } else {
      const adjacentFlexible =
        (profile.workTypes.includes('freelance') || profile.workTypes.includes('part_time')) &&
        (job.workType === 'freelance' ||
          job.workType === 'part_time' ||
          job.workType === 'ai_training');
      if (adjacentFlexible) {
        workTypeScore = 6;
      } else {
        // Explicit mismatch with user's chosen schedule
        return null;
      }
    }
  } else {
    workTypeScore = 12;
  }

  // 5. Hours fit
  let hoursFit: 'fits' | 'unknown' | 'stretch' = 'unknown';
  let hoursScore = 4;
  if (profile.hoursPerWeek !== null) {
    if (job.hoursMax !== null && job.hoursMax <= profile.hoursPerWeek) {
      hoursFit = 'fits';
      hoursScore = 12;
    } else if (job.hoursMin !== null && job.hoursMin <= profile.hoursPerWeek) {
      hoursFit = 'fits';
      hoursScore = 8;
    } else if (job.hoursMax === null && job.hoursMin === null && job.workType !== 'full_time') {
      hoursFit = 'unknown';
      hoursScore = 4;
    } else if (job.hoursMin !== null && job.hoursMin > profile.hoursPerWeek) {
      hoursFit = 'stretch';
      hoursScore = -4;
    }
  }

  // 6. Skills overlap (weighted) + title/summary token match + category match
  const userSkillMap = new Map<string, number>();
  for (const rawSkill of profile.skills) {
    const canonical = normalizeSkillName(rawSkill);
    if (!canonical) continue;
    const entry = getSkillEntry(canonical);
    userSkillMap.set(canonical.toLowerCase(), entry?.weight ?? 1.2);
  }

  const matchedSkills: string[] = [];
  const matchedKeys = new Set<string>();
  let skillWeightedSum = 0;

  for (const jobSkillRaw of job.skills) {
    const canonical = normalizeSkillName(jobSkillRaw);
    const key = canonical.toLowerCase();
    const weight = userSkillMap.get(key);
    if (weight !== undefined && !matchedKeys.has(key)) {
      matchedKeys.add(key);
      matchedSkills.push(canonical);
      skillWeightedSum += weight * 12;
    }
  }

  const haystack = `${job.title} ${job.summary ?? ''}`.toLowerCase();
  for (const [skillKey, weight] of userSkillMap.entries()) {
    if (matchedKeys.has(skillKey)) continue;
    if (skillKey.length >= 3 && haystack.includes(skillKey)) {
      matchedKeys.add(skillKey);
      matchedSkills.push(normalizeSkillName(skillKey));
      skillWeightedSum += weight * 8;
    }
  }

  const normalizedJobCat = normalizeCategorySlug(job.categorySlug);
  const normalizedUserCats = new Set(
    profile.categories.map((c) => normalizeCategorySlug(c)).filter((c): c is string => Boolean(c)),
  );
  const categoryMatched = Boolean(normalizedJobCat && normalizedUserCats.has(normalizedJobCat));
  const categoryScore = categoryMatched ? 18 : 0;

  // If user specified skills or categories, require at least some relevance
  const hasUserFocus = userSkillMap.size > 0 || normalizedUserCats.size > 0;
  if (hasUserFocus && matchedSkills.length === 0 && !categoryMatched) {
    return null;
  }

  const cappedSkillScore = Math.min(48, Math.round(skillWeightedSum));
  const rawScore = workTypeScore + hoursScore + payScore + categoryScore + cappedSkillScore;

  let band: MatchBand;
  if (
    rawScore >= 60 &&
    (matchedSkills.length >= 2 || (matchedSkills.length >= 1 && categoryMatched)) &&
    payFit !== 'near' &&
    hoursFit !== 'stretch'
  ) {
    band = 'strong';
  } else if (rawScore >= 36) {
    band = 'good';
  } else {
    band = 'stretch';
  }

  const reason = buildMatchReason({
    matchedSkills,
    categoryMatched,
    categoryName: job.categoryName,
    country: profile.country,
    countryVia: countryCheck.via,
    workTypeMatched,
    workType: job.workType,
    hoursFit,
    hoursPerWeek: profile.hoursPerWeek,
    payFit,
  });

  return {
    job,
    band,
    rankScore: rawScore,
    reason,
    matchedSkills,
  };
}

const BAND_ORDER: Record<MatchBand, number> = {
  strong: 0,
  good: 1,
  stretch: 2,
};

export function rankRolesForProfile(
  items: ReadonlyArray<MatchIndexItem>,
  profile: MatchProfile,
): MatchResult[] {
  const results: MatchResult[] = [];
  for (const item of items) {
    const scored = scoreRoleAgainstProfile(item, profile);
    if (scored) {
      results.push(scored);
    }
  }

  return results.sort((a, b) => {
    const bandDiff = BAND_ORDER[a.band] - BAND_ORDER[b.band];
    if (bandDiff !== 0) return bandDiff;
    if (b.rankScore !== a.rankScore) return b.rankScore - a.rankScore;
    return Date.parse(b.job.postedAt ?? '') - Date.parse(a.job.postedAt ?? '');
  });
}

export function toJobPublicFromMatchIndex(item: MatchIndexItem): JobPublic {
  return {
    id: item.id,
    slug: item.slug,
    title: item.title,
    summary: item.summary,
    workType: item.workType,
    seniority: item.seniority,
    skills: item.skills,
    hoursMin: item.hoursMin,
    hoursMax: item.hoursMax,
    locationPolicy: item.locationPolicy,
    allowedCountries: item.allowedCountries,
    allowedRegions: item.allowedRegions,
    tzMinOffset: item.tzMinOffset,
    tzMaxOffset: item.tzMaxOffset,
    payMin: item.payMin,
    payMax: item.payMax,
    currency: item.currency,
    payPeriod: item.payPeriod,
    paySource: null,
    applyUrl: `https://remoteworksyndicate.org/go/${item.id}`,
    sourceUrl: `https://remoteworksyndicate.org/jobs/${item.slug}`,
    postedAt: item.postedAt,
    validThrough: null,
    approvedAt: item.approvedAt,
    updatedAt: item.approvedAt,
    riskBand: 'low',
    linkCheckedAt: item.linkCheckedAt,
    companyId: item.companyId,
    companySlug: item.companySlug,
    companyName: item.companyName,
    companyDomain: null,
    companyTier: item.companyTier,
    categorySlug: item.categorySlug,
    categoryName: item.categoryName,
    sourceName: item.sourceName,
    sourceKind: item.sourceKind,
    sourceAttribution: item.sourceAttribution,
  };
}
