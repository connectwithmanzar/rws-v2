import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  evaluateRules,
  type BlocklistEntry,
  type RejectReason,
  type RulesEvaluationInput,
} from '../../scripts/vet/rules';
import { computeRiskScore } from '../../scripts/vet/score';

interface RawFixtureFile {
  expectedReason?: RejectReason | null;
  expectedBand?: 'low' | 'medium' | 'high';
  expectedVerdict?: 'pass' | 'hard_reject';
  expectedMaxBand?: 'low' | 'medium' | 'high';
  input: Omit<RulesEvaluationInput, 'postedAt' | 'blocklist' | 'now'> & {
    postedAt: string | null;
    blocklist?: Array<Omit<BlocklistEntry, 'reason'> & { reason?: string }>;
  };
}

function loadFixtures(dir: string): Array<{ file: string; data: RawFixtureFile }> {
  const fullDir = path.resolve(process.cwd(), dir);
  return fs
    .readdirSync(fullDir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((file) => ({
      file,
      data: JSON.parse(fs.readFileSync(path.join(fullDir, file), 'utf8')) as RawFixtureFile,
    }));
}

function toRulesInput(
  raw: RawFixtureFile['input'],
  now = new Date('2026-12-12T00:00:00Z'),
): RulesEvaluationInput {
  return {
    ...raw,
    postedAt: raw.postedAt ? new Date(raw.postedAt) : null,
    blocklist: (raw.blocklist ?? []).map((b) => ({
      kind: b.kind,
      value: b.value,
      reason: b.reason ?? 'Test fixture blocklist entry',
    })),
    now,
  };
}

function baseGoodInput(overrides: Partial<RulesEvaluationInput> = {}): RulesEvaluationInput {
  return {
    title: 'Senior Distributed Systems Engineer',
    companyName: 'Acme Cloud Corp',
    companyDomain: 'acmecloud.example',
    companyTier: 'A',
    companyEvidenceCount: 3,
    domainResolvable: true,
    domainAgeDays: 1200,
    descriptionText:
      'Acme Cloud Corp builds developer database infrastructure used across North America and Europe. ' +
      'We are hiring a fully remote Senior Distributed Systems Engineer to lead consensus and replication work, ' +
      'author clean architecture RFCs, mentor backend peers, write thorough deterministic simulation tests, ' +
      'optimize storage query engines, lead postmortem reliability reviews, partner closely with cloud product managers, ' +
      'support global developer customers during regional overlap windows, maintain clear operational runbooks, ' +
      'and collaborate asynchronously across teams with transparent compensation and strong engineering ownership across distributed teams worldwide.',
    workType: 'full_time',
    categorySlug: 'software-engineering',
    applyUrl: 'https://acmecloud.example/careers/systems',
    sourceUrl: 'https://acmecloud.example/careers/systems',
    sourceKind: 'manual',
    sourceTrust: 5,
    payMin: 150000,
    payMax: 180000,
    currency: 'USD',
    payPeriod: 'year',
    salaryText: '$150,000 - $180,000',
    postedAt: new Date('2026-12-10T00:00:00Z'),
    linkStatus: 'live',
    blocklist: [],
    duplicateAcrossCompanies: false,
    now: new Date('2026-12-12T00:00:00Z'),
    ...overrides,
  };
}

describe('Chunk 4 fixtures: scams & good postings', () => {
  const scamFixtures = loadFixtures('tests/fixtures/scams');
  const goodFixtures = loadFixtures('tests/fixtures/good');

  it('has at least 20 scam fixtures and 20 good fixtures', () => {
    expect(scamFixtures.length).toBeGreaterThanOrEqual(20);
    expect(goodFixtures.length).toBeGreaterThanOrEqual(20);
  });

  it.each(scamFixtures)('flags scam fixture $file as hard_reject or high risk', ({ data }) => {
    const res = evaluateRules(toRulesInput(data.input));
    expect(res.riskBand).toBe('high');
    if (data.expectedReason) {
      expect(res.verdict).toBe('hard_reject');
      expect(res.rejectReason).toBe(data.expectedReason);
    } else {
      expect(res.riskScore).toBeGreaterThanOrEqual(50);
    }
  });

  it.each(goodFixtures)('passes legitimate fixture $file with riskScore < 50', ({ data }) => {
    const res = evaluateRules(toRulesInput(data.input));
    expect(res.verdict).toBe('pass');
    expect(res.rejectReason).toBeNull();
    expect(res.riskScore).toBeLessThan(50);
    expect(res.riskBand).not.toBe('high');
    if (data.expectedMaxBand === 'low') {
      expect(res.riskBand).toBe('low');
    }
  });
});

describe('evaluateRules complete branch and edge-case coverage', () => {
  it('checks all blocklist kinds and subdomain matching', () => {
    const emailHit = evaluateRules(
      baseGoodInput({
        descriptionText:
          baseGoodInput().descriptionText +
          ' Reach out to careers@mail.scammer.example for more information.',
        blocklist: [
          { kind: 'email_domain', value: 'scammer.example', reason: 'Bad recruiter domain' },
        ],
      }),
    );
    expect(emailHit.verdict).toBe('hard_reject');
    expect(emailHit.rejectReason).toBe('blocklisted');

    const urlHostSourceHit = evaluateRules(
      baseGoodInput({
        sourceUrl: 'https://sub.badsource.example/jobs/1',
        blocklist: [{ kind: 'url_host', value: 'badsource.example', reason: 'Scraper spam host' }],
      }),
    );
    expect(urlHostSourceHit.rejectReason).toBe('blocklisted');

    const companyHit = evaluateRules(
      baseGoodInput({
        companyName: 'Global FakeCo Holdings',
        blocklist: [{ kind: 'company_name', value: 'fakeco', reason: 'Repeated scammer' }],
      }),
    );
    expect(companyHit.rejectReason).toBe('blocklisted');

    const nonMatch = evaluateRules(
      baseGoodInput({
        companyDomain: null,
        sourceKind: 'greenhouse_board',
        applyUrl: 'https://boards.greenhouse.io/acme/jobs/1',
        sourceUrl: 'https://boards.greenhouse.io/acme/jobs/1',
        blocklist: [
          { kind: 'domain', value: 'other.example', reason: 'no match' },
          { kind: 'url_host', value: 'other.example', reason: 'no match' },
          { kind: 'email_domain', value: 'other.example', reason: 'no match' },
          { kind: 'company_name', value: 'other', reason: 'no match' },
          { kind: 'phrase', value: 'unrelated phrase', reason: 'no match' },
        ],
      }),
    );
    expect(nonMatch.verdict).toBe('pass');
  });

  it('tracks secondary reject reasons without overwriting the first rejectReason', () => {
    const multi = evaluateRules(
      baseGoodInput({
        linkStatus: 'dead',
        applyUrl: 'http://192.168.1.5/apply',
        workType: 'part_time',
        payMin: null,
        payMax: null,
        salaryText: null,
        descriptionText:
          'Pay a registration fee and upload your passport today. Guaranteed income! Message us on Telegram only. Send your CV to scammer@gmail.com.',
        companyDomain: null,
        domainResolvable: false,
      }),
    );
    expect(multi.verdict).toBe('hard_reject');
    expect(multi.rejectReason).toBe('dead_link');
    expect(multi.evidence.length).toBeGreaterThanOrEqual(7);
  });

  it('exercises all payPeriod annualization branches and outlier detection', () => {
    const highMonthly = evaluateRules(
      baseGoodInput({
        categorySlug: 'customer-support',
        payMin: 20_000,
        payMax: 25_000,
        payPeriod: 'month',
      }),
    );
    expect(highMonthly.flags).toContain('pay_outlier_or_up_to');

    const highWeekly = evaluateRules(
      baseGoodInput({
        categorySlug: 'customer-support',
        payMin: 5_000,
        payMax: 6_000,
        payPeriod: 'week',
      }),
    );
    expect(highWeekly.flags).toContain('pay_outlier_or_up_to');

    const highDaily = evaluateRules(
      baseGoodInput({
        categorySlug: 'customer-support',
        payMin: 900,
        payMax: 1_200,
        payPeriod: 'day',
      }),
    );
    expect(highDaily.flags).toContain('pay_outlier_or_up_to');

    const highHourly = evaluateRules(
      baseGoodInput({
        categorySlug: 'customer-support',
        payMin: 120,
        payMax: 160,
        payPeriod: 'hour',
      }),
    );
    expect(highHourly.flags).toContain('pay_outlier_or_up_to');

    const minOnlyYear = evaluateRules(
      baseGoodInput({
        categorySlug: null,
        payMin: 400_000,
        payMax: null,
        payPeriod: 'year',
      }),
    );
    expect(minOnlyYear.flags).toContain('pay_outlier_or_up_to');

    const unknownCat = evaluateRules(
      baseGoodInput({
        categorySlug: 'nonexistent-slug',
        payMin: 80_000,
        payMax: 100_000,
        payPeriod: 'year',
      }),
    );
    expect(unknownCat.flags).not.toContain('pay_outlier_or_up_to');
  });

  it('evaluates mailto, email-only text, thin/empty descriptions, and unverifiable branches', () => {
    const mailto = evaluateRules(
      baseGoodInput({
        applyUrl: 'mailto:jobs@acmecloud.example',
      }),
    );
    expect(mailto.verdict).toBe('hard_reject'); // http/mailto lacks https://
    expect(mailto.flags).toContain('email_only_apply');

    const textEmailOnly = evaluateRules(
      baseGoodInput({
        descriptionText:
          baseGoodInput().descriptionText +
          ' Send resume to hiring@acmecloud.example and include your marital status and date of birth.',
      }),
    );
    expect(textEmailOnly.flags).toContain('email_only_apply');
    expect(textEmailOnly.flags).toContain('excess_personal_data');

    const emptyDesc = evaluateRules(
      baseGoodInput({
        descriptionText: '   ',
        postedAt: null,
      }),
    );
    expect(emptyDesc.flags).toContain('thin_or_copied_description');
    expect(emptyDesc.flags).not.toContain('stale_posting_45d');

    const freeMailOnDomain = evaluateRules(
      baseGoodInput({
        descriptionText:
          baseGoodInput().descriptionText + ' Questions? Email hr.helper@gmail.com for details.',
        companyDomain: 'acmecloud.example',
        domainResolvable: true,
      }),
    );
    // corporate domain is known so free-mail alone does not trigger unverifiable_company
    expect(freeMailOnDomain.verdict).toBe('pass');

    const rawIpApply = evaluateRules(
      baseGoodInput({
        applyUrl: 'https://198.51.100.4/apply',
      }),
    );
    expect(rawIpApply.rejectReason).toBe('shortener_or_unrelated_url');

    const aiSuspiciousScore = computeRiskScore({
      companyTier: 'unverified',
      sourceTrust: -2,
      payOutlierOrUnfoundedCap: true,
      thinOrCopiedDescription: true,
      applyDomainDiffers: true,
      emailOnlyApply: true,
      excessPersonalData: true,
      urgencyLanguage: true,
      stalePosting: true,
      aiSuspicious: true,
      hasHardReject: false,
    });
    expect(aiSuspiciousScore.score).toBe(100);
    expect(aiSuspiciousScore.band).toBe('high');
    expect(aiSuspiciousScore.flags).toContain('ai_suspicious');
    expect(aiSuspiciousScore.flags).toContain('low_source_trust');

    // Subdomain blocklist hit, omitted `now`, null applyHost on messaging text, long copied description
    const subdomainHit = evaluateRules({
      ...baseGoodInput({
        companyDomain: 'mail.scamdomain.example',
        blocklist: [{ kind: 'domain', value: 'scamdomain.example', reason: 'Subdomain match' }],
      }),
      now: undefined,
    });
    expect(subdomainHit.rejectReason).toBe('blocklisted');

    const invalidApplyMessaging = evaluateRules(
      baseGoodInput({
        applyUrl: '   ',
        descriptionText:
          baseGoodInput().descriptionText +
          ' Please message us only via Telegram @badrecruiter and note this is copied across companies.',
        duplicateAcrossCompanies: true,
      }),
    );
    expect(invalidApplyMessaging.rejectReason).toBe('messaging_app_apply');
    expect(invalidApplyMessaging.flags).toContain('thin_or_copied_description');
  });
});
