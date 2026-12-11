import { Pool, neonConfig } from '@neondatabase/serverless';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { RawEnvMap } from '../../src/env';
import type { PayPeriod, WorkType } from '../../src/schemas/jobs';
import type { WorkerSqlExecutor } from '../ingest/normalise';

export interface SampleSeedSummary {
  companiesEnsured: number;
  insertedJobs: number;
  skippedJobs: number;
  insertedSampleReviews: number;
}

interface SampleJobSpec {
  externalId: string;
  companyIndex: number;
  title: string;
  workType: WorkType;
  seniority: 'entry' | 'mid' | 'senior' | 'lead' | 'any';
  categorySlug: string;
  skills: string[];
  hoursMin: number;
  hoursMax: number;
  locationPolicy: 'anywhere' | 'countries' | 'regions';
  allowedCountries: string[];
  allowedRegions: string[];
  payMin: number | null;
  payMax: number | null;
  currency: string | null;
  payPeriod: PayPeriod | null;
  status: 'approved' | 'review';
  summary: string;
  aiVerdict: 'legit' | 'uncertain';
  aiConfidence: number;
  riskScore: number;
  riskBand: 'low' | 'medium';
}

const SAMPLE_JOBS: SampleJobSpec[] = [
  {
    externalId: 'sample-role-01',
    companyIndex: 1,
    title: '[SAMPLE] Senior Backend TypeScript Engineer',
    workType: 'full_time',
    seniority: 'senior',
    categorySlug: 'software-engineering',
    skills: ['TypeScript', 'PostgreSQL', 'Node.js', 'Cloudflare Workers'],
    hoursMin: 40,
    hoursMax: 40,
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    payMin: 135000,
    payMax: 165000,
    currency: 'USD',
    payPeriod: 'year',
    status: 'approved',
    summary:
      'Sample Co 1 needs a backend TypeScript engineer to build serverless Postgres APIs and async job queues globally.',
    aiVerdict: 'legit',
    aiConfidence: 0.94,
    riskScore: 6,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-02',
    companyIndex: 2,
    title: '[SAMPLE] Distributed Systems Staff Engineer',
    workType: 'full_time',
    seniority: 'lead',
    categorySlug: 'software-engineering',
    skills: ['Go', 'PostgreSQL', 'Kubernetes', 'Observability'],
    hoursMin: 40,
    hoursMax: 40,
    locationPolicy: 'regions',
    allowedCountries: [],
    allowedRegions: ['EMEA', 'NA'],
    payMin: 155000,
    payMax: 190000,
    currency: 'USD',
    payPeriod: 'year',
    status: 'approved',
    summary:
      'Sample Co 2 is hiring a staff distributed systems engineer across EMEA and North America for telemetry pipelines.',
    aiVerdict: 'legit',
    aiConfidence: 0.95,
    riskScore: 5,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-03',
    companyIndex: 3,
    title: '[SAMPLE] Full-Stack Product Engineer (Astro & React)',
    workType: 'full_time',
    seniority: 'mid',
    categorySlug: 'software-engineering',
    skills: ['React', 'TypeScript', 'Astro', 'Accessibility'],
    hoursMin: 40,
    hoursMax: 40,
    locationPolicy: 'countries',
    allowedCountries: ['US', 'CA', 'GB'],
    allowedRegions: [],
    payMin: 120000,
    payMax: 145000,
    currency: 'USD',
    payPeriod: 'year',
    status: 'approved',
    summary:
      'Sample Co 3 seeks a product engineer in the US, Canada, or UK to ship accessible React web interfaces.',
    aiVerdict: 'legit',
    aiConfidence: 0.92,
    riskScore: 8,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-04',
    companyIndex: 4,
    title: '[SAMPLE] Security Platform Engineer',
    workType: 'full_time',
    seniority: 'senior',
    categorySlug: 'software-engineering',
    skills: ['Rust', 'Security', 'OAuth', 'Linux'],
    hoursMin: 40,
    hoursMax: 40,
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    payMin: 145000,
    payMax: 175000,
    currency: 'USD',
    payPeriod: 'year',
    status: 'approved',
    summary:
      'Sample Co 4 is recruiting a remote security engineer to harden API gateways and automated CI scanning.',
    aiVerdict: 'legit',
    aiConfidence: 0.93,
    riskScore: 7,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-05',
    companyIndex: 5,
    title: '[SAMPLE] Part-Time PostgreSQL Reliability Advisor',
    workType: 'part_time',
    seniority: 'senior',
    categorySlug: 'software-engineering',
    skills: ['PostgreSQL', 'SQL', 'Query Tuning'],
    hoursMin: 15,
    hoursMax: 20,
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    payMin: 85,
    payMax: 110,
    currency: 'USD',
    payPeriod: 'hour',
    status: 'approved',
    summary:
      'Sample Co 5 offers a 15 to 20 hour weekly advisory role reviewing Postgres indexes and migration plans.',
    aiVerdict: 'legit',
    aiConfidence: 0.91,
    riskScore: 10,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-06',
    companyIndex: 6,
    title: '[SAMPLE] Part-Time Technical Documentation Editor',
    workType: 'part_time',
    seniority: 'mid',
    categorySlug: 'writing-content',
    skills: ['Technical Writing', 'Markdown', 'REST APIs'],
    hoursMin: 16,
    hoursMax: 24,
    locationPolicy: 'countries',
    allowedCountries: ['GB', 'DE', 'NL', 'IN'],
    allowedRegions: [],
    payMin: 45,
    payMax: 60,
    currency: 'USD',
    payPeriod: 'hour',
    status: 'approved',
    summary:
      'Sample Co 6 needs a part-time technical writer to keep developer API references accurate and beginner friendly.',
    aiVerdict: 'legit',
    aiConfidence: 0.91,
    riskScore: 9,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-07',
    companyIndex: 7,
    title: '[SAMPLE] Part-Time Customer Operations Specialist',
    workType: 'part_time',
    seniority: 'mid',
    categorySlug: 'customer-support',
    skills: ['Customer Support', 'Zendesk', 'Async Writing'],
    hoursMin: 20,
    hoursMax: 25,
    locationPolicy: 'regions',
    allowedCountries: [],
    allowedRegions: ['APAC', 'EMEA'],
    payMin: 32,
    payMax: 42,
    currency: 'USD',
    payPeriod: 'hour',
    status: 'approved',
    summary:
      'Sample Co 7 is hiring a part-time support specialist to resolve customer billing tickets asynchronously.',
    aiVerdict: 'legit',
    aiConfidence: 0.9,
    riskScore: 11,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-08',
    companyIndex: 8,
    title: '[SAMPLE] Part-Time Analytics Engineer',
    workType: 'part_time',
    seniority: 'mid',
    categorySlug: 'data-analytics',
    skills: ['SQL', 'dbt', 'Python', 'Data Modelling'],
    hoursMin: 15,
    hoursMax: 25,
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    payMin: 60,
    payMax: 80,
    currency: 'USD',
    payPeriod: 'hour',
    status: 'approved',
    summary:
      'Sample Co 8 needs a part-time analytics engineer to maintain warehouse SQL transformations and cohort views.',
    aiVerdict: 'legit',
    aiConfidence: 0.92,
    riskScore: 8,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-09',
    companyIndex: 9,
    title: '[SAMPLE] Freelance Accessibility QA Auditor',
    workType: 'freelance',
    seniority: 'senior',
    categorySlug: 'design',
    skills: ['WCAG 2.2', 'Screen Readers', 'HTML', 'ARIA'],
    hoursMin: 10,
    hoursMax: 20,
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    payMin: 70,
    payMax: 95,
    currency: 'USD',
    payPeriod: 'hour',
    status: 'approved',
    summary:
      'Sample Co 9 contracts freelance accessibility auditors to test keyboard navigation and screen reader flows.',
    aiVerdict: 'legit',
    aiConfidence: 0.93,
    riskScore: 9,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-10',
    companyIndex: 10,
    title: '[SAMPLE] Freelance Design Systems Consultant',
    workType: 'freelance',
    seniority: 'lead',
    categorySlug: 'design',
    skills: ['Design Systems', 'CSS', 'Figma', 'Tokens'],
    hoursMin: 12,
    hoursMax: 24,
    locationPolicy: 'countries',
    allowedCountries: ['US', 'CA', 'DE'],
    allowedRegions: [],
    payMin: 90,
    payMax: 120,
    currency: 'USD',
    payPeriod: 'hour',
    status: 'approved',
    summary:
      'Sample Co 10 needs a freelance design systems consultant to document typography tokens and accessible UI patterns.',
    aiVerdict: 'legit',
    aiConfidence: 0.92,
    riskScore: 10,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-11',
    companyIndex: 1,
    title: '[SAMPLE] Freelance B2B Content Strategist',
    workType: 'freelance',
    seniority: 'mid',
    categorySlug: 'writing-content',
    skills: ['Content Strategy', 'SEO', 'Editing'],
    hoursMin: 10,
    hoursMax: 20,
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    payMin: 450,
    payMax: 700,
    currency: 'USD',
    payPeriod: 'project',
    status: 'approved',
    summary:
      'Sample Co 1 hires freelance technical editors to write evidence-backed developer guides per deliverable milestone.',
    aiVerdict: 'legit',
    aiConfidence: 0.89,
    riskScore: 14,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-12',
    companyIndex: 2,
    title: '[SAMPLE] Freelance FinOps Cloud Cost Auditor',
    workType: 'freelance',
    seniority: 'senior',
    categorySlug: 'finance-legal',
    skills: ['Cloudflare', 'AWS', 'SQL', 'FinOps'],
    hoursMin: 8,
    hoursMax: 16,
    locationPolicy: 'countries',
    allowedCountries: ['US', 'GB', 'AU', 'SG'],
    allowedRegions: [],
    payMin: 600,
    payMax: 850,
    currency: 'USD',
    payPeriod: 'day',
    status: 'approved',
    summary:
      'Sample Co 2 engages freelance FinOps advisors on fixed day rates to trim serverless cloud spend.',
    aiVerdict: 'legit',
    aiConfidence: 0.9,
    riskScore: 12,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-13',
    companyIndex: 3,
    title: '[SAMPLE] AI Code Verification Evaluator (TypeScript)',
    workType: 'ai_training',
    seniority: 'mid',
    categorySlug: 'ai-training-data',
    skills: ['TypeScript', 'Code Review', 'Unit Testing'],
    hoursMin: 10,
    hoursMax: 30,
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    payMin: 42,
    payMax: 58,
    currency: 'USD',
    payPeriod: 'hour',
    status: 'approved',
    summary:
      'Sample Co 3 pays remote TypeScript developers hourly to evaluate model-generated pull requests and test suites.',
    aiVerdict: 'legit',
    aiConfidence: 0.93,
    riskScore: 10,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-14',
    companyIndex: 4,
    title: '[SAMPLE] AI SQL & Data Reasoning Grader',
    workType: 'ai_training',
    seniority: 'mid',
    categorySlug: 'ai-training-data',
    skills: ['SQL', 'PostgreSQL', 'Python', 'Rubric Grading'],
    hoursMin: 10,
    hoursMax: 25,
    locationPolicy: 'countries',
    allowedCountries: ['US', 'CA', 'GB', 'IN', 'AU'],
    allowedRegions: [],
    payMin: 38,
    payMax: 52,
    currency: 'USD',
    payPeriod: 'hour',
    status: 'approved',
    summary:
      'Sample Co 4 recruits SQL specialists to verify query correctness and write edge-case feedback for LLM training.',
    aiVerdict: 'legit',
    aiConfidence: 0.92,
    riskScore: 11,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-15',
    companyIndex: 5,
    title: '[SAMPLE] Bilingual AI Annotation Reviewer (Spanish)',
    workType: 'ai_training',
    seniority: 'entry',
    categorySlug: 'ai-training-data',
    skills: ['Spanish', 'English', 'Linguistic QA'],
    hoursMin: 10,
    hoursMax: 25,
    locationPolicy: 'regions',
    allowedCountries: [],
    allowedRegions: ['LATAM', 'EMEA', 'NA'],
    payMin: 24,
    payMax: 34,
    currency: 'USD',
    payPeriod: 'hour',
    status: 'approved',
    summary:
      'Sample Co 5 needs bilingual Spanish reviewers for asynchronous prompt evaluation and factual grounding checks.',
    aiVerdict: 'legit',
    aiConfidence: 0.9,
    riskScore: 14,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-16',
    companyIndex: 6,
    title: '[SAMPLE] STEM Reasoning Benchmark Author',
    workType: 'ai_training',
    seniority: 'senior',
    categorySlug: 'ai-training-data',
    skills: ['Mathematics', 'Physics', 'LaTeX', 'Python'],
    hoursMin: 8,
    hoursMax: 20,
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    payMin: 45,
    payMax: 65,
    currency: 'USD',
    payPeriod: 'hour',
    status: 'approved',
    summary:
      'Sample Co 6 works with STEM specialists to craft original multi-step reasoning benchmarks and verify derivations.',
    aiVerdict: 'legit',
    aiConfidence: 0.91,
    riskScore: 12,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-17',
    companyIndex: 7,
    title: '[SAMPLE] Remote Product Manager (Workflow Tools)',
    workType: 'full_time',
    seniority: 'senior',
    categorySlug: 'product',
    skills: ['Product Strategy', 'SQL', 'User Research'],
    hoursMin: 40,
    hoursMax: 40,
    locationPolicy: 'regions',
    allowedCountries: [],
    allowedRegions: ['EMEA'],
    payMin: 95000,
    payMax: 120000,
    currency: 'EUR',
    payPeriod: 'year',
    status: 'approved',
    summary:
      'Sample Co 7 seeks an EMEA-based product manager to lead asynchronous discovery and weekly roadmap shipping.',
    aiVerdict: 'legit',
    aiConfidence: 0.92,
    riskScore: 8,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-18',
    companyIndex: 8,
    title: '[SAMPLE] Senior Data Analyst (Growth & Retention)',
    workType: 'full_time',
    seniority: 'senior',
    categorySlug: 'data-analytics',
    skills: ['SQL', 'Experimentation', 'Looker', 'Python'],
    hoursMin: 40,
    hoursMax: 40,
    locationPolicy: 'countries',
    allowedCountries: ['US', 'CA'],
    allowedRegions: [],
    payMin: 115000,
    payMax: 140000,
    currency: 'USD',
    payPeriod: 'year',
    status: 'approved',
    summary:
      'Sample Co 8 is hiring a data analyst in the US or Canada to measure activation cohorts and retention funnels.',
    aiVerdict: 'legit',
    aiConfidence: 0.94,
    riskScore: 6,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-19',
    companyIndex: 9,
    title: '[SAMPLE] UX Research Study Participant (Developer Tools)',
    workType: 'freelance',
    seniority: 'any',
    categorySlug: 'research-participant',
    skills: ['Software Development', 'Usability Feedback'],
    hoursMin: 1,
    hoursMax: 4,
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    payMin: 75,
    payMax: 125,
    currency: 'USD',
    payPeriod: 'task',
    status: 'approved',
    summary:
      'Sample Co 9 compensates software engineers per moderated 60-minute usability session testing CLI workflows.',
    aiVerdict: 'legit',
    aiConfidence: 0.91,
    riskScore: 13,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-20',
    companyIndex: 10,
    title: '[SAMPLE] Remote People Operations Coordinator',
    workType: 'full_time',
    seniority: 'mid',
    categorySlug: 'operations-admin',
    skills: ['People Ops', 'Async Onboarding', 'Payroll'],
    hoursMin: 40,
    hoursMax: 40,
    locationPolicy: 'countries',
    allowedCountries: ['GB', 'IE', 'NL', 'DE'],
    allowedRegions: [],
    payMin: 52000,
    payMax: 68000,
    currency: 'EUR',
    payPeriod: 'year',
    status: 'approved',
    summary:
      'Sample Co 10 needs a remote people operations coordinator across Europe to manage international contractor onboarding.',
    aiVerdict: 'legit',
    aiConfidence: 0.91,
    riskScore: 9,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-21',
    companyIndex: 1,
    title: '[SAMPLE] Customer Support Lead (Global Queue)',
    workType: 'full_time',
    seniority: 'lead',
    categorySlug: 'customer-support',
    skills: ['Support Operations', 'Documentation', 'Coaching'],
    hoursMin: 40,
    hoursMax: 40,
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    payMin: 78000,
    payMax: 96000,
    currency: 'USD',
    payPeriod: 'year',
    status: 'approved',
    summary:
      'Sample Co 1 is hiring a remote support lead to mentor distributed specialists and track ticket SLAs.',
    aiVerdict: 'legit',
    aiConfidence: 0.93,
    riskScore: 7,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-22',
    companyIndex: 2,
    title: '[SAMPLE] Remote Enterprise Account Executive (APAC)',
    workType: 'full_time',
    seniority: 'senior',
    categorySlug: 'sales',
    skills: ['B2B SaaS', 'Enterprise Sales', 'Security Reviews'],
    hoursMin: 40,
    hoursMax: 40,
    locationPolicy: 'countries',
    allowedCountries: ['SG', 'AU', 'IN'],
    allowedRegions: [],
    payMin: 110000,
    payMax: 135000,
    currency: 'USD',
    payPeriod: 'year',
    status: 'approved',
    summary:
      'Sample Co 2 seeks an enterprise account executive in Singapore, Australia, or India with transparent base pay.',
    aiVerdict: 'legit',
    aiConfidence: 0.9,
    riskScore: 10,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-23',
    companyIndex: 3,
    title: '[SAMPLE] Product Marketing Lead (Developer Infrastructure)',
    workType: 'full_time',
    seniority: 'lead',
    categorySlug: 'marketing',
    skills: ['Developer Marketing', 'Positioning', 'Technical Copy'],
    hoursMin: 40,
    hoursMax: 40,
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    payMin: 125000,
    payMax: 150000,
    currency: 'USD',
    payPeriod: 'year',
    status: 'approved',
    summary:
      'Sample Co 3 is looking for a developer marketing lead to author product launches and benchmark comparisons.',
    aiVerdict: 'legit',
    aiConfidence: 0.92,
    riskScore: 8,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-24',
    companyIndex: 4,
    title: '[SAMPLE] Part-Time Legal & Compliance Reviewer',
    workType: 'part_time',
    seniority: 'senior',
    categorySlug: 'finance-legal',
    skills: ['Privacy Law', 'GDPR', 'DPAs', 'Vendor Reviews'],
    hoursMin: 12,
    hoursMax: 20,
    locationPolicy: 'regions',
    allowedCountries: [],
    allowedRegions: ['EMEA'],
    payMin: 95,
    payMax: 130,
    currency: 'EUR',
    payPeriod: 'hour',
    status: 'approved',
    summary:
      'Sample Co 4 retains a part-time European privacy counsel to audit vendor DPAs and consent disclosures.',
    aiVerdict: 'legit',
    aiConfidence: 0.91,
    riskScore: 10,
    riskBand: 'low',
  },
  // 6 roles left in `review` queue for preview /admin testing
  {
    externalId: 'sample-role-25',
    companyIndex: 5,
    title: '[SAMPLE] AI Prompt Safety Red-Teamer (Queue)',
    workType: 'ai_training',
    seniority: 'mid',
    categorySlug: 'ai-training-data',
    skills: ['Prompt Evaluation', 'Safety Testing', 'Python'],
    hoursMin: 10,
    hoursMax: 25,
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    payMin: 40,
    payMax: 55,
    currency: 'USD',
    payPeriod: 'hour',
    status: 'review',
    summary:
      'Sample Co 5 seeks safety testers to evaluate adversarial prompt robustness and document failure modes.',
    aiVerdict: 'legit',
    aiConfidence: 0.89,
    riskScore: 14,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-26',
    companyIndex: 6,
    title: '[SAMPLE] Freelance Technical Video Producer (Queue)',
    workType: 'freelance',
    seniority: 'mid',
    categorySlug: 'marketing',
    skills: ['Developer Walkthroughs', 'Screen Recording', 'Editing'],
    hoursMin: 8,
    hoursMax: 16,
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    payMin: 55,
    payMax: 75,
    currency: 'USD',
    payPeriod: 'hour',
    status: 'review',
    summary:
      'Sample Co 6 commissions freelance developer walkthrough videos covering Postgres indexing and API setup.',
    aiVerdict: 'uncertain',
    aiConfidence: 0.74,
    riskScore: 28,
    riskBand: 'medium',
  },
  {
    externalId: 'sample-role-27',
    companyIndex: 7,
    title: '[SAMPLE] Part-Time QA Test Automation Engineer (Queue)',
    workType: 'part_time',
    seniority: 'mid',
    categorySlug: 'software-engineering',
    skills: ['Playwright', 'TypeScript', 'Accessibility Testing'],
    hoursMin: 16,
    hoursMax: 24,
    locationPolicy: 'countries',
    allowedCountries: ['US', 'CA', 'GB'],
    allowedRegions: [],
    payMin: 50,
    payMax: 68,
    currency: 'USD',
    payPeriod: 'hour',
    status: 'review',
    summary:
      'Sample Co 7 needs a part-time Playwright engineer to expand automated end-to-end and axe accessibility checks.',
    aiVerdict: 'legit',
    aiConfidence: 0.91,
    riskScore: 12,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-28',
    companyIndex: 8,
    title: '[SAMPLE] Remote Finance Controller (Queue)',
    workType: 'full_time',
    seniority: 'lead',
    categorySlug: 'finance-legal',
    skills: ['GAAP', 'Multi-Currency Payroll', 'Forecasting'],
    hoursMin: 40,
    hoursMax: 40,
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    payMin: 118000,
    payMax: 142000,
    currency: 'USD',
    payPeriod: 'year',
    status: 'review',
    summary:
      'Sample Co 8 is hiring a full-time remote controller to oversee multi-currency contractor payouts and filings.',
    aiVerdict: 'legit',
    aiConfidence: 0.92,
    riskScore: 9,
    riskBand: 'low',
  },
  {
    externalId: 'sample-role-29',
    companyIndex: 9,
    title: '[SAMPLE] Async Community Moderator (Queue)',
    workType: 'part_time',
    seniority: 'entry',
    categorySlug: 'operations-admin',
    skills: ['Community Support', 'Documentation', 'Triage'],
    hoursMin: 10,
    hoursMax: 18,
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    payMin: 26,
    payMax: 34,
    currency: 'USD',
    payPeriod: 'hour',
    status: 'review',
    summary:
      'Sample Co 9 hires a part-time moderator to answer member workflow questions and flag broken links.',
    aiVerdict: 'uncertain',
    aiConfidence: 0.71,
    riskScore: 31,
    riskBand: 'medium',
  },
  {
    externalId: 'sample-role-30',
    companyIndex: 10,
    title: '[SAMPLE] Freelance Data Annotator — Pay Needed (Queue)',
    workType: 'freelance',
    seniority: 'entry',
    categorySlug: 'ai-training-data',
    skills: ['Data Tagging', 'Quality Review'],
    hoursMin: 10,
    hoursMax: 20,
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    payMin: null,
    payMax: null,
    currency: null,
    payPeriod: null,
    status: 'review',
    summary:
      'Sample Co 10 needs freelance annotators; hourly pay range must be verified and entered before approval.',
    aiVerdict: 'uncertain',
    aiConfidence: 0.68,
    riskScore: 36,
    riskBand: 'medium',
  },
];

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 110)
    .replace(/-+$/g, '');
}

/**
 * Safety lock: sample seed data may ONLY run against DATABASE_URL_WORKER_PREVIEW.
 * Refuses if running on `main`, if `--main` is passed, or if the preview host
 * matches either DATABASE_URL_WORKER or DATABASE_URL_MIGRATE.
 */
export function assertPreviewOnlyDatabaseUrl(
  rawEnv: RawEnvMap = process.env as RawEnvMap,
  argv: string[] = process.argv,
): string {
  if (rawEnv.GITHUB_REF === 'refs/heads/main' || argv.includes('--main')) {
    throw new Error('Refusing to run sample seed on main branch or with --main.');
  }

  const previewUrl =
    typeof rawEnv.DATABASE_URL_WORKER_PREVIEW === 'string'
      ? rawEnv.DATABASE_URL_WORKER_PREVIEW.trim()
      : '';
  if (!previewUrl) {
    throw new Error('Missing required env var: DATABASE_URL_WORKER_PREVIEW');
  }

  let previewHost: string;
  try {
    previewHost = new URL(previewUrl).host.toLowerCase();
  } catch {
    throw new Error('Invalid DATABASE_URL_WORKER_PREVIEW URL.');
  }

  for (const forbiddenKey of ['DATABASE_URL_WORKER', 'DATABASE_URL_MIGRATE'] as const) {
    const rawCandidate = rawEnv[forbiddenKey];
    const candidate = typeof rawCandidate === 'string' ? rawCandidate.trim() : '';
    if (!candidate) continue;
    let candidateHost: string;
    try {
      candidateHost = new URL(candidate).host.toLowerCase();
    } catch {
      continue;
    }
    if (candidateHost === previewHost) {
      throw new Error(
        `Safety block: DATABASE_URL_WORKER_PREVIEW host matches ${forbiddenKey} host (${previewHost}).`,
      );
    }
  }

  return previewUrl;
}

export async function seedSampleData(db: WorkerSqlExecutor): Promise<SampleSeedSummary> {
  // Ensure dedicated Sample source exists (never allow_listed)
  const existingSource = await db.query<{ id: string }>(
    `SELECT id FROM public.sources WHERE name = 'Sample Board (SAMPLE)' AND deleted_at IS NULL LIMIT 1`,
  );
  let sourceId = existingSource.rows[0]?.id;
  if (!sourceId) {
    const createdSource = await db.query<{ id: string }>(
      `INSERT INTO public.sources (name, kind, license_mode, trust, allow_listed, enabled, attribution_text)
       VALUES ('Sample Board (SAMPLE)', 'manual', 'manual', 4, false, true, 'Sample Preview Seed')
       RETURNING id`,
    );
    sourceId = createdSource.rows[0]?.id;
  }
  if (!sourceId) {
    throw new Error('Could not resolve Sample Board source id.');
  }

  // Ensure 10 Sample Co companies exist
  const companyMap = new Map<number, string>();
  for (let i = 1; i <= 10; i++) {
    const name = `Sample Co ${i}`;
    const slug = `sample-co-${i}`;
    const domain = `sample-co-${i}.example`;
    const tier = i % 2 === 0 ? 'A' : 'B';

    const found = await db.query<{ id: string }>(
      `SELECT id FROM public.companies WHERE slug = $1::text AND deleted_at IS NULL LIMIT 1`,
      [slug],
    );
    let cid = found.rows[0]?.id;
    if (!cid) {
      const insertedCo = await db.query<{ id: string }>(
        `INSERT INTO public.companies (name, slug, domain, website_url, careers_url, verification_tier, evidence)
         VALUES ($1::text, $2::text, $3::text, $4::text, $5::text, $6::text, $7::jsonb)
         RETURNING id`,
        [
          name,
          slug,
          domain,
          `https://${domain}`,
          `https://${domain}/careers`,
          tier,
          JSON.stringify([
            {
              kind: 'dns',
              url: `https://${domain}`,
              checked_at: '2026-12-11',
              note: 'SAMPLE seed verification record (preview branch only).',
            },
          ]),
        ],
      );
      cid = insertedCo.rows[0]?.id;
    }
    if (!cid) throw new Error(`Could not resolve Sample Co ${i}`);
    companyMap.set(i, cid);
  }

  const catRes = await db.query<{ id: string; slug: string }>(
    `SELECT id, slug FROM public.categories WHERE deleted_at IS NULL`,
  );
  const categoryMap = new Map<string, string>(catRes.rows.map((r) => [r.slug, r.id]));

  let insertedJobs = 0;
  let skippedJobs = 0;
  const insertedJobIds: Array<{ id: string; aiVerdict: string; index: number }> = [];

  for (let idx = 0; idx < SAMPLE_JOBS.length; idx++) {
    const spec = SAMPLE_JOBS[idx]!;
    const companyId = companyMap.get(spec.companyIndex)!;
    const categoryId = categoryMap.get(spec.categorySlug) ?? categoryMap.get('other') ?? null;
    const slug = `${spec.externalId}-${slugify(spec.title)}`;
    const postedDaysAgo = (idx % 12) + 1;

    const exists = await db.query<{ id: string }>(
      `SELECT id FROM public.jobs WHERE source_id = $1::uuid AND external_id = $2::text LIMIT 1`,
      [sourceId, spec.externalId],
    );
    if (exists.rows[0]) {
      skippedJobs++;
      continue;
    }

    const res = await db.query<{ id: string }>(
      `INSERT INTO public.jobs (
         company_id, source_id, category_id, external_id, title, slug, summary,
         work_type, seniority, skills, hours_min, hours_max,
         location_policy, allowed_countries, allowed_regions,
         pay_min, pay_max, currency, pay_period, pay_source,
         apply_url, source_url, link_status, link_checked_at,
         posted_at, valid_through, status, risk_score, risk_band, risk_flags,
         ai_verdict, ai_confidence, auto_approved, approved_at, approved_by
       ) VALUES (
         $1::uuid, $2::uuid, $3::uuid, $4::text, $5::text, $6::text, $7::text,
         $8::text, $9::text, $10::text[], $11::smallint, $12::smallint,
         $13::text, $14::text[], $15::text[],
         $16::numeric, $17::numeric, $18::text, $19::text, 'posting',
         $20::text, $21::text, 'live', now(),
         now() - ($22::int * interval '1 day'), now() + interval '45 days',
         $23::text, $24::smallint, $25::text, '{}'::text[],
         $26::text, $27::numeric, false,
         CASE WHEN $23::text = 'approved' THEN now() ELSE NULL END,
         CASE WHEN $23::text = 'approved' THEN 'sample-seed' ELSE NULL END
       )
       ON CONFLICT (source_id, external_id) WHERE external_id IS NOT NULL DO NOTHING
       RETURNING id`,
      [
        companyId,
        sourceId,
        categoryId,
        spec.externalId,
        spec.title,
        slug,
        spec.summary,
        spec.workType,
        spec.seniority,
        spec.skills,
        spec.hoursMin,
        spec.hoursMax,
        spec.locationPolicy,
        spec.allowedCountries,
        spec.allowedRegions,
        spec.payMin,
        spec.payMax,
        spec.currency,
        spec.payPeriod,
        `https://sample-co-${spec.companyIndex}.example/apply/${spec.externalId}`,
        `https://sample-co-${spec.companyIndex}.example/jobs/${spec.externalId}`,
        postedDaysAgo,
        spec.status,
        spec.riskScore,
        spec.riskBand,
        spec.aiVerdict,
        spec.aiConfidence,
      ],
    );

    const jobId = res.rows[0]?.id;
    if (jobId) {
      insertedJobs++;
      insertedJobIds.push({ id: jobId, aiVerdict: spec.aiVerdict, index: idx });
    } else {
      skippedJobs++;
    }
  }

  // Seed 12 sample calibration decisions (including 2 disagreements) on initial preview seed
  let insertedSampleReviews = 0;
  const existingReviews = await db.query<{ cnt: string }>(
    `SELECT count(*) AS cnt FROM public.review_actions WHERE actor = 'sample-reviewer@example.invalid'`,
  );
  if (Number(existingReviews.rows[0]?.cnt ?? 0) === 0 && insertedJobIds.length >= 12) {
    for (let i = 0; i < 12; i++) {
      const target = insertedJobIds[i]!;
      const isDisagreement = i >= 10;
      const action = isDisagreement ? 'reject' : 'approve';
      const aiAgreed = !isDisagreement;
      const reasonCode = isDisagreement ? 'low_quality' : null;
      const note = isDisagreement
        ? 'SAMPLE disagreement for preview calibration export testing.'
        : 'SAMPLE human approval matching AI legit verdict.';

      await db.query(
        `INSERT INTO public.review_actions (job_id, actor, action, reason_code, note, ai_verdict, ai_agreed)
         VALUES ($1::uuid, 'sample-reviewer@example.invalid', $2::text, $3::text, $4::text, $5::text, $6::boolean)`,
        [target.id, action, reasonCode, note, target.aiVerdict, aiAgreed],
      );
      insertedSampleReviews++;
    }
  }

  return {
    companiesEnsured: companyMap.size,
    insertedJobs,
    skippedJobs,
    insertedSampleReviews,
  };
}

async function main() {
  const previewUrl = assertPreviewOnlyDatabaseUrl(process.env, process.argv);
  if (typeof WebSocket !== 'undefined') {
    neonConfig.webSocketConstructor = WebSocket;
  }
  const pool = new Pool({ connectionString: previewUrl });
  try {
    await pool.query('SET statement_timeout = 30000');
    const summary = await seedSampleData({
      async query<TRow extends Record<string, unknown> = Record<string, unknown>>(
        text: string,
        params?: unknown[],
      ) {
        const res = await pool.query<TRow>(text, params);
        return { rows: res.rows };
      },
    });
    console.log(
      `Sample preview seed complete: companies=${summary.companiesEnsured} insertedJobs=${summary.insertedJobs} skippedJobs=${summary.skippedJobs} sampleReviews=${summary.insertedSampleReviews}`,
    );
  } finally {
    await pool.end();
  }
}

const isMain =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : 'sample seed failed');
    process.exit(1);
  });
}
