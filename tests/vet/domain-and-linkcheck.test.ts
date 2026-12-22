import { afterEach, describe, expect, it } from 'vitest';
import {
  checkDnsViaDoh,
  checkRdapDomainAge,
  deriveCompanyTier,
  enrichAndCacheCompanyDomain,
  hostMatchesSet,
  isDomainOrSubdomain,
  isKnownAtsHost,
  normalizeHost,
} from '../../scripts/vet/domain';
import { checkUrlLiveness, runApprovedLinkChecks } from '../../scripts/vet/linkcheck';
import { createMigratedTestDb } from '../db/pglite-helper';

describe('domain verification, DoH/RDAP caching, and link checks', () => {
  const closers: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (closers.length > 0) {
      const fn = closers.pop();
      if (fn) await fn();
    }
  });

  it('normalizes hosts, matches sets, and derives company tiers accurately', () => {
    expect(normalizeHost('https://www.GitLab.com/jobs')).toBe('gitlab.com');
    expect(normalizeHost('www.example.com/careers')).toBe('example.com');
    expect(normalizeHost('')).toBeNull();
    expect(normalizeHost(null)).toBeNull();
    expect(isKnownAtsHost('boards.greenhouse.io')).toBe(true);
    expect(isKnownAtsHost('custom.jobs.lever.co')).toBe(true);
    expect(isKnownAtsHost('evil.example')).toBe(false);
    expect(hostMatchesSet(null, new Set(['bit.ly']))).toBe(false);
    expect(isDomainOrSubdomain('careers.neon.tech', 'neon.tech')).toBe(true);
    expect(isDomainOrSubdomain('neon.tech.evil.com', 'neon.tech')).toBe(false);
    expect(isDomainOrSubdomain(null, 'neon.tech')).toBe(false);

    expect(
      deriveCompanyTier({
        isAtsHosted: true,
        domainResolvable: true,
        domainAgeDays: 100,
        corroborationCount: 1,
      }),
    ).toBe('A');
    expect(
      deriveCompanyTier({
        isAtsHosted: false,
        domainResolvable: true,
        domainAgeDays: 400,
        corroborationCount: 2,
      }),
    ).toBe('A');
    expect(
      deriveCompanyTier({
        isAtsHosted: false,
        domainResolvable: true,
        domainAgeDays: 400,
        corroborationCount: 1,
      }),
    ).toBe('B');
    expect(
      deriveCompanyTier({
        isAtsHosted: false,
        domainResolvable: true,
        domainAgeDays: 30,
        corroborationCount: 1,
      }),
    ).toBe('C');
    expect(
      deriveCompanyTier({
        isAtsHosted: false,
        domainResolvable: false,
        domainAgeDays: null,
        corroborationCount: 0,
      }),
    ).toBe('unverified');
  });

  it('checks DNS via DoH and domain registration age via RDAP using mocked fetch', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('cloudflare-dns.com') && url.includes('neon.tech')) {
        return new Response(JSON.stringify({ Status: 0, Answer: [{ data: '198.51.100.10' }] }), {
          status: 200,
        });
      }
      if (url.includes('cloudflare-dns.com') && url.includes('nxdomain.example')) {
        return new Response(JSON.stringify({ Status: 3, Answer: [] }), { status: 200 });
      }
      if (url.includes('rdap.org/domain/neon.tech')) {
        return new Response(
          JSON.stringify({
            events: [{ eventAction: 'registration', eventDate: '2021-03-01T00:00:00Z' }],
          }),
          { status: 200 },
        );
      }
      return new Response('Not found', { status: 404 });
    };

    const okDns = await checkDnsViaDoh('neon.tech', { fetchImpl: mockFetch });
    expect(okDns.resolves).toBe(true);
    expect(okDns.answers).toEqual(['198.51.100.10']);

    const nxDns = await checkDnsViaDoh('nxdomain.example', { fetchImpl: mockFetch });
    expect(nxDns.resolves).toBe(false);

    const failDns = await checkDnsViaDoh('bad.example', {
      fetchImpl: async () => {
        throw new Error('network down');
      },
    });
    expect(failDns.resolves).toBe(false);
    expect(failDns.error).toBe('network down');

    const okRdap = await checkRdapDomainAge(
      'neon.tech',
      { fetchImpl: mockFetch },
      new Date('2026-12-12T00:00:00Z'),
    );
    expect(okRdap.domainCreatedAt?.toISOString().slice(0, 10)).toBe('2021-03-01');
    expect(okRdap.domainAgeDays).toBeGreaterThan(2000);

    const missingRdap = await checkRdapDomainAge('other.example', { fetchImpl: mockFetch });
    expect(missingRdap.domainCreatedAt).toBeNull();
    expect(missingRdap.error).toBe('rdap_http_404');
  });

  it('caches domain_created_at and corroboration evidence in PGlite without duplicating rows', async () => {
    const { pg, executor } = await createMigratedTestDb();
    closers.push(() => pg.close());

    const compRes = await executor.query<{ id: string }>(
      `INSERT INTO public.companies (name, slug, domain, verification_tier)
       VALUES ('CacheTest Co', 'cachetest-co', 'cachetest.example', 'unverified')
       RETURNING id`,
    );
    const companyId = compRes.rows[0]!.id;

    let rdapCalls = 0;
    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('cloudflare-dns.com')) {
        return new Response(JSON.stringify({ Status: 0, Answer: [{ data: '203.0.113.5' }] }), {
          status: 200,
        });
      }
      rdapCalls++;
      return new Response(
        JSON.stringify({
          events: [{ eventAction: 'registration', eventDate: '2022-01-15T00:00:00Z' }],
        }),
        { status: 200 },
      );
    };

    const first = await enrichAndCacheCompanyDomain(executor, companyId, {
      isAtsHosted: false,
      deps: { fetchImpl: mockFetch },
      now: new Date('2026-12-12T00:00:00Z'),
    });
    expect(first.domainResolvable).toBe(true);
    expect(first.tier).toBe('A'); // dns + rdap = 2 corroborations & >180d
    expect(first.evidence).toHaveLength(2);
    expect(rdapCalls).toBe(1);

    // Repeat call must use cached domain_created_at and skip RDAP
    const second = await enrichAndCacheCompanyDomain(executor, companyId, {
      isAtsHosted: false,
      deps: { fetchImpl: mockFetch },
      now: new Date('2026-12-12T00:00:00Z'),
    });
    expect(second.evidence).toHaveLength(2);
    expect(rdapCalls).toBe(1);
  });

  it('enforces SSRF guards, HEAD-to-GET fallback, and redirect handling in checkUrlLiveness', async () => {
    let called = false;
    const guardFetch: typeof fetch = async () => {
      called = true;
      return new Response('', { status: 200 });
    };

    for (const unsafe of [
      'http://example.com/job',
      'https://localhost/admin',
      'https://127.0.0.1/internal',
      'https://10.0.0.2/secret',
      'https://192.168.1.10/router',
      'https://169.254.169.254/latest/meta-data',
      'not-a-url',
    ]) {
      const res = await checkUrlLiveness(unsafe, { fetchImpl: guardFetch });
      expect(res.linkStatus).toBe('dead');
      expect(res.error).toBe('unsafe_or_non_https_url');
    }
    expect(called).toBe(false);

    // HEAD 405 -> fallback GET 200
    const methodsSeen: string[] = [];
    const fallbackRes = await checkUrlLiveness('https://boards.greenhouse.io/neon/jobs/1', {
      fetchImpl: async (_url, init) => {
        methodsSeen.push(init?.method ?? 'GET');
        if (init?.method === 'HEAD') {
          return new Response('', { status: 405 });
        }
        return new Response('<html>ok</html>', { status: 200 });
      },
    });
    expect(methodsSeen).toEqual(['HEAD', 'GET']);
    expect(fallbackRes.linkStatus).toBe('live');

    // Redirect -> 200
    const redirectRes = await checkUrlLiveness('https://company.example/old', {
      fetchImpl: async (url) => {
        if (url.toString().endsWith('/old')) {
          return new Response('', {
            status: 301,
            headers: { location: 'https://company.example/new' },
          });
        }
        return new Response('', { status: 200 });
      },
    });
    expect(redirectRes.linkStatus).toBe('redirect');
    expect(redirectRes.finalUrl).toBe('https://company.example/new');
    expect(redirectRes.redirectCount).toBe(1);

    // Redirect loop > 5 hops -> dead
    const loopRes = await checkUrlLiveness(
      'https://company.example/loop',
      {
        fetchImpl: async () =>
          new Response('', {
            status: 302,
            headers: { location: 'https://company.example/loop' },
          }),
      },
      { maxRedirects: 2 },
    );
    expect(loopRes.linkStatus).toBe('dead');
    expect(loopRes.error).toBe('too_many_redirects');
  });

  it('expires an approved job only after 2 consecutive dead checks and logs review_actions', async () => {
    const { pg, executor } = await createMigratedTestDb();
    closers.push(() => pg.close());

    const comp = await executor.query<{ id: string }>(
      `INSERT INTO public.companies (name, slug, domain, verification_tier)
       VALUES ('LinkCheck Co', 'linkcheck-co', 'linkcheck.example', 'A')
       RETURNING id`,
    );
    const src = await executor.query<{ id: string }>(
      `INSERT INTO public.sources (name, kind, base_url, trust)
       VALUES ('linkcheck-src', 'manual', 'https://linkcheck.example', 5)
       RETURNING id`,
    );
    const jobRes = await executor.query<{ id: string }>(
      `INSERT INTO public.jobs (
         source_id, external_id, company_id, title, slug, summary, work_type,
         apply_url, source_url, status, link_status
       ) VALUES (
         $1, 'lc-1', $2, 'Remote Backend Dev', 'remote-backend-dev-lc-1',
         'Build backend APIs for LinkCheck Co in a distributed team.', 'full_time',
         'https://linkcheck.example/jobs/1', 'https://linkcheck.example/jobs/1',
         'approved', 'live'
       ) RETURNING id`,
      [src.rows[0]!.id, comp.rows[0]!.id],
    );
    const jobId = jobRes.rows[0]!.id;

    const deadFetch: typeof fetch = async () => new Response('Gone', { status: 404 });

    // Check #1: dead once -> still approved, link_status = 'dead'
    const firstBatch = await runApprovedLinkChecks(executor, { fetchImpl: deadFetch });
    expect(firstBatch).toEqual({
      checked: 1,
      live: 0,
      redirect: 0,
      dead: 1,
      expired: 0,
    });

    const afterFirst = await executor.query<{ status: string; link_status: string }>(
      `SELECT status, link_status FROM public.jobs WHERE id = $1`,
      [jobId],
    );
    expect(afterFirst.rows[0]).toEqual({ status: 'approved', link_status: 'dead' });

    // Check #2: dead consecutively -> expired + review_actions logged
    const secondBatch = await runApprovedLinkChecks(executor, { fetchImpl: deadFetch });
    expect(secondBatch).toEqual({
      checked: 1,
      live: 0,
      redirect: 0,
      dead: 1,
      expired: 1,
    });

    const afterSecond = await executor.query<{
      status: string;
      link_status: string;
      reject_reason: string | null;
    }>(`SELECT status, link_status, reject_reason FROM public.jobs WHERE id = $1`, [jobId]);
    expect(afterSecond.rows[0]).toEqual({
      status: 'expired',
      link_status: 'dead',
      reject_reason: 'dead_link',
    });

    const vetRuns = await executor.query<{ stage: string; verdict: string }>(
      `SELECT stage, verdict FROM public.vetting_runs WHERE job_id = $1 ORDER BY created_at`,
      [jobId],
    );
    expect(vetRuns.rows).toHaveLength(2);
    expect(vetRuns.rows.every((r) => r.stage === 'link_check')).toBe(true);

    const actions = await executor.query<{ actor: string; action: string; reason_code: string }>(
      `SELECT actor, action, reason_code FROM public.review_actions WHERE job_id = $1`,
      [jobId],
    );
    expect(actions.rows).toEqual([{ actor: 'system', action: 'expire', reason_code: 'dead_link' }]);
  });
});
