import type { CalibrationDisagreementItem } from '../../schemas/admin';

function sanitizeCsvFormula(value: string): string {
  if (/^[=+\-@\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

export function escapeCsvCell(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  const safe = sanitizeCsvFormula(String(raw));
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

const HEADER = [
  'review_action_id',
  'created_at',
  'job_id',
  'job_title',
  'job_slug',
  'company_name',
  'human_action',
  'reason_code',
  'ai_verdict',
  'ai_confidence',
  'risk_score',
  'actor',
  'note',
  'source_url',
  'apply_url',
];

export function formatDisagreementsCsv(items: CalibrationDisagreementItem[]): string {
  const lines = [HEADER.join(',')];
  for (const item of items) {
    lines.push(
      [
        escapeCsvCell(item.reviewActionId),
        escapeCsvCell(item.createdAt),
        escapeCsvCell(item.jobId),
        escapeCsvCell(item.jobTitle),
        escapeCsvCell(item.jobSlug),
        escapeCsvCell(item.companyName),
        escapeCsvCell(item.humanAction),
        escapeCsvCell(item.reasonCode),
        escapeCsvCell(item.aiVerdict),
        escapeCsvCell(item.aiConfidence),
        escapeCsvCell(item.riskScore),
        escapeCsvCell(item.actor),
        escapeCsvCell(item.note),
        escapeCsvCell(item.sourceUrl),
        escapeCsvCell(item.applyUrl),
      ].join(','),
    );
  }
  return `${lines.join('\r\n')}\r\n`;
}
