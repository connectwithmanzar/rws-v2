import { ReferralProgramPublicSchema, type ReferralProgramPublic } from '../../schemas/referrals';

// Sample referral programs used ONLY in WORKER_ENV === 'preview' when visual state
// query parameters (?state=success or ?state=long) are requested and DB is absent.
export function getPreviewSampleReferrals(variant: 'success' | 'long'): ReferralProgramPublic[] {
  const base: ReferralProgramPublic[] = [
    ReferralProgramPublicSchema.parse({
      id: '50000000-0000-4000-8000-000000000003',
      slug: 'bairesdev',
      name: 'BairesDev',
      programKind: 'worker',
      hiresFor: 'Remote software engineering roles at BairesDev',
      payoutText:
        '$1,000 per successful referral; $1,300 if the referral is a woman. Hired within 6 months and stays 3 months; paid 20–40 days after 90 days.',
      whoCanRefer: 'Anyone, including non-employees (paid by bank transfer or PayPal)',
      geography: 'Global (Americas & remote)',
      programUrl: 'https://www.bairesdev.com/referrals-program/',
      termsUrl: 'https://www.bairesdev.com/referrals-program/',
      membershipRequired: false,
      affiliateUrl: null,
      termsCheckedAt: '2026-12-11',
      updatedAt: '2026-12-11',
      companySlug: 'bairesdev',
      companyName: 'BairesDev',
    }),
    ReferralProgramPublicSchema.parse({
      id: '50000000-0000-4000-8000-000000000001',
      slug: 'turing-referrals',
      name: 'Turing Talent Referral Program',
      programKind: 'worker',
      hiresFor: 'Remote software engineers & AI researchers',
      payoutText:
        'Reward shown per job in the Referral Dashboard; paid after the referral is hired and completes 10 working hours.',
      whoCanRefer: 'Turing account holders (ID, tax, and payment setup required)',
      geography: 'Global',
      programUrl: 'https://help.turing.com/articles/4517961572-how-do-i-refer-someone',
      termsUrl: 'https://www.turing.com/terms',
      membershipRequired: true,
      affiliateUrl: null,
      termsCheckedAt: '2026-12-11',
      updatedAt: '2026-12-11',
      companySlug: 'turing',
      companyName: 'Turing',
    }),
    ReferralProgramPublicSchema.parse({
      id: '50000000-0000-4000-8000-000000000004',
      slug: 'upwork-client',
      name: 'Upwork',
      programKind: 'client',
      hiresFor: 'Freelance marketplace (client hiring referrals)',
      payoutText:
        '70% of first contract spend up to $250 per new client; 10% (up to $250) for existing clients. The FAQ on the same page says max $150 per transaction.',
      whoCanRefer: 'Anyone; international affiliates accepted; runs on Impact',
      geography: 'Global',
      programUrl: 'https://www.upwork.com/affiliates',
      termsUrl: 'https://www.upwork.com/legal',
      membershipRequired: false,
      affiliateUrl: 'https://www.upwork.com/affiliates?rws_ref=sample',
      termsCheckedAt: '2026-12-11',
      updatedAt: '2026-12-11',
      companySlug: 'upwork',
      companyName: 'Upwork',
    }),
    ReferralProgramPublicSchema.parse({
      id: '50000000-0000-4000-8000-000000000005',
      slug: 'paraform-recruiter',
      name: 'Paraform',
      programKind: 'recruiter',
      hiresFor: 'Recruiter marketplace (full-time roles at startups)',
      payoutText:
        'Success fee on placement; page shows an example 80% fee split. Amount varies by role; not a fixed published fee.',
      whoCanRefer: 'Independent recruiters and agencies',
      geography: 'US & remote startups',
      programUrl: 'https://www.paraform.com/recruiters',
      termsUrl: 'https://www.paraform.com/recruiting-agreement',
      membershipRequired: false,
      affiliateUrl: null,
      termsCheckedAt: '2026-12-11',
      updatedAt: '2026-12-11',
      companySlug: 'paraform',
      companyName: 'Paraform',
    }),
  ];

  if (variant === 'success') {
    return base;
  }

  return [
    ...base,
    ReferralProgramPublicSchema.parse({
      id: '50000000-0000-4000-8000-000000000006',
      slug: 'braintrust',
      name: 'Braintrust',
      programKind: 'worker',
      hiresFor: 'Freelance tech roles (engineers, designers)',
      payoutText:
        "Talent: 1% of the talent's billings, up to $10K worth of BTRST tokens. Paid in the BTRST token, not cash.",
      whoCanRefer: 'Any Braintrust account holder (need not be approved talent)',
      geography: 'Global',
      programUrl:
        'https://support.usebraintrust.com/hc/en-us/articles/14305692793367-Referring-Talent-to-Braintrust',
      termsUrl: 'https://www.usebraintrust.com/terms',
      membershipRequired: true,
      affiliateUrl: null,
      termsCheckedAt: '2026-12-11',
      updatedAt: '2026-12-11',
      companySlug: 'braintrust',
      companyName: 'Braintrust',
    }),
    ReferralProgramPublicSchema.parse({
      id: '50000000-0000-4000-8000-000000000008',
      slug: 'mercor-long-sample',
      name: 'Mercor (Extended Copy Test)',
      programKind: 'worker',
      hiresFor:
        'Expert and contract AI engineering, scientific evaluation, medical, and legal advisory projects billed hourly or per deliverable',
      payoutText:
        '20% of the referred expert’s eligible earnings (hourly pay and bonuses), capped at 4x the hourly rate of their first accepted offer; one-time-payment listings excluded. Always obtain candidate consent before sharing personal details.',
      whoCanRefer:
        'Anyone worldwide; you do not need to be employed by Mercor, though identity verification is required prior to payout disbursement',
      geography: 'Global (subject to payout processor eligibility)',
      programUrl: 'https://www.mercor.com/referrals/',
      termsUrl: 'https://talent.docs.mercor.com/policies/referrals',
      membershipRequired: false,
      affiliateUrl: 'https://www.mercor.com/referrals/?rws_ref=sample',
      termsCheckedAt: '2026-12-11',
      updatedAt: '2026-12-11',
      companySlug: 'mercor',
      companyName: 'Mercor',
    }),
  ];
}
