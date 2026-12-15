import type { LinkStatus, RiskBand, VerificationTier, WorkType } from '../../schemas/jobs';
import type { AiVerdict } from '../llm/schemas';

export const CALIBRATION_MIN_DECISIONS = 50;
export const CALIBRATION_MIN_AGREEMENT = 0.95;
export const CALIBRATION_MIN_HUMAN_APPROVALS = 100;

export interface CalibrationStatus {
  decisions: number;
  agreement: number | null;
  humanApprovals: number;
}

export interface AutoApproveCandidate {
  autoApproveEnabled: boolean;
  calibration: CalibrationStatus;
  riskBand: RiskBand;
  companyTier: VerificationTier;
  sourceAllowListed: boolean;
  aiVerdict: AiVerdict | null;
  aiConfidence: number | null;
  rulesVerdict: 'pass' | 'hard_reject';
  linkStatus: LinkStatus;
  flags: string[];
  workType: WorkType;
  payMin: number | null;
  payMax: number | null;
  summary: string | null;
}

export interface AutoApproveGateResult {
  allowed: boolean;
  blockingReasons: string[];
}

export function isCalibrationMet(calibration: CalibrationStatus): {
  met: boolean;
  reasons: string[];
} {
  const reasons: string[] = [];
  if (calibration.decisions < CALIBRATION_MIN_DECISIONS) {
    reasons.push(`Calibration decisions ${calibration.decisions} < ${CALIBRATION_MIN_DECISIONS}`);
  }
  if (calibration.agreement === null || calibration.agreement < CALIBRATION_MIN_AGREEMENT) {
    reasons.push(`AI agreement ${calibration.agreement ?? 'null'} < ${CALIBRATION_MIN_AGREEMENT}`);
  }
  if (calibration.humanApprovals < CALIBRATION_MIN_HUMAN_APPROVALS) {
    reasons.push(
      `Human approvals ${calibration.humanApprovals} < ${CALIBRATION_MIN_HUMAN_APPROVALS}`,
    );
  }
  return { met: reasons.length === 0, reasons };
}

/**
 * Enforces ALL conditions required before any role can be auto-approved.
 * Note: During the overnight run AUTO_APPROVE_ENABLED=false, and the first 100
 * roles always require human approval.
 */
export function evaluateAutoApproveGate(input: AutoApproveCandidate): AutoApproveGateResult {
  const blockingReasons: string[] = [];

  if (!input.autoApproveEnabled) {
    blockingReasons.push('AUTO_APPROVE_ENABLED is false');
  }

  const cal = isCalibrationMet(input.calibration);
  if (!cal.met) {
    blockingReasons.push(...cal.reasons);
  }

  if (input.riskBand !== 'low') {
    blockingReasons.push(`Risk band is ${input.riskBand} (requires low)`);
  }
  if (input.companyTier !== 'A' && input.companyTier !== 'B') {
    blockingReasons.push(`Company tier is ${input.companyTier} (requires A or B)`);
  }
  if (!input.sourceAllowListed) {
    blockingReasons.push('Source is not allow_listed');
  }
  if (input.rulesVerdict !== 'pass') {
    blockingReasons.push('Stage 1 rules did not pass');
  }
  if (input.aiVerdict !== 'legit') {
    blockingReasons.push(`AI verdict is ${input.aiVerdict ?? 'null'} (requires legit)`);
  }
  if (input.aiConfidence === null || input.aiConfidence < 0.8) {
    blockingReasons.push(`AI confidence ${input.aiConfidence ?? 'null'} < 0.80`);
  }
  if (input.linkStatus !== 'live') {
    blockingReasons.push(`Link status is ${input.linkStatus} (requires live)`);
  }
  if (input.flags.length > 0) {
    blockingReasons.push(`Flags present: ${input.flags.join(', ')}`);
  }
  if (input.workType !== 'full_time' && input.payMin === null && input.payMax === null) {
    blockingReasons.push('Non-full-time role lacks stated pay');
  }
  if (!input.summary || input.summary.trim().length < 10) {
    blockingReasons.push('Summary missing');
  }

  return {
    allowed: blockingReasons.length === 0,
    blockingReasons,
  };
}
