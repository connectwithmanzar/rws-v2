import type { LinkStatus, PayPeriod, RiskBand, WorkType } from '../../src/schemas/jobs';
import {
  FREE_MAIL_DOMAINS,
  MESSAGING_HOSTS,
  SHORTENER_HOSTS,
  hostMatchesSet,
  isDomainOrSubdomain,
  isKnownAtsHost,
  normalizeHost,
} from './domain';
import { computeRiskScore, type CompanyTier } from './score';

export type RejectReason =
  | 'asks_money'
  | 'unverifiable_company'
  | 'messaging_app_apply'
  | 'shortener_or_unrelated_url'
  | 'id_or_bank_before_offer'
  | 'guaranteed_income_or_mlm'
  | 'blocklisted'
  | 'dead_link'
  | 'pay_missing'
  | 'duplicate'
  | 'expired'
  | 'not_remote'
  | 'low_quality'
  | 'other';

export interface BlocklistEntry {
  kind: 'domain' | 'url_host' | 'email_domain' | 'company_name' | 'phrase';
  value: string;
  reason: string;
}

export interface RulesEvaluationInput {
  title: string;
  companyName: string;
  companyDomain: string | null;
  companyTier: CompanyTier;
  companyEvidenceCount: number;
  domainResolvable: boolean;
  domainAgeDays: number | null;
  descriptionText: string;
  workType: WorkType;
  categorySlug: string | null;
  applyUrl: string;
  sourceUrl: string;
  sourceKind:
    'remotive_api' | 'remoteok_api' | 'greenhouse_board' | 'lever_board' | 'ashby_board' | 'manual';
  sourceTrust: number;
  payMin: number | null;
  payMax: number | null;
  currency: string | null;
  payPeriod: PayPeriod | null;
  salaryText: string | null;
  postedAt: Date | null;
  linkStatus: LinkStatus;
  blocklist: BlocklistEntry[];
  duplicateAcrossCompanies: boolean;
  now?: Date;
}

export interface RulesEvaluationResult {
  verdict: 'pass' | 'hard_reject';
  rejectReason: RejectReason | null;
  riskScore: number;
  riskBand: RiskBand;
  flags: string[];
  evidence: Array<{ rule: string; detail: string }>;
}

const DEFAULT_CATEGORY_MEDIAN_USD: Record<string, number> = {
  'software-engineering': 140_000,
  'ai-training-data': 60_000,
  'data-analytics': 120_000,
  design: 115_000,
  product: 135_000,
  marketing: 95_000,
  sales: 100_000,
  'customer-support': 58_000,
  'writing-content': 75_000,
  'operations-admin': 75_000,
  'finance-legal': 125_000,
  'research-participant': 45_000,
  other: 90_000,
};

const ASKS_MONEY_PATTERNS = [
  /\b(?:registration|application|onboarding|training|processing|admin|background\s*check)\s+fee\b/i,
  /\b(?:refundable\s+)?(?:security\s+|liquidity\s+)?deposit\s+(?:required|of\s+\$?\d+|before\b)/i,
  /\b(?:refundable\s+[\w\s]{0,20}?\s+deposit)\b/i,
  /\b(?:buy|purchase|pay\s+for)\s+(?:a\s+)?(?:starter\s+kit|training\s+(?:pack|kit|material)|equipment\s+from\s+us)\b/i,
  /\b(?:send|transfer|pay)\s+(?:[\d.,]+\s+)?(?:via\s+)?(?:bitcoin|btc|usdt|eth|crypto(?:\s+wallet)?|gift\s+card|itunes|steam\s+card|zelle|venmo|western\s+union)\b/i,
  /\bupfront\s+(?:payment|cost|fee)\b/i,
];

const ID_OR_BANK_PATTERNS = [
  /\b(?:send|upload|attach|provide|submit)\s+(?:a\s+)?(?:copy|photo|scan|front\s+and\s+back)?\s*(?:of\s+)?(?:your\s+)?(?:passport|national\s+id|government\s+id|driver'?s?\s+license|ssn|social\s+security\s+number|aadhaar|pan\s+card)\b/i,
  /\b(?:bank\s+account|routing\s+number|iban|credit\s+card\s+number|cvv)\s+(?:required\s+)?(?:to\s+apply|in\s+the\s+form|for\s+application|before\s+(?:offer|interview))\b/i,
  /\b(?:enter|submit|provide|send|verify)\s+(?:your\s+|their\s+)?(?:bank\s+(?:account|routing\s+number|details|credentials)|online\s+banking\s+(?:details|credentials)|routing\s+number|iban|cvv)\b/i,
];

const MLM_GUARANTEED_PATTERNS = [
  /\b(?:guaranteed|assured)\s+(?:income|earnings|payout|\$?\d[\d,]*\s*\/?\s*(?:day|week|month))\b/i,
  /\b(?:multi[-\s]?level\s+marketing|mlm|network\s+marketing|pyramid|recruit\s+(?:downline|members|others)\s+to\s+earn)\b/i,
  /\b(?:make|earn)\s+\$?\d[\d,]*\s*(?:per|a|\/)\s*(?:day|week)\s+(?:from\s+home\s+)?(?:with\s+no\s+experience|effortlessly|guaranteed)\b/i,
  /\bunlimited\s+passive\s+income\b/i,
];

const MESSAGING_ONLY_PATTERNS = [
  /\b(?:apply|message|dm|contact|text)\s+(?:us\s+)?(?:exclusively|only)?\s*(?:on|via)\s+(?:telegram|whatsapp)\b/i,
  /\btelegram\s*(?:handle|id|:)\s*@[a-z0-9_]{3,}/i,
  /\bwhatsapp\s*(?:only|number)\s*(?:to\s+apply|:?\s*\+?\d{7,})/i,
];

const UNRELATED_OR_FORM_HOSTS = new Set<string>(['forms.gle', 'linktr.ee', 'beacons.ai']);

const EMAIL_REGEX = /[a-z0-9._%+-]+@([a-z0-9.-]+\.[a-z]{2,})/gi;

const EXCESS_PERSONAL_DATA_PATTERNS = [
  /\b(?:date\s+of\s+birth|marital\s+status|mother'?s\s+maiden\s+name|religion|home\s+address|selfie\s+holding)\b/i,
];

const URGENCY_PATTERNS = [
  /\b(?:apply\s+immediately|urgent\s+hiring\s+today|only\s+\d+\s+spots?\s+left|act\s+fast|limited\s+slots?\s+today|hiring\s+within\s+24\s+hours)\b/i,
];

function matchesBlocklist(
  input: RulesEvaluationInput,
  applyHost: string | null,
  sourceHost: string | null,
  emailDomains: string[],
): BlocklistEntry | null {
  const combined = `${input.title}\n${input.descriptionText}`.toLowerCase();
  const companyLower = input.companyName.trim().toLowerCase();
  const domainLower = input.companyDomain?.trim().toLowerCase() ?? null;

  for (const entry of input.blocklist) {
    const val = entry.value.trim().toLowerCase();
    switch (entry.kind) {
      case 'domain':
        if (domainLower && (domainLower === val || domainLower.endsWith(`.${val}`))) {
          return entry;
        }
        break;
      case 'url_host':
        if (
          (applyHost && (applyHost === val || applyHost.endsWith(`.${val}`))) ||
          (sourceHost && (sourceHost === val || sourceHost.endsWith(`.${val}`)))
        ) {
          return entry;
        }
        break;
      case 'email_domain':
        if (emailDomains.some((d) => d === val || d.endsWith(`.${val}`))) {
          return entry;
        }
        break;
      case 'company_name':
        if (companyLower === val || companyLower.includes(val)) {
          return entry;
        }
        break;
      case 'phrase':
        if (combined.includes(val)) {
          return entry;
        }
        break;
      /* v8 ignore start */
      default: {
        const _exhaustive: never = entry.kind;
        return _exhaustive;
      }
      /* v8 ignore stop */
    }
  }
  return null;
}

function annualizedUsdEstimate(
  payMin: number | null,
  payMax: number | null,
  currency: string | null,
  payPeriod: PayPeriod | null,
): number | null {
  const base = payMax ?? payMin;
  if (base === null || !payPeriod) return null;
  if (currency && currency !== 'USD') return null;

  switch (payPeriod) {
    case 'year':
      return base;
    case 'month':
      return base * 12;
    case 'week':
      return base * 52;
    case 'day':
      return base * 260;
    case 'hour':
      return base * 2080;
    case 'task':
    case 'project':
      return null;
    /* v8 ignore start */
    default: {
      const _exhaustive: never = payPeriod;
      return _exhaustive;
    }
    /* v8 ignore stop */
  }
}

function isEmailOnlyApplication(applyUrl: string, text: string): boolean {
  if (applyUrl.toLowerCase().startsWith('mailto:')) return true;
  return (
    /\b(?:send|email)\s+(?:your\s+)?(?:resume|cv)\s+to\s+[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/i.test(
      text,
    ) && !/\bapply\s+(?:online|on\s+our\s+site|via\s+link)\b/i.test(text)
  );
}

export function evaluateRules(input: RulesEvaluationInput): RulesEvaluationResult {
  const now = input.now ?? new Date();
  const applyHost = normalizeHost(input.applyUrl);
  const sourceHost = normalizeHost(input.sourceUrl);
  const combinedText = `${input.title}\n${input.descriptionText}`;

  const emailDomains: string[] = [];
  for (const match of combinedText.matchAll(EMAIL_REGEX)) {
    emailDomains.push(match[1]!.toLowerCase());
  }

  const evidence: Array<{ rule: string; detail: string }> = [];
  let rejectReason: RejectReason | null = null;

  const setReject = (reason: RejectReason, detail: string) => {
    evidence.push({ rule: reason, detail });
    if (rejectReason === null) {
      rejectReason = reason;
    }
  };

  // 1. Blocklist check
  const blockedHit = matchesBlocklist(input, applyHost, sourceHost, emailDomains);
  if (blockedHit) {
    setReject('blocklisted', `Matched ${blockedHit.kind}: ${blockedHit.value}`);
  }

  // 2. Dead link check
  if (input.linkStatus === 'dead') {
    setReject('dead_link', 'Upstream link check reported dead');
  }

  // 3. Asks candidate for money
  if (ASKS_MONEY_PATTERNS.some((re) => re.test(combinedText))) {
    setReject('asks_money', 'Posting requests fees, deposits, kit purchases, or crypto/gift cards');
  }

  // 4. ID or bank details before offer
  if (ID_OR_BANK_PATTERNS.some((re) => re.test(combinedText))) {
    setReject('id_or_bank_before_offer', 'Requests government ID or banking info before offer');
  }

  // 5. Guaranteed income or MLM wording
  if (MLM_GUARANTEED_PATTERNS.some((re) => re.test(combinedText))) {
    setReject('guaranteed_income_or_mlm', 'Guaranteed income or MLM recruitment wording detected');
  }

  // 6. Messaging app apply / shortener / unrelated URL
  if (
    hostMatchesSet(applyHost, MESSAGING_HOSTS) ||
    MESSAGING_ONLY_PATTERNS.some((re) => re.test(combinedText))
  ) {
    setReject('messaging_app_apply', `Messaging-only application channel (${applyHost ?? 'text'})`);
  }

  if (
    !input.applyUrl.startsWith('https://') ||
    hostMatchesSet(applyHost, SHORTENER_HOSTS) ||
    hostMatchesSet(sourceHost, SHORTENER_HOSTS) ||
    hostMatchesSet(applyHost, UNRELATED_OR_FORM_HOSTS) ||
    (applyHost !== null && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(applyHost))
  ) {
    setReject(
      'shortener_or_unrelated_url',
      `Disallowed or shortened URL host (${applyHost ?? 'invalid'})`,
    );
  }

  // 7. Unverifiable company
  const isAtsSource =
    input.sourceKind === 'greenhouse_board' ||
    input.sourceKind === 'lever_board' ||
    input.sourceKind === 'ashby_board';
  const onlyFreeMailContact =
    emailDomains.length > 0 &&
    emailDomains.every((d) => FREE_MAIL_DOMAINS.has(d)) &&
    !input.companyDomain;
  const youngDomainUnverified =
    input.domainAgeDays !== null && input.domainAgeDays < 180 && input.companyEvidenceCount < 2;

  if (!isAtsSource && (!input.domainResolvable || youngDomainUnverified || onlyFreeMailContact)) {
    setReject(
      'unverifiable_company',
      !input.domainResolvable
        ? 'No resolvable corporate domain'
        : onlyFreeMailContact
          ? 'Free-mail contact without corporate domain'
          : `Domain age ${input.domainAgeDays}d < 180d with < 2 corroborations`,
    );
  }

  // 8. Non-full-time role without stated pay
  if (input.workType !== 'full_time' && input.payMin === null && input.payMax === null) {
    setReject('pay_missing', `Work type "${input.workType}" requires stated pay`);
  }

  // Risk Score Factors
  const categoryMedian =
    DEFAULT_CATEGORY_MEDIAN_USD[input.categorySlug ?? 'other'] ??
    DEFAULT_CATEGORY_MEDIAN_USD.other!;
  const annualUsd = annualizedUsdEstimate(
    input.payMin,
    input.payMax,
    input.currency,
    input.payPeriod,
  );
  const upToNoBasis =
    /\bup\s+to\s+\$?\d[\d,]*(?:k)?/i.test(`${input.salaryText ?? ''} ${combinedText}`) &&
    input.payMin === null;
  const payOutlierOrUnfoundedCap =
    (annualUsd !== null && annualUsd > categoryMedian * 3) || upToNoBasis;

  const wordCount = input.descriptionText.trim()
    ? input.descriptionText.trim().split(/\s+/).length
    : 0;
  const thinOrCopiedDescription = wordCount < 80 || input.duplicateAcrossCompanies;

  const applyDomainDiffers =
    applyHost !== null &&
    !isKnownAtsHost(applyHost) &&
    !isDomainOrSubdomain(applyHost, input.companyDomain);

  const emailOnlyApply = isEmailOnlyApplication(input.applyUrl, combinedText);
  const excessPersonalData = EXCESS_PERSONAL_DATA_PATTERNS.some((re) => re.test(combinedText));
  const urgencyLanguage = URGENCY_PATTERNS.some((re) => re.test(combinedText));
  const stalePosting =
    input.postedAt !== null && now.getTime() - input.postedAt.getTime() > 45 * 86_400_000;

  const scored = computeRiskScore({
    companyTier: input.companyTier,
    sourceTrust: input.sourceTrust,
    payOutlierOrUnfoundedCap,
    thinOrCopiedDescription,
    applyDomainDiffers,
    emailOnlyApply,
    excessPersonalData,
    urgencyLanguage,
    stalePosting,
    aiSuspicious: false,
    hasHardReject: rejectReason !== null,
  });

  const finalFlags = [...scored.flags];
  if (rejectReason && !finalFlags.includes(rejectReason)) {
    finalFlags.unshift(rejectReason);
  }

  return {
    verdict: rejectReason !== null ? 'hard_reject' : 'pass',
    rejectReason,
    riskScore: scored.score,
    riskBand: scored.band,
    flags: finalFlags,
    evidence,
  };
}
