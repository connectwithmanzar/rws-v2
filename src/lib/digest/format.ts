import { WORK_TYPE_LABELS, formatLocationRule, formatPayDisplay } from '../jobs/filters';
import type { DigestRoleItem } from '../../schemas/alerts';
import type { LocationPolicy, PayPeriod, WorkType } from '../../schemas/jobs';

export interface DigestCandidateJob {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  workType: WorkType;
  locationPolicy: LocationPolicy;
  allowedCountries: string[];
  allowedRegions: string[];
  payMin: number | null;
  payMax: number | null;
  currency: string | null;
  payPeriod: PayPeriod | null;
  postedAt: string | null;
  approvedAt: string | null;
  companyName: string;
}

const WORK_TYPE_PRIORITY: readonly WorkType[] = [
  'full_time',
  'part_time',
  'freelance',
  'ai_training',
];

export function getIsoWeekStartUtc(date: Date = new Date()): string {
  const copy = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = copy.getUTCDay(); // 0=Sun, 1=Mon, ...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  copy.setUTCDate(copy.getUTCDate() + diffToMonday);
  return copy.toISOString().slice(0, 10);
}

export function jobPublicToDigestRole(job: DigestCandidateJob, siteOrigin: string): DigestRoleItem {
  const baseOrigin = siteOrigin.replace(/\/+$/, '');
  return {
    id: job.id,
    slug: job.slug,
    title: job.title,
    companyName: job.companyName,
    workTypeLabel: WORK_TYPE_LABELS[job.workType],
    locationLabel: formatLocationRule(job),
    payLabel: formatPayDisplay(job).text,
    summary:
      job.summary && job.summary.trim().length > 0
        ? job.summary.trim()
        : `${WORK_TYPE_LABELS[job.workType]} remote role at ${job.companyName}.`,
    roleUrl: `${baseOrigin}/jobs/${job.slug}`,
    applyRedirectUrl: `${baseOrigin}/go/${job.id}?ch=email`,
  };
}

/**
 * Selects the week's strongest approved roles prioritizing stated pay and work-type variety.
 * Never invents fields; strictly uses vetted job metadata.
 */
export function pickWeeklyDigestRoles<T extends DigestCandidateJob>(
  candidates: readonly T[],
  limit = 8,
  excludeIds: ReadonlySet<string> = new Set(),
): T[] {
  const filtered = candidates.filter((j) => !excludeIds.has(j.id));
  const sorted = [...filtered].sort((a, b) => {
    const aHasPay = a.payMin !== null || a.payMax !== null ? 1 : 0;
    const bHasPay = b.payMin !== null || b.payMax !== null ? 1 : 0;
    if (aHasPay !== bHasPay) return bHasPay - aHasPay;

    const aDate = Date.parse(a.approvedAt ?? a.postedAt ?? '1970-01-01');
    const bDate = Date.parse(b.approvedAt ?? b.postedAt ?? '1970-01-01');
    return bDate - aDate;
  });

  const picked: T[] = [];
  const usedIds = new Set<string>();

  // Round-robin across work types first so the shortlist spans full-time, part-time, freelance & AI training
  let addedInPass = true;
  while (picked.length < limit && addedInPass) {
    addedInPass = false;
    for (const wt of WORK_TYPE_PRIORITY) {
      if (picked.length >= limit) break;
      const next = sorted.find((j) => j.workType === wt && !usedIds.has(j.id));
      if (next) {
        picked.push(next);
        usedIds.add(next.id);
        addedInPass = true;
      }
    }
  }

  return picked;
}

export function formatTelegramChannelDraft(
  roles: readonly DigestRoleItem[],
  siteOrigin: string,
  dateLabel: string,
): string {
  const baseOrigin = siteOrigin.replace(/\/+$/, '');
  const slice = roles.slice(0, 5);
  const lines: string[] = [
    `Remote Work Syndicate — Vetted shortlist (${dateLabel})`,
    '',
    ...slice.flatMap((role, idx) => [
      `${idx + 1}. ${role.title} — ${role.companyName}`,
      `   ${role.workTypeLabel} · ${role.locationLabel} · ${role.payLabel}`,
      `   ${baseOrigin}/jobs/${role.slug}?ch=telegram`,
    ]),
    '',
    `More vetted remote roles: ${baseOrigin}/jobs`,
  ];

  const text = lines.join('\n').trim();
  return text.length > 3900 ? `${text.slice(0, 3897)}...` : text;
}

export function formatWhatsAppChannelDraft(
  roles: readonly DigestRoleItem[],
  siteOrigin: string,
  dateLabel: string,
): string {
  const baseOrigin = siteOrigin.replace(/\/+$/, '');
  const slice = roles.slice(0, 5);
  const lines: string[] = [
    `*Remote Work Syndicate — ${dateLabel}*`,
    'Hand-vetted remote roles checked for direct links and stated pay:',
    '',
    ...slice.flatMap((role, idx) => [
      `${idx + 1}) *${role.title}* (${role.companyName})`,
      `${role.workTypeLabel} · ${role.locationLabel} · ${role.payLabel}`,
      `${baseOrigin}/jobs/${role.slug}?ch=whatsapp`,
      '',
    ]),
    `Full shortlist: ${baseOrigin}/jobs`,
  ];

  const text = lines.join('\n').trim();
  return text.length > 3900 ? `${text.slice(0, 3897)}...` : text;
}

export function buildDefaultDigestSubject(weekStart: string, count: number): string {
  return `RWS Weekly Shortlist (${weekStart}): ${count} vetted remote ${count === 1 ? 'role' : 'roles'}`.slice(
    0,
    150,
  );
}

export function buildDefaultDigestIntro(roles: readonly DigestRoleItem[]): string {
  const types = Array.from(new Set(roles.map((r) => r.workTypeLabel)));
  const typeSummary = types.length > 0 ? types.join(', ') : 'remote';
  return `This week’s verified shortlist covers ${roles.length} newly vetted roles (${typeSummary}) linking straight to each employer’s official application page.`;
}
