import type { RiskBand } from '../../src/schemas/jobs';

export type CompanyTier = 'A' | 'B' | 'C' | 'unverified';

export interface RiskScoreInput {
  companyTier: CompanyTier;
  sourceTrust: number;
  payOutlierOrUnfoundedCap: boolean;
  thinOrCopiedDescription: boolean;
  applyDomainDiffers: boolean;
  emailOnlyApply: boolean;
  excessPersonalData: boolean;
  urgencyLanguage: boolean;
  stalePosting: boolean;
  aiSuspicious: boolean;
  hasHardReject: boolean;
}

export interface RiskScoreBreakdown {
  score: number;
  band: RiskBand;
  flags: string[];
}

export function companyTierPoints(tier: CompanyTier): number {
  switch (tier) {
    case 'A':
      return 0;
    case 'B':
      return 10;
    case 'C':
    case 'unverified':
      return 30;
    default: {
      const _exhaustive: never = tier;
      return _exhaustive;
    }
  }
}

export function computeRiskScore(input: RiskScoreInput): RiskScoreBreakdown {
  const flags: string[] = [];
  let score = 0;

  const tierPts = companyTierPoints(input.companyTier);
  score += tierPts;
  if (tierPts > 0) {
    flags.push(`company_tier_${input.companyTier.toLowerCase()}`);
  }

  const clampedTrust = Math.max(0, Math.min(5, Math.trunc(input.sourceTrust)));
  const trustPenalty = 5 - clampedTrust;
  score += trustPenalty;
  if (trustPenalty >= 3) {
    flags.push('low_source_trust');
  }

  if (input.payOutlierOrUnfoundedCap) {
    score += 15;
    flags.push('pay_outlier_or_up_to');
  }
  if (input.thinOrCopiedDescription) {
    score += 10;
    flags.push('thin_or_copied_description');
  }
  if (input.applyDomainDiffers) {
    score += 15;
    flags.push('apply_domain_differs');
  }
  if (input.emailOnlyApply) {
    score += 20;
    flags.push('email_only_apply');
  }
  if (input.excessPersonalData) {
    score += 20;
    flags.push('excess_personal_data');
  }
  if (input.urgencyLanguage) {
    score += 5;
    flags.push('urgency_language');
  }
  if (input.stalePosting) {
    score += 10;
    flags.push('stale_posting_45d');
  }
  if (input.aiSuspicious) {
    score += 20;
    flags.push('ai_suspicious');
  }

  const finalScore = Math.min(100, Math.max(0, score));
  const band: RiskBand =
    input.hasHardReject || finalScore >= 50 ? 'high' : finalScore >= 25 ? 'medium' : 'low';

  return {
    score: finalScore,
    band,
    flags,
  };
}
