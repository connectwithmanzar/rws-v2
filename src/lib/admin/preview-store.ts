import { evaluateRules, type RulesEvaluationResult } from '../../../scripts/vet/rules';
import { computeRiskScore, type CompanyTier } from '../../../scripts/vet/score';
import { computeAiAgreed } from '../../db/admin';
import { AppError } from '../errors';
import { isReferralProgramPubliclyAllowed } from '../referrals/sort';
import { isCalibrationMet } from '../vet/auto-approve';
import type {
  AdminAuditItem,
  AdminJobActionInput,
  AdminJobItem,
  AdminReferralItem,
  AdminReportItem,
  AdminSnapshot,
  AdminSourceItem,
  CalibrationDisagreementItem,
  CalibrationReport,
  ManualAddInput,
  ResolveReportInput,
  UpdateReferralInput,
  UpdateSourceInput,
} from '../../schemas/admin';
import type { RejectReason, WorkType } from '../../schemas/jobs';
import {
  ReferralProgramPublicSchema,
  type ProgramKind,
  type ReferralProgramPublic,
} from '../../schemas/referrals';

// TODO(secret DATABASE_URL_ADMIN): In-memory preview store is used ONLY when
// WORKER_ENV === 'preview' and DATABASE_URL_ADMIN is absent (local & CI Playwright e2e).

interface PreviewReferralClick {
  programId: string;
  channel: string;
  country: string | null;
  at: string;
}

interface PreviewState {
  jobs: AdminJobItem[];
  reports: AdminReportItem[];
  sources: AdminSourceItem[];
  referrals: AdminReferralItem[];
  referralClicks: PreviewReferralClick[];
  audit: AdminAuditItem[];
  categories: { slug: string; name: string }[];
  calibration: {
    decisions: number;
    agreedCount: number;
    humanApprovals: number;
  };
  disagreements: CalibrationDisagreementItem[];
  nextAuditId: number;
}

declare global {
  var __rwsPreviewAdminState: PreviewState | undefined;
}

function makeUuid(prefix: string, index: number): string {
  return `${prefix}-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'item'
  );
}

function createInitialPreviewState(): PreviewState {
  const categories = [
    { slug: 'software-engineering', name: 'Software Engineering' },
    { slug: 'product-design', name: 'Product & Design' },
    { slug: 'operations-admin', name: 'Operations & Admin' },
    { slug: 'customer-support', name: 'Customer Support' },
    { slug: 'ai-training-data', name: 'AI Training & Data' },
    { slug: 'writing-content', name: 'Writing & Content' },
  ];

  const sourceGreenhouseId = makeUuid('20000000', 1);
  const sourceRemotiveId = makeUuid('20000000', 2);
  const sourceRemoteOkId = makeUuid('20000000', 3);
  const sourceManualId = makeUuid('20000000', 4);

  const sources: AdminSourceItem[] = [
    {
      id: sourceGreenhouseId,
      name: 'PostHog (Greenhouse)',
      kind: 'greenhouse_board',
      boardToken: 'posthog',
      termsUrl: 'https://posthog.com/careers',
      termsCheckedAt: '2026-12-01',
      termsNotes: 'Public Greenhouse JSON board.',
      licenseMode: 'summary_link',
      trust: 5,
      allowListed: false,
      enabled: true,
      lastFetchedAt: '2026-12-11T18:00:00.000Z',
      lastError: null,
    },
    {
      id: sourceRemotiveId,
      name: 'Remotive API',
      kind: 'remotive_api',
      boardToken: null,
      termsUrl: 'https://remotive.com/api-documentation',
      termsCheckedAt: '2026-12-01',
      termsNotes: 'Max 4 fetches/day, 24h delay, link-only with Found on Remotive credit.',
      licenseMode: 'link_only',
      trust: 4,
      allowListed: false,
      enabled: true,
      lastFetchedAt: '2026-12-11T17:00:00.000Z',
      lastError: null,
    },
    {
      id: sourceRemoteOkId,
      name: 'Remote OK API',
      kind: 'remoteok_api',
      boardToken: null,
      termsUrl: 'https://remoteok.com/api',
      termsCheckedAt: '2026-12-01',
      termsNotes: 'Followed link back + credit, no logo.',
      licenseMode: 'summary_link',
      trust: 3,
      allowListed: false,
      enabled: true,
      lastFetchedAt: '2026-12-11T16:00:00.000Z',
      lastError: null,
    },
    {
      id: sourceManualId,
      name: 'Manual add',
      kind: 'manual',
      boardToken: null,
      termsUrl: null,
      termsCheckedAt: null,
      termsNotes: null,
      licenseMode: 'manual',
      trust: 4,
      allowListed: false,
      enabled: true,
      lastFetchedAt: null,
      lastError: null,
    },
  ];

  const sampleRoles: Array<{
    title: string;
    company: string;
    domain: string;
    workType: WorkType;
    categorySlug: string;
    categoryName: string;
    payMin: number | null;
    payMax: number | null;
    currency: string | null;
    payPeriod: AdminJobItem['payPeriod'];
    riskScore: number;
    riskBand: AdminJobItem['riskBand'];
    aiVerdict: AdminJobItem['aiVerdict'];
    aiConfidence: number;
    flags: string[];
    summary: string;
    quote: string;
  }> = [
    {
      title: 'Senior Support Systems Specialist',
      company: 'Meridian Cloud Ops',
      domain: 'meridiancloud.example',
      workType: 'full_time',
      categorySlug: 'customer-support',
      categoryName: 'Customer Support',
      payMin: 82000,
      payMax: 98000,
      currency: 'USD',
      payPeriod: 'year',
      riskScore: 34,
      riskBand: 'medium',
      aiVerdict: 'uncertain',
      aiConfidence: 0.72,
      flags: ['apply_domain_differs'],
      summary:
        'Meridian Cloud Ops is hiring a full-time remote specialist to maintain customer support tooling and triage escalations.',
      quote: 'Maintain Zendesk workflows and escalate billing incidents during EU/US overlap.',
    },
    {
      title: 'Part-Time AI Code Quality Reviewer',
      company: 'Verity Labs',
      domain: 'veritylabs.example',
      workType: 'ai_training',
      categorySlug: 'ai-training-data',
      categoryName: 'AI Training & Data',
      payMin: 42,
      payMax: 58,
      currency: 'USD',
      payPeriod: 'hour',
      riskScore: 18,
      riskBand: 'low',
      aiVerdict: 'legit',
      aiConfidence: 0.91,
      flags: [],
      summary:
        'Verity Labs needs asynchronous code reviewers to grade TypeScript and SQL reasoning chains at $42–$58/hour.',
      quote: 'Flexible 10 to 25 hours weekly reviewing TypeScript pull request benchmarks.',
    },
  ];

  const jobs: AdminJobItem[] = [];
  for (let i = 1; i <= 20; i++) {
    const template = sampleRoles[(i - 1) % sampleRoles.length];
    if (!template) continue;
    const workTypes: WorkType[] = ['full_time', 'part_time', 'freelance', 'ai_training'];
    const fallbackWorkType = workTypes[(i - 1) % workTypes.length] ?? 'full_time';
    const wt = i <= 2 ? template.workType : fallbackWorkType;
    const isHourly = wt !== 'full_time';
    const score = Math.max(4, 42 - i * 2);
    jobs.push({
      id: makeUuid('10000000', i),
      title: `${template.title} #${i}`,
      slug: `preview-queue-role-${i}`,
      summary: `${template.summary} (Batch role #${i}).`,
      workType: wt,
      seniority: i % 2 === 0 ? 'mid' : 'senior',
      categorySlug: template.categorySlug,
      categoryName: template.categoryName,
      skills: ['TypeScript', 'PostgreSQL', 'Async Writing'],
      hoursMin: isHourly ? 15 : 40,
      hoursMax: isHourly ? 25 : 40,
      locationPolicy: i % 3 === 0 ? 'countries' : 'anywhere',
      allowedCountries: i % 3 === 0 ? ['US', 'CA', 'GB'] : [],
      allowedRegions: [],
      payMin: isHourly ? 40 + i : 85000 + i * 1000,
      payMax: isHourly ? 55 + i : 105000 + i * 1000,
      currency: 'USD',
      payPeriod: isHourly ? 'hour' : 'year',
      paySource: 'posting',
      applyUrl: `https://${template.domain}/careers/role-${i}`,
      sourceUrl: `https://${template.domain}/jobs/role-${i}`,
      linkStatus: 'live',
      status: 'review',
      rejectReason: null,
      riskScore: score,
      riskBand: score >= 25 ? 'medium' : 'low',
      riskFlags: template.flags,
      aiVerdict: i === 1 ? 'uncertain' : 'legit',
      aiConfidence: i === 1 ? 0.72 : 0.92,
      aiFlags: template.flags,
      evidenceQuotes: [template.quote],
      rulesFlags: template.flags,
      autoApproved: false,
      approvedAt: null,
      postedAt: '2026-12-11T10:00:00.000Z',
      createdAt: '2026-12-11T11:00:00.000Z',
      companyId: makeUuid('30000000', ((i - 1) % 5) + 1),
      companyName: i === 1 ? 'Meridian Cloud Ops' : `Sample Partner ${((i - 1) % 5) + 1}`,
      companyDomain: template.domain,
      companyTier: i % 2 === 0 ? 'A' : 'B',
      companyEvidence: [
        {
          kind: 'dns',
          url: `https://${template.domain}`,
          checked_at: '2026-12-11',
          note: 'Resolvable domain, RDAP age 4+ years.',
        },
      ],
      sourceId: i % 2 === 0 ? sourceGreenhouseId : sourceRemotiveId,
      sourceName: i % 2 === 0 ? 'PostHog (Greenhouse)' : 'Remotive API',
      sourceKind: i % 2 === 0 ? 'greenhouse_board' : 'remotive_api',
    });
  }

  // Item 21: non-full-time role without pay to test pay-rule guard cleanly without blocking 20-role fast clear
  jobs.push({
    id: makeUuid('10000000', 21),
    title: 'Freelance Technical Documentation Reviewer (Missing Pay)',
    slug: 'preview-queue-role-21-missing-pay',
    summary:
      'Northstar Docs needs a freelance reviewer to audit API reference pages asynchronously each sprint.',
    workType: 'freelance',
    seniority: 'mid',
    categorySlug: 'writing-content',
    categoryName: 'Writing & Content',
    skills: ['OpenAPI', 'Technical Writing'],
    hoursMin: 10,
    hoursMax: 20,
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    payMin: null,
    payMax: null,
    currency: null,
    payPeriod: null,
    paySource: null,
    applyUrl: 'https://northstardocs.example/careers/reviewer',
    sourceUrl: 'https://northstardocs.example/careers/reviewer',
    linkStatus: 'live',
    status: 'review',
    rejectReason: null,
    riskScore: 4,
    riskBand: 'low',
    riskFlags: ['pay_missing'],
    aiVerdict: 'legit',
    aiConfidence: 0.85,
    aiFlags: [],
    evidenceQuotes: ['Audit API reference pages asynchronously each sprint.'],
    rulesFlags: ['pay_missing'],
    autoApproved: false,
    approvedAt: null,
    postedAt: '2026-12-11T09:00:00.000Z',
    createdAt: '2026-12-11T11:30:00.000Z',
    companyId: makeUuid('30000000', 6),
    companyName: 'Northstar Docs Ltd',
    companyDomain: 'northstardocs.example',
    companyTier: 'B',
    companyEvidence: [
      { kind: 'rdap', checked_at: '2026-12-11', note: 'Domain registered 2021-04-12' },
    ],
    sourceId: sourceRemoteOkId,
    sourceName: 'Remote OK API',
    sourceKind: 'remoteok_api',
  });

  // 2 spot-check items (auto-approved in last 7 days)
  jobs.push({
    id: makeUuid('10000000', 101),
    title: 'Staff Data Engineer (PostgreSQL)',
    slug: 'spot-check-data-engineer',
    summary:
      'DataGrid Systems is hiring a remote Staff Data Engineer to optimize analytics pipelines on Postgres.',
    workType: 'full_time',
    seniority: 'senior',
    categorySlug: 'software-engineering',
    categoryName: 'Software Engineering',
    skills: ['PostgreSQL', 'Python', 'dbt'],
    hoursMin: 40,
    hoursMax: 40,
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    payMin: 155000,
    payMax: 185000,
    currency: 'USD',
    payPeriod: 'year',
    paySource: 'posting',
    applyUrl: 'https://datagrid.example/jobs/staff-data',
    sourceUrl: 'https://datagrid.example/jobs/staff-data',
    linkStatus: 'live',
    status: 'approved',
    rejectReason: null,
    riskScore: 8,
    riskBand: 'low',
    riskFlags: [],
    aiVerdict: 'legit',
    aiConfidence: 0.96,
    aiFlags: [],
    evidenceQuotes: ['Optimize analytics pipelines on Postgres with full async handoffs.'],
    rulesFlags: [],
    autoApproved: true,
    approvedAt: '2026-12-10T14:00:00.000Z',
    postedAt: '2026-12-10T10:00:00.000Z',
    createdAt: '2026-12-10T11:00:00.000Z',
    companyId: makeUuid('30000000', 7),
    companyName: 'DataGrid Systems',
    companyDomain: 'datagrid.example',
    companyTier: 'A',
    companyEvidence: [{ kind: 'ats', checked_at: '2026-12-10', note: 'Greenhouse verified board' }],
    sourceId: sourceGreenhouseId,
    sourceName: 'PostHog (Greenhouse)',
    sourceKind: 'greenhouse_board',
  });

  // 1 rejected role for Rescue tab
  jobs.push({
    id: makeUuid('10000000', 201),
    title: 'Part-Time Data Entry Clerk',
    slug: 'rejected-data-entry',
    summary:
      'Flagged by Stage 1 rules due to mismatched apply URL host; rescue if confirmed valid.',
    workType: 'part_time',
    seniority: 'entry',
    categorySlug: 'operations-admin',
    categoryName: 'Operations & Admin',
    skills: ['Spreadsheets'],
    hoursMin: 15,
    hoursMax: 20,
    locationPolicy: 'countries',
    allowedCountries: ['US'],
    allowedRegions: [],
    payMin: 24,
    payMax: 28,
    currency: 'USD',
    payPeriod: 'hour',
    paySource: 'posting',
    applyUrl: 'https://forms.example/apply-123',
    sourceUrl: 'https://acmeops.example/careers/data-entry',
    linkStatus: 'live',
    status: 'rejected',
    rejectReason: 'shortener_or_unrelated_url',
    riskScore: 60,
    riskBand: 'high',
    riskFlags: ['apply_domain_differs'],
    aiVerdict: 'suspicious',
    aiConfidence: 0.78,
    aiFlags: ['vague_scope'],
    evidenceQuotes: ['Complete the external intake sheet before scheduling an interview.'],
    rulesFlags: ['shortener_or_unrelated_url'],
    autoApproved: false,
    approvedAt: null,
    postedAt: '2026-12-09T12:00:00.000Z',
    createdAt: '2026-12-09T12:05:00.000Z',
    companyId: makeUuid('30000000', 8),
    companyName: 'Acme Ops Group',
    companyDomain: 'acmeops.example',
    companyTier: 'C',
    companyEvidence: [],
    sourceId: sourceRemoteOkId,
    sourceName: 'Remote OK API',
    sourceKind: 'remoteok_api',
  });

  // 1 under_review job for Reports tab
  const reportedJobId = makeUuid('10000000', 301);
  jobs.push({
    id: reportedJobId,
    title: 'Remote Customer Onboarding Lead',
    slug: 'reported-onboarding-lead',
    summary:
      'BrightFlow wants an onboarding lead to run live workshops and async setup checklists.',
    workType: 'full_time',
    seniority: 'mid',
    categorySlug: 'customer-support',
    categoryName: 'Customer Support',
    skills: ['Onboarding', 'SaaS'],
    hoursMin: 40,
    hoursMax: 40,
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    payMin: 78000,
    payMax: 92000,
    currency: 'USD',
    payPeriod: 'year',
    paySource: 'posting',
    applyUrl: 'https://brightflow.example/jobs/onboarding',
    sourceUrl: 'https://brightflow.example/jobs/onboarding',
    linkStatus: 'live',
    status: 'under_review',
    rejectReason: null,
    riskScore: 14,
    riskBand: 'low',
    riskFlags: [],
    aiVerdict: 'legit',
    aiConfidence: 0.9,
    aiFlags: [],
    evidenceQuotes: [],
    rulesFlags: [],
    autoApproved: false,
    approvedAt: '2026-12-08T10:00:00.000Z',
    postedAt: '2026-12-08T08:00:00.000Z',
    createdAt: '2026-12-08T09:00:00.000Z',
    companyId: makeUuid('30000000', 9),
    companyName: 'BrightFlow Inc',
    companyDomain: 'brightflow.example',
    companyTier: 'A',
    companyEvidence: [],
    sourceId: sourceGreenhouseId,
    sourceName: 'PostHog (Greenhouse)',
    sourceKind: 'greenhouse_board',
  });

  const reports: AdminReportItem[] = [
    {
      id: makeUuid('40000000', 1),
      jobId: reportedJobId,
      jobTitle: 'Remote Customer Onboarding Lead',
      companyName: 'BrightFlow Inc',
      jobStatus: 'under_review',
      sourceUrl: 'https://brightflow.example/jobs/onboarding',
      reason: 'expired',
      details: 'Employer closed the requisition page this morning.',
      status: 'open',
      reportCount: 2,
      createdAt: '2026-12-11T15:00:00.000Z',
    },
  ];

  const referrals: AdminReferralItem[] = [
    {
      id: makeUuid('50000000', 1),
      slug: 'turing-referrals',
      name: 'Turing Talent Referral Program',
      companyName: 'Turing',
      programKind: 'worker',
      hiresFor: 'Remote software engineers & AI researchers',
      payoutText:
        'Reward shown per job in the Referral Dashboard; paid after the referral is hired and completes 10 working hours.',
      whoCanRefer: 'Turing account holders (ID, tax, and payment setup required)',
      geography: 'Global',
      programUrl: 'https://help.turing.com/articles/4517961572-how-do-i-refer-someone',
      termsUrl: 'https://www.turing.com/terms',
      notes: 'Requires recheck before publishing.',
      membershipRequired: true,
      publicPostingAllowed: null,
      affiliateUrl: null,
      verifiedOn: '2026-11-06',
      needsRecheck: true,
      termsCheckedAt: null,
      status: 'draft',
    },
    {
      id: makeUuid('50000000', 2),
      slug: 'outlier-referrals',
      name: 'Outlier (Scale AI)',
      companyName: 'Outlier',
      programKind: 'worker',
      hiresFor: 'Remote, flexible AI-training tasks (independent contractors)',
      payoutText:
        'Amount not published (shown in dashboard). Referral must finish onboarding plus minimum tasks (typically 20 within 60 days).',
      whoCanRefer: 'Outlier account holders',
      geography: 'US, UK, CA, IN, LATAM',
      programUrl: 'https://outlier.ai/refer',
      termsUrl: 'https://outlier.ai/legal/terms',
      notes: null,
      membershipRequired: true,
      publicPostingAllowed: null,
      affiliateUrl: null,
      verifiedOn: '2026-11-06',
      needsRecheck: true,
      termsCheckedAt: null,
      status: 'draft',
    },
    {
      id: makeUuid('50000000', 3),
      slug: 'bairesdev',
      name: 'BairesDev',
      companyName: 'BairesDev',
      programKind: 'worker',
      hiresFor: 'Remote software engineering roles at BairesDev',
      payoutText:
        '$1,000 per successful referral; $1,300 if the referral is a woman. Hired within 6 months and stays 3 months; paid 20–40 days after 90 days.',
      whoCanRefer: 'Anyone, including non-employees (paid by bank transfer or PayPal)',
      geography: 'Global (Americas & remote)',
      programUrl: 'https://www.bairesdev.com/referrals-program/',
      termsUrl: 'https://www.bairesdev.com/referrals-program/',
      notes: 'BairesDev is the employer itself, not a marketplace.',
      membershipRequired: false,
      publicPostingAllowed: null,
      affiliateUrl: null,
      verifiedOn: '2026-11-06',
      needsRecheck: true,
      termsCheckedAt: null,
      status: 'draft',
    },
    {
      id: makeUuid('50000000', 4),
      slug: 'upwork-client',
      name: 'Upwork',
      companyName: 'Upwork',
      programKind: 'client',
      hiresFor: 'Freelance marketplace (client hiring referrals)',
      payoutText:
        '70% of first contract spend up to $250 per new client; 10% (up to $250) for existing clients. The FAQ on the same page says max $150 per transaction.',
      whoCanRefer: 'Anyone; international affiliates accepted; runs on Impact',
      geography: 'Global',
      programUrl: 'https://www.upwork.com/affiliates',
      termsUrl: 'https://www.upwork.com/legal',
      notes: 'Buyer-only. Verify cap wording during recheck.',
      membershipRequired: false,
      publicPostingAllowed: null,
      affiliateUrl: 'https://www.upwork.com/affiliates?rws_ref=sample',
      verifiedOn: '2026-11-06',
      needsRecheck: true,
      termsCheckedAt: null,
      status: 'draft',
    },
    {
      id: makeUuid('50000000', 5),
      slug: 'paraform-recruiter',
      name: 'Paraform',
      companyName: 'Paraform',
      programKind: 'recruiter',
      hiresFor: 'Recruiter marketplace (full-time roles at startups)',
      payoutText:
        'Success fee on placement; page shows an example 80% fee split. Amount varies by role; not a fixed published fee.',
      whoCanRefer: 'Independent recruiters and agencies',
      geography: 'US & remote startups',
      programUrl: 'https://www.paraform.com/recruiters',
      termsUrl: 'https://www.paraform.com/recruiting-agreement',
      notes: null,
      membershipRequired: false,
      publicPostingAllowed: null,
      affiliateUrl: null,
      verifiedOn: '2026-11-06',
      needsRecheck: true,
      termsCheckedAt: null,
      status: 'draft',
    },
    {
      id: makeUuid('50000000', 6),
      slug: 'braintrust',
      name: 'Braintrust',
      companyName: 'Braintrust',
      programKind: 'worker',
      hiresFor: 'Freelance tech roles (engineers, designers)',
      payoutText:
        "Talent: 1% of the talent's billings, up to $10K worth of BTRST tokens. Paid in the BTRST token, not cash.",
      whoCanRefer: 'Any Braintrust account holder (need not be approved talent)',
      geography: 'Global',
      programUrl:
        'https://support.usebraintrust.com/hc/en-us/articles/14305692793367-Referring-Talent-to-Braintrust',
      termsUrl: 'https://www.usebraintrust.com/terms',
      notes: 'Token payout is a caution — never represent BTRST tokens as cash.',
      membershipRequired: true,
      publicPostingAllowed: null,
      affiliateUrl: null,
      verifiedOn: '2026-11-06',
      needsRecheck: true,
      termsCheckedAt: null,
      status: 'draft',
    },
    {
      id: makeUuid('50000000', 7),
      slug: 'onfrontiers',
      name: 'OnFrontiers',
      companyName: 'OnFrontiers',
      programKind: 'worker',
      hiresFor: 'Paid expert consultations',
      payoutText:
        "A fixed bonus after the referred expert's first paid consultation (within 12 months); amount not published.",
      whoCanRefer: 'Existing OnFrontiers experts',
      geography: 'Not stated',
      programUrl: 'https://support.onfrontiers.com/help-center/experts/expert-referral-policy/',
      termsUrl: null,
      notes: 'Policy forbids posting links on public job boards or sponsored ads.',
      membershipRequired: true,
      publicPostingAllowed: false,
      affiliateUrl: null,
      verifiedOn: '2026-11-06',
      needsRecheck: true,
      termsCheckedAt: null,
      status: 'draft',
    },
  ];

  const audit: AdminAuditItem[] = [
    {
      id: 1,
      actor: 'system',
      action: 'auto_unpublish',
      entityType: 'job',
      entityId: reportedJobId,
      before: { status: 'approved' },
      after: { open_reports: 2 },
      createdAt: '2026-12-11T15:01:00.000Z',
      aiVerdict: 'legit',
      aiAgreed: null,
    },
  ];

  const disagreements: CalibrationDisagreementItem[] = [
    {
      reviewActionId: makeUuid('80000000', 1),
      jobId: makeUuid('10000000', 200),
      jobTitle: 'Global Data Entry Partner (Unclear Payment Model)',
      jobSlug: 'global-data-entry-unclear-pay',
      companyName: 'QuickTask Ventures',
      sourceUrl: 'https://quicktask.example/jobs/data-entry',
      applyUrl: 'https://quicktask.example/apply/data-entry',
      humanAction: 'reject',
      reasonCode: 'low_quality',
      note: 'AI rated uncertain/low confidence; rejected for vague payout rules and unverifiable client.',
      aiVerdict: 'legit',
      aiConfidence: 0.62,
      riskScore: 44,
      actor: 'preview-admin@example.invalid',
      createdAt: '2026-12-11T14:20:00.000Z',
    },
  ];

  return {
    jobs,
    reports,
    sources,
    referrals,
    referralClicks: [],
    audit,
    categories,
    calibration: {
      decisions: 12,
      agreedCount: 11,
      humanApprovals: 10,
    },
    disagreements,
    nextAuditId: 2,
  };
}

function getPreviewState(): PreviewState {
  if (!globalThis.__rwsPreviewAdminState) {
    globalThis.__rwsPreviewAdminState = createInitialPreviewState();
  }
  return globalThis.__rwsPreviewAdminState;
}

export function resetPreviewAdminState(): void {
  globalThis.__rwsPreviewAdminState = createInitialPreviewState();
}

export function getPreviewSnapshot(autoApproveEnabled: boolean): AdminSnapshot {
  const state = getPreviewState();
  const cal = {
    decisions: state.calibration.decisions,
    agreement:
      state.calibration.decisions > 0
        ? Number((state.calibration.agreedCount / state.calibration.decisions).toFixed(4))
        : null,
    humanApprovals: state.calibration.humanApprovals,
  };

  return {
    queue: state.jobs
      .filter((j) => j.status === 'review' || j.status === 'under_review')
      .sort((a, b) => (b.riskScore ?? 0) - (a.riskScore ?? 0)),
    spotCheck: state.jobs.filter((j) => j.autoApproved && j.status === 'approved'),
    rejected: state.jobs.filter((j) => j.status === 'rejected'),
    reports: state.reports.filter((r) => r.status === 'open'),
    sources: state.sources,
    referrals: state.referrals.map((r) => ({
      ...r,
      clickCount: state.referralClicks.filter((c) => c.programId === r.id).length,
    })),
    audit: [...state.audit].sort((a, b) => b.id - a.id),
    categories: state.categories,
    calibration: cal,
    autoApproveEnabled,
    calibrationMet: isCalibrationMet(cal).met,
    usingPreviewMockDb: true,
    deadLetterCount: 0,
  };
}

export function getPreviewCalibrationReport(autoApproveEnabled: boolean): CalibrationReport {
  const state = getPreviewState();
  const cal = {
    decisions: state.calibration.decisions,
    agreement:
      state.calibration.decisions > 0
        ? Number((state.calibration.agreedCount / state.calibration.decisions).toFixed(4))
        : null,
    humanApprovals: state.calibration.humanApprovals,
  };
  const gate = isCalibrationMet(cal);
  return {
    calibration: cal,
    autoApproveEnabled,
    calibrationMet: gate.met,
    blockingReasons: [
      ...(autoApproveEnabled ? [] : ['AUTO_APPROVE_ENABLED is false']),
      ...gate.reasons,
    ],
    disagreements: state.disagreements.slice(0, 50),
    usingPreviewMockDb: true,
  };
}

export function previewApplyJobAction(
  jobId: string,
  actor: string,
  input: AdminJobActionInput,
): { status: string; rejectReason: string | null } {
  const state = getPreviewState();
  const idx = state.jobs.findIndex((j) => j.id === jobId);
  if (idx === -1) {
    throw new AppError('NOT_FOUND', 'Role not found.');
  }

  const current = state.jobs[idx];
  if (!current) {
    throw new AppError('NOT_FOUND', 'Role not found.');
  }
  const edits = input.action === 'approve' || input.action === 'edit' ? input.edits : undefined;
  const next: AdminJobItem = {
    ...current,
    ...(edits?.title !== undefined ? { title: edits.title } : {}),
    ...(edits?.summary !== undefined ? { summary: edits.summary } : {}),
    ...(edits?.workType !== undefined ? { workType: edits.workType } : {}),
    ...(edits?.seniority !== undefined ? { seniority: edits.seniority } : {}),
    ...(edits?.categorySlug !== undefined ? { categorySlug: edits.categorySlug } : {}),
    ...(edits?.skills !== undefined ? { skills: edits.skills } : {}),
    ...(edits?.hoursMin !== undefined ? { hoursMin: edits.hoursMin } : {}),
    ...(edits?.hoursMax !== undefined ? { hoursMax: edits.hoursMax } : {}),
    ...(edits?.locationPolicy !== undefined ? { locationPolicy: edits.locationPolicy } : {}),
    ...(edits?.allowedCountries !== undefined ? { allowedCountries: edits.allowedCountries } : {}),
    ...(edits?.allowedRegions !== undefined ? { allowedRegions: edits.allowedRegions } : {}),
    ...(edits?.payMin !== undefined ? { payMin: edits.payMin } : {}),
    ...(edits?.payMax !== undefined ? { payMax: edits.payMax } : {}),
    ...(edits?.currency !== undefined ? { currency: edits.currency } : {}),
    ...(edits?.payPeriod !== undefined ? { payPeriod: edits.payPeriod } : {}),
    ...(edits?.paySource !== undefined ? { paySource: edits.paySource } : {}),
  };

  if (next.payMin !== null && next.payMax !== null && next.payMax < next.payMin) {
    throw new AppError(
      'INVALID_INPUT',
      'Maximum pay must be greater than or equal to minimum pay.',
    );
  }
  if ((next.payMin !== null || next.payMax !== null) && (!next.currency || !next.payPeriod)) {
    throw new AppError('INVALID_INPUT', 'Currency and pay period are required when pay is set.');
  }

  let reviewAction: 'approve' | 'edit' | 'reject' | 'rescue' | 'spot_check_ok' | 'spot_check_fail';
  let auditAction: string;

  switch (input.action) {
    case 'approve':
      if (next.workType !== 'full_time' && next.payMin === null && next.payMax === null) {
        throw new AppError(
          'INVALID_INPUT',
          'Non-full-time roles require a stated pay range before approval. Edit pay first (press E).',
        );
      }
      if (!next.summary || next.summary.trim().length < 10) {
        throw new AppError('INVALID_INPUT', 'A short summary is required before approval.');
      }
      next.status = 'approved';
      next.rejectReason = null;
      next.autoApproved = false;
      next.approvedAt = new Date().toISOString();
      reviewAction = 'approve';
      auditAction = 'job_approve';
      state.calibration.humanApprovals += 1;
      break;
    case 'edit':
      reviewAction = 'edit';
      auditAction = 'job_edit';
      break;
    case 'reject':
      next.status = 'rejected';
      next.rejectReason = input.reasonCode;
      reviewAction = 'reject';
      auditAction = 'job_reject';
      break;
    case 'rescue':
      if (current.status !== 'rejected') {
        throw new AppError('CONFLICT', 'Only rejected roles can be rescued back to the queue.');
      }
      next.status = 'review';
      next.rejectReason = null;
      reviewAction = 'rescue';
      auditAction = 'job_rescue';
      break;
    case 'spot_check_ok':
      next.autoApproved = false;
      reviewAction = 'spot_check_ok';
      auditAction = 'spot_check_ok';
      break;
    case 'spot_check_fail':
      next.status = 'rejected';
      next.rejectReason = input.reasonCode;
      reviewAction = 'spot_check_fail';
      auditAction = 'spot_check_fail';
      break;
    default: {
      const _exhaustive: never = input;
      return _exhaustive;
    }
  }

  const aiAgreed = computeAiAgreed(current.aiVerdict, reviewAction);
  if (aiAgreed !== null) {
    state.calibration.decisions += 1;
    if (aiAgreed) {
      state.calibration.agreedCount += 1;
    } else if (
      reviewAction === 'approve' ||
      reviewAction === 'reject' ||
      reviewAction === 'spot_check_ok' ||
      reviewAction === 'spot_check_fail'
    ) {
      state.disagreements.unshift({
        reviewActionId: crypto.randomUUID(),
        jobId,
        jobTitle: next.title,
        jobSlug: next.slug,
        companyName: next.companyName,
        sourceUrl: next.sourceUrl,
        applyUrl: next.applyUrl,
        humanAction: reviewAction,
        reasonCode: 'reasonCode' in input ? input.reasonCode : null,
        note: input.note ?? null,
        aiVerdict: current.aiVerdict,
        aiConfidence: current.aiConfidence,
        riskScore: current.riskScore,
        actor,
        createdAt: new Date().toISOString(),
      });
    }
  }

  state.jobs[idx] = next;
  state.audit.unshift({
    id: state.nextAuditId++,
    actor,
    action: auditAction,
    entityType: 'job',
    entityId: jobId,
    before: { status: current.status, rejectReason: current.rejectReason },
    after: { status: next.status, rejectReason: next.rejectReason },
    createdAt: new Date().toISOString(),
    aiVerdict: current.aiVerdict,
    aiAgreed,
  });

  return { status: next.status, rejectReason: next.rejectReason };
}

export function previewManualAddJob(
  actor: string,
  input: ManualAddInput,
): { id: string; slug: string; rules: RulesEvaluationResult } {
  const state = getPreviewState();
  const tier: CompanyTier = input.companyDomain ? 'B' : 'unverified';
  const rules = evaluateRules({
    title: input.title,
    companyName: input.companyName,
    companyDomain: input.companyDomain ?? null,
    companyTier: tier,
    companyEvidenceCount: input.companyDomain ? 1 : 0,
    domainResolvable: Boolean(input.companyDomain),
    domainAgeDays: input.companyDomain ? 365 : null,
    descriptionText: input.summary,
    workType: input.workType,
    categorySlug: input.categorySlug ?? null,
    applyUrl: input.applyUrl,
    sourceUrl: input.sourceUrl ?? input.applyUrl,
    sourceKind: 'manual',
    sourceTrust: 4,
    payMin: input.payMin ?? null,
    payMax: input.payMax ?? null,
    currency: input.currency ?? null,
    payPeriod: input.payPeriod ?? null,
    salaryText: null,
    postedAt: new Date(),
    linkStatus: 'unchecked',
    blocklist: [],
    duplicateAcrossCompanies: false,
  });
  const score = computeRiskScore({
    companyTier: tier,
    sourceTrust: 4,
    payOutlierOrUnfoundedCap: false,
    thinOrCopiedDescription: false,
    applyDomainDiffers: false,
    emailOnlyApply: false,
    excessPersonalData: false,
    urgencyLanguage: false,
    stalePosting: false,
    aiSuspicious: false,
    hasHardReject: rules.rejectReason !== null,
  });

  const id = crypto.randomUUID();
  const slug = `${slugify(input.title)}-${id.slice(0, 6)}`;
  const manualSource = state.sources.find((s) => s.kind === 'manual') ?? state.sources[0];
  if (!manualSource) {
    throw new AppError('INTERNAL_ERROR', 'Preview store has no source configured.');
  }

  const newJob: AdminJobItem = {
    id,
    title: input.title,
    slug,
    summary: input.summary,
    workType: input.workType,
    seniority: input.seniority ?? null,
    categorySlug: input.categorySlug ?? null,
    categoryName: state.categories.find((c) => c.slug === input.categorySlug)?.name ?? null,
    skills: input.skills,
    hoursMin: input.hoursMin ?? null,
    hoursMax: input.hoursMax ?? null,
    locationPolicy: input.locationPolicy,
    allowedCountries: input.allowedCountries,
    allowedRegions: input.allowedRegions,
    payMin: input.payMin ?? null,
    payMax: input.payMax ?? null,
    currency: input.currency ?? null,
    payPeriod: input.payPeriod ?? null,
    paySource: 'manual',
    applyUrl: input.applyUrl,
    sourceUrl: input.sourceUrl ?? input.applyUrl,
    linkStatus: 'unchecked',
    status: 'review',
    rejectReason: null,
    riskScore: Math.max(rules.riskScore, score.score),
    riskBand: score.band,
    riskFlags: Array.from(new Set([...rules.flags, ...score.flags])),
    aiVerdict: null,
    aiConfidence: null,
    aiFlags: [],
    evidenceQuotes: [],
    rulesFlags: rules.flags,
    autoApproved: false,
    approvedAt: null,
    postedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    companyId: crypto.randomUUID(),
    companyName: input.companyName,
    companyDomain: input.companyDomain ?? null,
    companyTier: tier,
    companyEvidence: [],
    sourceId: manualSource.id,
    sourceName: manualSource.name,
    sourceKind: 'manual',
  };

  state.jobs.unshift(newJob);
  state.audit.unshift({
    id: state.nextAuditId++,
    actor,
    action: 'manual_add',
    entityType: 'job',
    entityId: id,
    before: null,
    after: { title: input.title, companyName: input.companyName, status: 'review' },
    createdAt: new Date().toISOString(),
    aiVerdict: null,
    aiAgreed: null,
  });

  return { id, slug, rules };
}

export function previewResolveReport(
  actor: string,
  input: ResolveReportInput,
): { jobStatus: string; openReports: number } {
  const state = getPreviewState();
  const report = state.reports.find((r) => r.id === input.reportId);
  if (!report) throw new AppError('NOT_FOUND', 'Report not found.');
  const targetJob = state.jobs.find((j) => j.id === report.jobId);

  report.status = input.resolution === 'uphold' ? 'upheld' : 'dismissed';
  const remainingOpen = state.reports.filter(
    (r) => r.jobId === report.jobId && r.status === 'open',
  ).length;

  let nextJobStatus = report.jobStatus;
  if (targetJob) {
    if (input.resolution === 'uphold') {
      const code: RejectReason = input.reasonCode ?? 'expired';
      targetJob.status = 'rejected';
      targetJob.rejectReason = code;
      nextJobStatus = 'rejected';
    } else if (targetJob.status === 'under_review' && remainingOpen === 0) {
      targetJob.status = 'approved';
      nextJobStatus = 'approved';
    }
  }

  state.audit.unshift({
    id: state.nextAuditId++,
    actor,
    action: input.resolution === 'uphold' ? 'report_uphold' : 'report_dismiss',
    entityType: 'job_report',
    entityId: report.id,
    before: { status: 'open', jobStatus: report.jobStatus },
    after: { status: report.status, jobStatus: nextJobStatus },
    createdAt: new Date().toISOString(),
    aiVerdict: null,
    aiAgreed: null,
  });

  return { jobStatus: nextJobStatus, openReports: remainingOpen };
}

export function previewUpdateSource(actor: string, input: UpdateSourceInput): void {
  const state = getPreviewState();
  const sIdx = state.sources.findIndex((s) => s.id === input.sourceId);
  const current = sIdx !== -1 ? state.sources[sIdx] : undefined;
  if (!current) throw new AppError('NOT_FOUND', 'Source not found.');

  if (input.allowListed === true) {
    const cal = {
      decisions: state.calibration.decisions,
      agreement:
        state.calibration.decisions > 0
          ? state.calibration.agreedCount / state.calibration.decisions
          : null,
      humanApprovals: state.calibration.humanApprovals,
    };
    if (!isCalibrationMet(cal).met) {
      throw new AppError(
        'CONFLICT',
        'Cannot enable allow_listed before calibration passes (50 decisions at >= 95% agreement and 100 human approvals).',
      );
    }
  }

  const next = {
    ...current,
    ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
    ...(input.allowListed !== undefined ? { allowListed: input.allowListed } : {}),
    ...(input.termsCheckedAt !== undefined ? { termsCheckedAt: input.termsCheckedAt } : {}),
    ...(input.termsNotes !== undefined ? { termsNotes: input.termsNotes } : {}),
  };
  state.sources[sIdx] = next;

  state.audit.unshift({
    id: state.nextAuditId++,
    actor,
    action: 'source_update',
    entityType: 'source',
    entityId: input.sourceId,
    before: { enabled: current.enabled, allowListed: current.allowListed },
    after: {
      enabled: next.enabled,
      allowListed: next.allowListed,
    },
    createdAt: new Date().toISOString(),
    aiVerdict: null,
    aiAgreed: null,
  });
}

export function previewUpdateReferral(actor: string, input: UpdateReferralInput): void {
  const state = getPreviewState();
  const idx = state.referrals.findIndex((r) => r.id === input.programId);
  const current = idx !== -1 ? state.referrals[idx] : undefined;
  if (!current) throw new AppError('NOT_FOUND', 'Referral program not found.');

  const next = {
    ...current,
    ...(input.payoutText !== undefined ? { payoutText: input.payoutText } : {}),
    ...(input.whoCanRefer !== undefined ? { whoCanRefer: input.whoCanRefer } : {}),
    ...(input.geography !== undefined ? { geography: input.geography } : {}),
    ...(input.termsUrl !== undefined ? { termsUrl: input.termsUrl } : {}),
    ...(input.affiliateUrl !== undefined ? { affiliateUrl: input.affiliateUrl } : {}),
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
    ...(input.membershipRequired !== undefined
      ? { membershipRequired: input.membershipRequired }
      : {}),
    ...(input.publicPostingAllowed !== undefined
      ? { publicPostingAllowed: input.publicPostingAllowed }
      : {}),
    ...(input.needsRecheck !== undefined ? { needsRecheck: input.needsRecheck } : {}),
    ...(input.termsCheckedAt !== undefined ? { termsCheckedAt: input.termsCheckedAt } : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
  };

  if (next.status === 'published' && current.slug.trim().toLowerCase() === 'onfrontiers') {
    throw new AppError(
      'INVALID_INPUT',
      'OnFrontiers explicitly forbids public job-board posting and cannot be published.',
    );
  }

  if (
    next.status === 'published' &&
    (next.needsRecheck || next.publicPostingAllowed !== true || !next.termsCheckedAt)
  ) {
    throw new AppError(
      'INVALID_INPUT',
      'Publishing requires needs_recheck = false, public posting allowed = true, and a terms_checked_at date.',
    );
  }

  state.referrals[idx] = next;
  state.audit.unshift({
    id: state.nextAuditId++,
    actor,
    action: 'referral_update',
    entityType: 'referral_program',
    entityId: input.programId,
    before: { status: current.status, needsRecheck: current.needsRecheck },
    after: { status: next.status, needsRecheck: next.needsRecheck },
    createdAt: new Date().toISOString(),
    aiVerdict: null,
    aiAgreed: null,
  });
}

function toCompanySlug(companyName: string): string {
  return companyName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function mapAdminReferralToPublic(item: AdminReferralItem): ReferralProgramPublic {
  return ReferralProgramPublicSchema.parse({
    id: item.id,
    slug: item.slug,
    name: item.name,
    programKind: item.programKind,
    hiresFor: item.hiresFor,
    payoutText: item.payoutText,
    whoCanRefer: item.whoCanRefer,
    geography: item.geography,
    programUrl: item.programUrl,
    termsUrl: item.termsUrl,
    membershipRequired: item.membershipRequired,
    affiliateUrl: item.affiliateUrl,
    termsCheckedAt: item.termsCheckedAt,
    updatedAt: item.termsCheckedAt ?? item.verifiedOn,
    companySlug: toCompanySlug(item.companyName),
    companyName: item.companyName,
  });
}

export function listPreviewPublishedReferrals(kind?: ProgramKind): ReferralProgramPublic[] {
  const state = getPreviewState();
  return state.referrals
    .filter((r) => {
      if (r.status !== 'published') return false;
      if (r.needsRecheck || r.publicPostingAllowed !== true || !r.termsCheckedAt) return false;
      if (kind && r.programKind !== kind) return false;
      return isReferralProgramPubliclyAllowed({
        slug: r.slug,
        companySlug: toCompanySlug(r.companyName),
        companyName: r.companyName,
      });
    })
    .map(mapAdminReferralToPublic);
}

export function getPreviewPublishedReferralBySlug(slug: string): ReferralProgramPublic | null {
  const found = listPreviewPublishedReferrals().find((r) => r.slug === slug);
  return found ?? null;
}

export function trackPreviewReferralClick(
  programId: string,
  channel: string,
  country: string | null,
): string | null {
  const state = getPreviewState();
  const targetProgram = state.referrals.find((r) => r.id === programId);
  if (
    !targetProgram ||
    targetProgram.status !== 'published' ||
    targetProgram.needsRecheck ||
    targetProgram.publicPostingAllowed !== true ||
    !targetProgram.termsCheckedAt
  ) {
    return null;
  }
  if (
    !isReferralProgramPubliclyAllowed({
      slug: targetProgram.slug,
      companySlug: toCompanySlug(targetProgram.companyName),
      companyName: targetProgram.companyName,
    })
  ) {
    return null;
  }
  const targetUrl = targetProgram.affiliateUrl ?? targetProgram.programUrl;
  if (!targetUrl.startsWith('https://')) {
    return null;
  }
  state.referralClicks.push({
    programId,
    channel,
    country,
    at: new Date().toISOString(),
  });
  return targetUrl;
}

export function getPreviewReferralClickCount(programId?: string): number {
  const state = getPreviewState();
  if (!programId) return state.referralClicks.length;
  return state.referralClicks.filter((c) => c.programId === programId).length;
}
