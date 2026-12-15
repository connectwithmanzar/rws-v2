import {
  ReferralProgramPublicSchema,
  type ProgramKind,
  type ReferralProgramPublic,
} from '../../schemas/referrals';

export type ReferralWhoFilter = 'all' | 'anyone' | 'members';
export type ReferralMembershipFilter = 'all' | 'not_required' | 'required';

export interface ReferralDirectoryFilters {
  kind: ProgramKind | 'all';
  who: ReferralWhoFilter;
  membership: ReferralMembershipFilter;
}

export interface ReferralKindMeta {
  kind: ProgramKind;
  heading: string;
  description: string;
  badgeLabel: string;
}

export const REFERRAL_KIND_ORDER: readonly ProgramKind[] = ['worker', 'client', 'recruiter'];

export const REFERRAL_KIND_META: Record<ProgramKind, ReferralKindMeta> = {
  worker: {
    kind: 'worker',
    heading: 'Worker referrals',
    description: 'You refer a person who does the work',
    badgeLabel: 'Worker referral',
  },
  client: {
    kind: 'client',
    heading: 'Client referrals',
    description: 'You refer a company looking to hire',
    badgeLabel: 'Client referral',
  },
  recruiter: {
    kind: 'recruiter',
    heading: 'Recruiter programs',
    description: 'Independent recruiters and sourcing partners',
    badgeLabel: 'Recruiter program',
  },
};

export const REFERRAL_DISCLOSURE_AFFILIATE =
  'RWS may earn a fee if you join through this link, at no cost to you';
export const REFERRAL_DISCLOSURE_DIRECT = 'Direct program link — RWS earns no affiliate fee here';

export const EXCLUDED_REFERRAL_SLUGS = new Set<string>(['onfrontiers']);

export function isReferralProgramPubliclyAllowed(
  program: Pick<ReferralProgramPublic, 'slug' | 'companySlug' | 'companyName'>,
): boolean {
  const slugLower = program.slug.trim().toLowerCase();
  const companySlugLower = program.companySlug.trim().toLowerCase();
  const companyNameLower = program.companyName.trim().toLowerCase();
  return (
    !EXCLUDED_REFERRAL_SLUGS.has(slugLower) &&
    !EXCLUDED_REFERRAL_SLUGS.has(companySlugLower) &&
    !companyNameLower.includes('onfrontiers')
  );
}

export function sortReferralProgramsAlphabetical<
  T extends Pick<ReferralProgramPublic, 'name' | 'slug'>,
>(programs: readonly T[]): T[] {
  // Never sort by payout amount or affiliate status; strict alphabetical order only.
  return [...programs].sort((a, b) => {
    const byName = a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
    if (byName !== 0) return byName;
    return a.slug.localeCompare(b.slug, 'en', { sensitivity: 'base' });
  });
}

export function classifiesAsAnyoneCanRefer(
  program: Pick<ReferralProgramPublic, 'whoCanRefer' | 'membershipRequired'>,
): boolean {
  if (program.membershipRequired === false) return true;
  if (program.membershipRequired === true) return false;
  const text = (program.whoCanRefer ?? '').trim().toLowerCase();
  if (!text) return false;
  if (
    text.startsWith('anyone') ||
    text.includes('no need to be') ||
    text.includes('third parties welcome') ||
    text.includes('anyone can refer')
  ) {
    return true;
  }
  return false;
}

export function filterEligibleReferralPrograms<
  T extends Pick<
    ReferralProgramPublic,
    'slug' | 'companySlug' | 'companyName' | 'programKind' | 'whoCanRefer' | 'membershipRequired'
  >,
>(programs: readonly T[], filters: ReferralDirectoryFilters): T[] {
  return programs.filter((program) => {
    if (!isReferralProgramPubliclyAllowed(program)) {
      return false;
    }

    if (filters.kind !== 'all' && program.programKind !== filters.kind) {
      return false;
    }

    switch (filters.who) {
      case 'all':
        break;
      case 'anyone':
        if (!classifiesAsAnyoneCanRefer(program)) return false;
        break;
      case 'members':
        if (classifiesAsAnyoneCanRefer(program)) return false;
        break;
      default: {
        const _exhaustive: never = filters.who;
        return _exhaustive;
      }
    }

    switch (filters.membership) {
      case 'all':
        break;
      case 'not_required':
        if (program.membershipRequired !== false) return false;
        break;
      case 'required':
        if (program.membershipRequired !== true) return false;
        break;
      default: {
        const _exhaustive: never = filters.membership;
        return _exhaustive;
      }
    }

    return true;
  });
}

export interface GroupedReferralPrograms {
  kind: ProgramKind;
  meta: ReferralKindMeta;
  programs: ReferralProgramPublic[];
}

export function groupReferralProgramsByKind(
  programs: readonly ReferralProgramPublic[],
): GroupedReferralPrograms[] {
  const byKind: Record<ProgramKind, ReferralProgramPublic[]> = {
    worker: [],
    client: [],
    recruiter: [],
  };

  for (const program of programs) {
    if (!isReferralProgramPubliclyAllowed(program)) continue;
    switch (program.programKind) {
      case 'worker':
        byKind.worker.push(program);
        break;
      case 'client':
        byKind.client.push(program);
        break;
      case 'recruiter':
        byKind.recruiter.push(program);
        break;
      default: {
        const _exhaustive: never = program.programKind;
        throw new Error(`Unsupported program kind: ${String(_exhaustive)}`);
      }
    }
  }

  return REFERRAL_KIND_ORDER.map((kind) => ({
    kind,
    meta: REFERRAL_KIND_META[kind],
    programs: sortReferralProgramsAlphabetical(byKind[kind]),
  })).filter((group) => group.programs.length > 0);
}

export function detectPayoutCaution(payoutText: string): string | null {
  const lower = payoutText.toLowerCase();
  if (
    /\b(token|tokens|btrst|bdt|crypto|data points|points,?\s+not\s+(?:money|cash))\b/i.test(lower)
  ) {
    return 'Token or points payout (not cash). Check redemption rules before participating.';
  }
  if (/\b(gift card|gift cards|tremendous|voucher|vouchers)\b/i.test(lower)) {
    return 'Gift card or voucher payout rather than direct cash.';
  }
  return null;
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function normalizeReferralDateIso(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (dateOnlyMatch) {
    return `${dateOnlyMatch[1]}-${dateOnlyMatch[2]}-${dateOnlyMatch[3]}`;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

export function formatReferralCheckedDate(value: string | null): string {
  const iso = normalizeReferralDateIso(value);
  if (!iso) return 'Date unavailable';
  const [y, m, d] = iso.split('-');
  const monthIdx = Number(m) - 1;
  const month = SHORT_MONTHS[monthIdx];
  const dayNum = Number(d);
  if (!month || !Number.isFinite(dayNum)) return iso;
  return `${dayNum} ${month} ${y}`;
}

export function isNavigableExternalUrl(raw: string | null | undefined): raw is string {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' && parsed.hostname.includes('.');
  } catch {
    return false;
  }
}

export function formatMembershipLabel(membershipRequired: boolean | null): string {
  if (membershipRequired === false) return 'No account required';
  if (membershipRequired === true) return 'Membership required';
  return 'Check program terms';
}

export function parseReferralFiltersFromSearchParams(
  searchParams: URLSearchParams,
): ReferralDirectoryFilters {
  const rawKind = searchParams.get('kind')?.trim().toLowerCase();
  const kind: ReferralDirectoryFilters['kind'] =
    rawKind === 'worker' || rawKind === 'client' || rawKind === 'recruiter' ? rawKind : 'all';

  const rawWho = searchParams.get('who')?.trim().toLowerCase();
  const who: ReferralWhoFilter = rawWho === 'anyone' || rawWho === 'members' ? rawWho : 'all';

  const rawMembership = searchParams.get('membership')?.trim().toLowerCase();
  const membership: ReferralMembershipFilter =
    rawMembership === 'not_required' || rawMembership === 'required' ? rawMembership : 'all';

  return { kind, who, membership };
}

export function validateReferralProgramList(rows: unknown[]): ReferralProgramPublic[] {
  return rows.map((row) => ReferralProgramPublicSchema.parse(row));
}
