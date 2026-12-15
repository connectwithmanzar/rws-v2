import fs from 'node:fs';
import path from 'node:path';
import mammoth from 'mammoth';
import { describe, expect, it } from 'vitest';
import { loadMatchIndexRoles } from '../../../src/lib/jobs/service';
import {
  cleanExtractedText,
  detectCvFileKind,
  validateExtractedText,
} from '../../../src/lib/match/parse';
import { normalizePayToUsdHourly } from '../../../src/lib/match/pay';
import { buildProfileFromQuestions, extractProfileFromText } from '../../../src/lib/match/profile';
import {
  MATCH_BAND_LABELS,
  isCountryEligibleForJob,
  rankRolesForProfile,
  scoreRoleAgainstProfile,
} from '../../../src/lib/match/score';
import {
  SKILL_DICTIONARY,
  findCanonicalSkills,
  normalizeSkillName,
} from '../../../src/lib/match/skills';
import type { MatchIndexItem } from '../../../src/schemas/match';
import { buildMinimalDocxBuffer, buildMinimalPdfBuffer } from '../../helpers/cv-binary-fixtures';

const FIXTURES_DIR = path.resolve(import.meta.dirname, '../../fixtures/cvs');

describe('Match skills dictionary & parsing', () => {
  it('contains >= 600 unique canonical skills across RWS categories', () => {
    expect(SKILL_DICTIONARY.length).toBeGreaterThanOrEqual(600);
    const seen = new Set<string>();
    for (const entry of SKILL_DICTIONARY) {
      expect(entry.canonical.trim().length).toBeGreaterThan(0);
      expect(seen.has(entry.canonical.toLowerCase())).toBe(false);
      seen.add(entry.canonical.toLowerCase());
    }
  });

  it('avoids false positives on JavaScript vs Java, "I am", and plain English "go"', () => {
    const jsOnly = findCanonicalSkills(
      'Built React and JavaScript apps. I am ready to go build more.',
    );
    const names = jsOnly.map((s) => s.canonical);
    expect(names).toContain('React');
    expect(names).toContain('JavaScript');
    expect(names).not.toContain('Java');
    expect(names).not.toContain('Go');
    expect(names).not.toContain('Account Management');

    const withGo = findCanonicalSkills('Skills: TypeScript, Go, PostgreSQL, k8s');
    expect(withGo.map((s) => s.canonical)).toEqual(
      expect.arrayContaining(['TypeScript', 'Go', 'PostgreSQL', 'Kubernetes']),
    );
  });

  it('normalizes pay amounts to USD/hour accurately', () => {
    expect(normalizePayToUsdHourly(104_000, 'USD', 'year')).toBe(50);
    expect(normalizePayToUsdHourly(50, 'USD', 'hour')).toBe(50);
    expect(normalizePayToUsdHourly(40, 'EUR', 'hour')).toBeCloseTo(43.2, 1);
    expect(normalizePayToUsdHourly(500, 'USD', 'task')).toBeNull();
  });

  it('detects CV file kinds and rejects unreadable/short files gracefully', () => {
    expect(detectCvFileKind('resume.pdf', 'application/pdf')).toBe('pdf');
    expect(detectCvFileKind('cv.DOCX', '')).toBe('docx');
    expect(detectCvFileKind('notes.txt', 'text/plain')).toBe('txt');
    expect(detectCvFileKind('photo.png', 'image/png')).toBe('unsupported');

    expect(validateExtractedText('short').ok).toBe(false);
    expect(validateExtractedText('@@@ ### $$$ %%% ^^^ &&& ***').ok).toBe(false);
    expect(
      validateExtractedText(cleanExtractedText('Senior\x00 TypeScript Developer in Toronto')).ok,
    ).toBe(true);
  });

  it('generates and parses valid DOCX and PDF binary test fixtures', async () => {
    const docxBuf = buildMinimalDocxBuffer([
      'Elena Vance — London, United Kingdom',
      'Skills: TypeScript, PostgreSQL, Cloudflare Workers, Full-time',
    ]);
    const extracted = await mammoth.extractRawText({ buffer: docxBuf });
    expect(extracted.value).toContain('TypeScript');
    expect(extracted.value).toContain('Cloudflare Workers');

    const pdfBuf = buildMinimalPdfBuffer([
      'Elena Vance - United Kingdom',
      'Skills: TypeScript, PostgreSQL, Cloudflare Workers',
    ]);
    expect(pdfBuf.subarray(0, 8).toString('utf8')).toBe('%PDF-1.4');
    expect(pdfBuf.toString('utf8')).toContain('startxref');
  });
});

describe('10 fixture CVs extract sensible structured profiles', () => {
  const expectedAssertions: Array<{
    file: string;
    country: string;
    category: string;
    mustContainSkills: string[];
    workTypes?: string[];
  }> = [
    {
      file: '01-staff-distributed-engineer-us.txt',
      country: 'US',
      category: 'software-engineering',
      mustContainSkills: ['TypeScript', 'PostgreSQL', 'Cloudflare Workers'],
      workTypes: ['full_time'],
    },
    {
      file: '02-ai-code-evaluator-india.txt',
      country: 'IN',
      category: 'ai-training-data',
      mustContainSkills: ['Python', 'TypeScript', 'RLHF', 'LLM Evaluation'],
      workTypes: ['part_time', 'ai_training'],
    },
    {
      file: '03-accessibility-auditor-canada.txt',
      country: 'CA',
      category: 'software-engineering',
      mustContainSkills: ['Accessibility', 'Playwright'],
      workTypes: ['freelance'],
    },
    {
      file: '04-technical-support-germany.txt',
      country: 'DE',
      category: 'customer-support',
      mustContainSkills: ['Customer Support', 'API Debugging', 'Zendesk'],
      workTypes: ['part_time'],
    },
    {
      file: '05-product-designer-uk.txt',
      country: 'GB',
      category: 'design',
      mustContainSkills: ['Figma', 'Design Systems', 'CSS'],
      workTypes: ['full_time'],
    },
    {
      file: '06-data-analytics-brazil.txt',
      country: 'BR',
      category: 'data-analytics',
      mustContainSkills: ['SQL', 'dbt', 'BigQuery', 'Snowflake'],
      workTypes: ['full_time'],
    },
    {
      file: '07-technical-writer-philippines.txt',
      country: 'PH',
      category: 'writing-content',
      mustContainSkills: ['Technical Writing', 'API Documentation'],
      workTypes: ['freelance'],
    },
    {
      file: '08-fractional-bookkeeper-australia.txt',
      country: 'AU',
      category: 'finance-legal',
      mustContainSkills: ['Bookkeeping', 'QuickBooks Online', 'Xero'],
      workTypes: ['part_time'],
    },
    {
      file: '09-bilingual-ai-trainer-mexico.txt',
      country: 'MX',
      category: 'ai-training-data',
      mustContainSkills: ['Bilingual Evaluation', 'RLHF', 'LLM Evaluation'],
      workTypes: ['ai_training'],
    },
    {
      file: '10-operations-coordinator-nigeria.txt',
      country: 'NG',
      category: 'operations-admin',
      mustContainSkills: [
        'Operations Management',
        'Executive Assistant',
        'Airtable',
        'Workflow Automation',
      ],
      workTypes: ['full_time'],
    },
  ];

  it('extracts accurate country, category, work type, and skill profiles for all 10 fixture CVs', () => {
    const snapshots: Record<string, unknown> = {};

    for (const item of expectedAssertions) {
      const raw = fs.readFileSync(path.join(FIXTURES_DIR, item.file), 'utf8');
      const profile = extractProfileFromText(raw);

      expect(profile.country, item.file).toBe(item.country);
      expect(profile.categories, item.file).toContain(item.category);
      for (const sk of item.mustContainSkills) {
        expect(profile.skills, `${item.file} missing ${sk}`).toContain(sk);
      }
      if (item.workTypes) {
        for (const wt of item.workTypes) {
          expect(profile.workTypes, `${item.file} missing ${wt}`).toContain(wt);
        }
      }
      snapshots[item.file] = {
        country: profile.country,
        categories: profile.categories,
        workTypes: profile.workTypes,
        hoursPerWeek: profile.hoursPerWeek,
        topSkills: profile.skills.slice(0, 6),
      };
    }

    expect(Object.keys(snapshots)).toHaveLength(10);
  });
});

describe('Deterministic matching & ranking engine', () => {
  const sampleRoles: MatchIndexItem[] = [
    {
      id: '10000000-0000-4000-8000-000000000001',
      slug: 'us-only-staff-ts',
      title: 'Staff TypeScript Engineer (US Only)',
      summary: 'Distributed systems with PostgreSQL and Cloudflare Workers.',
      workType: 'full_time',
      seniority: 'lead',
      skills: ['TypeScript', 'PostgreSQL', 'Cloudflare Workers'],
      hoursMin: 40,
      hoursMax: 40,
      locationPolicy: 'countries',
      allowedCountries: ['US'],
      allowedRegions: [],
      tzMinOffset: null,
      tzMaxOffset: null,
      payMin: 180000,
      payMax: 210000,
      currency: 'USD',
      payPeriod: 'year',
      payUsdHourlyMin: 86.54,
      payUsdHourlyMax: 100.96,
      postedAt: '2026-12-10T10:00:00.000Z',
      approvedAt: '2026-12-10T10:00:00.000Z',
      linkCheckedAt: '2026-12-11T10:00:00.000Z',
      companyId: '20000000-0000-4000-8000-000000000001',
      companySlug: 'northstar',
      companyName: 'Northstar',
      companyTier: 'A',
      categorySlug: 'software-engineering',
      categoryName: 'Software Engineering',
      sourceName: 'Greenhouse ATS',
      sourceKind: 'greenhouse_board',
      sourceAttribution: 'Found on Greenhouse ATS',
    },
    {
      id: '10000000-0000-4000-8000-000000000002',
      slug: 'global-ai-eval-in',
      title: 'Part-Time Python & TypeScript AI Evaluator',
      summary: 'Flexible LLM evaluation and code review.',
      workType: 'ai_training',
      seniority: 'mid',
      skills: ['Python', 'TypeScript', 'RLHF'],
      hoursMin: 15,
      hoursMax: 25,
      locationPolicy: 'countries',
      allowedCountries: ['US', 'IN', 'GB'],
      allowedRegions: [],
      tzMinOffset: null,
      tzMaxOffset: null,
      payMin: 50,
      payMax: 65,
      currency: 'USD',
      payPeriod: 'hour',
      payUsdHourlyMin: 50,
      payUsdHourlyMax: 65,
      postedAt: '2026-12-11T10:00:00.000Z',
      approvedAt: '2026-12-11T10:00:00.000Z',
      linkCheckedAt: '2026-12-11T10:00:00.000Z',
      companyId: '20000000-0000-4000-8000-000000000002',
      companySlug: 'verity',
      companyName: 'Verity Labs',
      companyTier: 'A',
      categorySlug: 'ai-training-data',
      categoryName: 'AI Training & Data',
      sourceName: 'Lever ATS',
      sourceKind: 'lever_board',
      sourceAttribution: 'Found on Lever ATS',
    },
    {
      id: '10000000-0000-4000-8000-000000000003',
      slug: 'emea-support-20h',
      title: 'Customer Support Specialist (EMEA)',
      summary: 'Help developers debug API calls.',
      workType: 'part_time',
      seniority: 'mid',
      skills: ['Customer Support', 'SQL'],
      hoursMin: 20,
      hoursMax: 24,
      locationPolicy: 'regions',
      allowedCountries: [],
      allowedRegions: ['EMEA'],
      tzMinOffset: 0,
      tzMaxOffset: 180,
      payMin: 35,
      payMax: 42,
      currency: 'EUR',
      payPeriod: 'hour',
      payUsdHourlyMin: 37.8,
      payUsdHourlyMax: 45.36,
      postedAt: '2026-12-09T10:00:00.000Z',
      approvedAt: '2026-12-09T10:00:00.000Z',
      linkCheckedAt: '2026-12-11T10:00:00.000Z',
      companyId: '20000000-0000-4000-8000-000000000003',
      companySlug: 'cloudops',
      companyName: 'CloudOps',
      companyTier: 'B',
      categorySlug: 'customer-support',
      categoryName: 'Customer Support',
      sourceName: 'Remotive',
      sourceKind: 'remotive_api',
      sourceAttribution: 'Found on Remotive',
    },
  ];

  it('enforces country eligibility as a hard filter including regional rules', () => {
    expect(isCountryEligibleForJob(sampleRoles[0]!, 'IN').eligible).toBe(false);
    expect(isCountryEligibleForJob(sampleRoles[0]!, 'US').eligible).toBe(true);
    expect(isCountryEligibleForJob(sampleRoles[2]!, 'DE').eligible).toBe(true);
    expect(isCountryEligibleForJob(sampleRoles[2]!, 'US').eligible).toBe(false);
  });

  it('ranks matching roles without fake percentages and explains why from templates', () => {
    const profile = buildProfileFromQuestions({
      workTypes: ['ai_training', 'part_time'],
      hoursPerWeek: 25,
      country: 'IN',
      categories: ['ai-training-data'],
      skills: ['Python', 'TypeScript', 'RLHF'],
      minPay: 45,
      payPeriod: 'hour',
    });

    const ranked = rankRolesForProfile(sampleRoles, profile);
    expect(ranked).toHaveLength(1);
    expect(ranked[0]?.job.slug).toBe('global-ai-eval-in');
    expect(ranked[0]?.band).toBe('strong');
    expect(ranked[0]?.reason).toContain('Matches');
    expect(ranked[0]?.reason).toContain('IN');
    // Never output fake match percentages
    expect(ranked[0]?.reason).not.toMatch(/\d+%/);
    expect(MATCH_BAND_LABELS[ranked[0]!.band]).not.toMatch(/%/);
  });

  it('filters out roles exceeding user weekly hours or below minimum pay', () => {
    const partTimeProfile = buildProfileFromQuestions({
      workTypes: [],
      hoursPerWeek: 15,
      country: 'US',
      categories: ['software-engineering'],
      skills: ['TypeScript', 'PostgreSQL'],
      minPay: null,
      payPeriod: 'hour',
    });

    // 40h US role should be filtered out when user wants <= 15h/wk
    expect(scoreRoleAgainstProfile(sampleRoles[0]!, partTimeProfile)).toBeNull();

    const highPayProfile = buildProfileFromQuestions({
      workTypes: ['ai_training'],
      hoursPerWeek: 30,
      country: 'IN',
      categories: ['ai-training-data'],
      skills: ['Python', 'TypeScript'],
      minPay: 100,
      payPeriod: 'hour',
    });
    expect(scoreRoleAgainstProfile(sampleRoles[1]!, highPayProfile)).toBeNull();
  });

  it('builds compact preview match index under 100 KB when scaled to 100 roles', async () => {
    const { items, isPreviewSampleFallback } = await loadMatchIndexRoles({
      WORKER_ENV: 'preview',
      ACCESS_MODE: 'preview-mock',
    });
    expect(isPreviewSampleFallback).toBe(true);
    expect(items.length).toBeGreaterThanOrEqual(20);
    const bytesPerItem = Buffer.byteLength(JSON.stringify(items), 'utf8') / items.length;
    expect(bytesPerItem * 100).toBeLessThan(100 * 1024);
    expect(normalizeSkillName('postgres')).toBe('PostgreSQL');
  });
});
