import { beforeEach, describe, expect, it } from 'vitest';
import {
  getPreviewReferralClickCount,
  getPreviewSnapshot,
  previewUpdateReferral,
  resetPreviewAdminState,
  trackPreviewReferralClick,
} from '../../src/lib/admin/preview-store';
import {
  detectPayoutCaution,
  filterEligibleReferralPrograms,
  groupReferralProgramsByKind,
  sortReferralProgramsAlphabetical,
} from '../../src/lib/referrals/sort';
import type { ReferralProgramPublic } from '../../src/schemas/referrals';

function makeProgram(overrides: Partial<ReferralProgramPublic>): ReferralProgramPublic {
  return {
    id: '50000000-0000-4000-8000-000000000099',
    slug: 'sample-program',
    name: 'Sample Program',
    programKind: 'worker',
    hiresFor: 'Remote engineering',
    payoutText: '$100 bonus after 10 hours',
    whoCanRefer: 'Anyone',
    geography: 'Global',
    programUrl: 'https://example.com/refer',
    termsUrl: 'https://example.com/terms',
    membershipRequired: false,
    affiliateUrl: null,
    termsCheckedAt: '2026-12-11',
    updatedAt: '2026-12-11',
    companySlug: 'sample-co',
    companyName: 'Sample Co',
    ...overrides,
  };
}

describe('Referral directory sorting, exclusions, and disclosures', () => {
  beforeEach(() => {
    resetPreviewAdminState();
  });

  it('sorts programs strictly alphabetically regardless of payout amount or affiliate status', () => {
    const programs: ReferralProgramPublic[] = [
      makeProgram({
        id: '50000000-0000-4000-8000-000000000001',
        slug: 'zeta-big-affiliate',
        name: 'Zeta High Payout',
        payoutText: '$50,000 bonus per referral',
        affiliateUrl: 'https://zeta.example/?ref=rws',
      }),
      makeProgram({
        id: '50000000-0000-4000-8000-000000000002',
        slug: 'alpha-small-direct',
        name: 'Alpha Small Direct',
        payoutText: '$10 gift card',
        affiliateUrl: null,
      }),
      makeProgram({
        id: '50000000-0000-4000-8000-000000000003',
        slug: 'mid-affiliate',
        name: 'Mid Tier Program',
        payoutText: '$2,500 per client',
        affiliateUrl: 'https://mid.example/?ref=rws',
      }),
    ];

    const sorted = sortReferralProgramsAlphabetical(programs);
    expect(sorted.map((p) => p.name)).toEqual([
      'Alpha Small Direct',
      'Mid Tier Program',
      'Zeta High Payout',
    ]);
  });

  it('groups programs by kind (worker, client, recruiter) sorted alphabetically within each group', () => {
    const programs: ReferralProgramPublic[] = [
      makeProgram({ slug: 'rec-b', name: 'Zulu Recruit', programKind: 'recruiter' }),
      makeProgram({ slug: 'rec-a', name: 'Alpha Recruit', programKind: 'recruiter' }),
      makeProgram({
        slug: 'cli-b',
        name: 'Beta Client',
        programKind: 'client',
        affiliateUrl: 'https://beta.example/?ref=1',
      }),
      makeProgram({ slug: 'wrk-b', name: 'Outlier', programKind: 'worker' }),
      makeProgram({ slug: 'wrk-a', name: 'Arbolus', programKind: 'worker', payoutText: '$10' }),
    ];

    const groups = groupReferralProgramsByKind(programs);
    expect(groups.map((g) => g.kind)).toEqual(['worker', 'client', 'recruiter']);
    expect(groups[0]?.programs.map((p) => p.name)).toEqual(['Arbolus', 'Outlier']);
    expect(groups[2]?.programs.map((p) => p.name)).toEqual(['Alpha Recruit', 'Zulu Recruit']);
  });

  it('excludes OnFrontiers everywhere and filters by kind, whoCanRefer, and membershipRequired', () => {
    const programs: ReferralProgramPublic[] = [
      makeProgram({
        slug: 'onfrontiers',
        name: 'OnFrontiers',
        companySlug: 'onfrontiers',
        companyName: 'OnFrontiers',
        whoCanRefer: 'Anyone',
        membershipRequired: false,
      }),
      makeProgram({
        slug: 'bairesdev',
        name: 'BairesDev',
        programKind: 'worker',
        whoCanRefer: 'Anyone, including non-employees',
        membershipRequired: false,
      }),
      makeProgram({
        slug: 'turing',
        name: 'Turing',
        programKind: 'worker',
        whoCanRefer: 'Turing account holders',
        membershipRequired: true,
      }),
      makeProgram({
        slug: 'upwork-client',
        name: 'Upwork',
        programKind: 'client',
        whoCanRefer: 'Anyone; international affiliates accepted',
        membershipRequired: false,
      }),
    ];

    const all = filterEligibleReferralPrograms(programs, {
      kind: 'all',
      who: 'all',
      membership: 'all',
    });
    expect(all.some((p) => p.slug === 'onfrontiers')).toBe(false);
    expect(all.map((p) => p.slug)).toEqual(['bairesdev', 'turing', 'upwork-client']);

    const openAnyone = filterEligibleReferralPrograms(programs, {
      kind: 'all',
      who: 'anyone',
      membership: 'not_required',
    });
    expect(openAnyone.map((p) => p.slug)).toEqual(['bairesdev', 'upwork-client']);

    const membersOnly = filterEligibleReferralPrograms(programs, {
      kind: 'worker',
      who: 'members',
      membership: 'required',
    });
    expect(membersOnly.map((p) => p.slug)).toEqual(['turing']);
  });

  it('flags token/points and gift-card payouts cleanly without calling tokens cash', () => {
    const tokenCaution = detectPayoutCaution(
      'Talent: 1% of billings, up to $10K worth of BTRST tokens. Paid in the BTRST token, not cash.',
    );
    expect(tokenCaution).toContain('Token or points payout');
    expect(tokenCaution).toContain('not cash');

    const giftCardCaution = detectPayoutCaution('$200 Tremendous gift card per full-time hire.');
    expect(giftCardCaution).toContain('Gift card or voucher payout');

    expect(detectPayoutCaution('$1,000 paid by bank transfer or PayPal')).toBeNull();
  });

  it('prevents publishing OnFrontiers and tracks 1 click per published /go/ref redirect', () => {
    const snapshot = getPreviewSnapshot(false);
    const onfrontiers = snapshot.referrals.find((r) => r.slug === 'onfrontiers');
    expect(onfrontiers).toBeDefined();

    expect(() =>
      previewUpdateReferral('admin@test', {
        programId: onfrontiers!.id,
        publicPostingAllowed: true,
        needsRecheck: false,
        termsCheckedAt: '2026-12-11',
        status: 'published',
      }),
    ).toThrow(/OnFrontiers/);

    const upwork = snapshot.referrals.find((r) => r.slug === 'upwork-client')!;
    // Draft redirect returns null and logs zero clicks
    expect(trackPreviewReferralClick(upwork.id, 'web', 'US')).toBeNull();
    expect(getPreviewReferralClickCount(upwork.id)).toBe(0);

    // After publishing with termsCheckedAt + publicPostingAllowed=true + needsRecheck=false
    previewUpdateReferral('admin@test', {
      programId: upwork.id,
      publicPostingAllowed: true,
      needsRecheck: false,
      termsCheckedAt: '2026-12-11',
      status: 'published',
    });

    const target = trackPreviewReferralClick(upwork.id, 'web', 'US');
    expect(target).toBe(upwork.affiliateUrl);
    expect(getPreviewReferralClickCount(upwork.id)).toBe(1);
  });
});
