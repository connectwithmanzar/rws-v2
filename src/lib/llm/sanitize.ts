import type { AiVettingOutput, PublicJobVettingInput } from './schemas';

const EMAIL_PATTERN = /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi;
const PHONE_PATTERN = /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]\d{3,4}[\s.-]\d{3,4}\b/g;

const DELIMITER_SPOOF_PATTERN = /<<<\s*UNTRUSTED_JOB_DATA_(?:START|END)\s*>>>/gi;

function stripControlChars(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 127)) {
      out += text[i];
    } else {
      out += ' ';
    }
  }
  return out;
}

/**
 * Removes any email addresses, phone numbers, control characters, or spoofed prompt delimiters
 * so only scrubbed public job listing prose is transmitted to the LLM provider.
 */
export function redactPiiFromPublicText(raw: string): string {
  return stripControlChars(
    raw
      .replace(DELIMITER_SPOOF_PATTERN, '[delimiter-removed]')
      .replace(EMAIL_PATTERN, '[redacted-email]')
      .replace(PHONE_PATTERN, '[redacted-phone]'),
  )
    .replace(/[ \t]+/g, ' ')
    .trim();
}

export function buildPublicJobVettingInput(raw: {
  title: string;
  companyName: string;
  companyDomain: string | null;
  workType: PublicJobVettingInput['workType'];
  categorySlug: string | null;
  locationText?: string | null;
  salaryText?: string | null;
  applyHost?: string | null;
  sourceKind: PublicJobVettingInput['sourceKind'];
  descriptionText: string;
}): PublicJobVettingInput {
  return {
    title: redactPiiFromPublicText(raw.title).slice(0, 200),
    companyName: redactPiiFromPublicText(raw.companyName).slice(0, 160),
    companyDomain: raw.companyDomain ? raw.companyDomain.trim().toLowerCase() : null,
    workType: raw.workType,
    categorySlug: raw.categorySlug,
    locationText: raw.locationText ? redactPiiFromPublicText(raw.locationText).slice(0, 200) : null,
    salaryText: raw.salaryText ? redactPiiFromPublicText(raw.salaryText).slice(0, 120) : null,
    applyHost: raw.applyHost ? raw.applyHost.trim().toLowerCase() : null,
    sourceKind: raw.sourceKind,
    descriptionText: redactPiiFromPublicText(raw.descriptionText).slice(0, 12000),
  };
}

function tokenizeWords(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9']+/g) ?? [];
}

/**
 * Checks whether `summary` copies any consecutive 8-word sequence from `sourceText`.
 */
export function hasCopiedEightWordRun(
  summary: string,
  sourceText: string,
): { copied: boolean; matchedPhrase?: string } {
  const summaryWords = tokenizeWords(summary);
  const sourceWords = tokenizeWords(sourceText);
  if (summaryWords.length < 8 || sourceWords.length < 8) {
    return { copied: false };
  }

  const sourceGrams = new Set<string>();
  for (let i = 0; i <= sourceWords.length - 8; i++) {
    sourceGrams.add(sourceWords.slice(i, i + 8).join(' '));
  }

  for (let i = 0; i <= summaryWords.length - 8; i++) {
    const gram = summaryWords.slice(i, i + 8).join(' ');
    if (sourceGrams.has(gram)) {
      return { copied: true, matchedPhrase: gram };
    }
  }
  return { copied: false };
}

function normalizeWhitespaceLower(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Validates model output against the exact untrusted input block:
 * - evidence quotes must be substrings of the input (drops unverified quotes; rejects if all fail)
 * - summary must not contain any 8-word verbatim run from the input
 */
export function validateAiOutputAgainstInput(
  output: AiVettingOutput,
  untrustedSourceText: string,
): { ok: true; value: AiVettingOutput } | { ok: false; reason: string } {
  const copyCheck = hasCopiedEightWordRun(output.summary, untrustedSourceText);
  if (copyCheck.copied) {
    return {
      ok: false,
      reason: `Summary copied 8-word sequence verbatim: "${copyCheck.matchedPhrase}"`,
    };
  }

  const normalizedSource = normalizeWhitespaceLower(untrustedSourceText);
  const verifiedQuotes: string[] = [];
  for (const quote of output.evidence_quotes) {
    const trimmed = quote.trim().slice(0, 200);
    if (!trimmed) continue;
    if (normalizedSource.includes(normalizeWhitespaceLower(trimmed))) {
      verifiedQuotes.push(trimmed);
    } else {
      return {
        ok: false,
        reason: 'Evidence quote is not a substring of the input text',
      };
    }
  }

  const normalizedFacts = { ...output.facts };
  if (
    normalizedFacts.pay_min !== null &&
    normalizedFacts.pay_max !== null &&
    normalizedFacts.pay_max < normalizedFacts.pay_min
  ) {
    normalizedFacts.pay_max = normalizedFacts.pay_min;
  }
  if (
    normalizedFacts.hours_min !== null &&
    normalizedFacts.hours_max !== null &&
    normalizedFacts.hours_max < normalizedFacts.hours_min
  ) {
    normalizedFacts.hours_max = normalizedFacts.hours_min;
  }
  if (
    (normalizedFacts.pay_min !== null || normalizedFacts.pay_max !== null) &&
    (!normalizedFacts.currency || !normalizedFacts.pay_period)
  ) {
    normalizedFacts.pay_min = null;
    normalizedFacts.pay_max = null;
    normalizedFacts.currency = null;
    normalizedFacts.pay_period = null;
  }

  return {
    ok: true,
    value: {
      ...output,
      evidence_quotes: verifiedQuotes.slice(0, 3),
      facts: normalizedFacts,
    },
  };
}
