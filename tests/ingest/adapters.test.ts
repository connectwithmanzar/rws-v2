import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { fetchPostingsForSource } from '../../scripts/ingest/adapters';
import { DEFAULT_INGEST_USER_AGENT } from '../../scripts/ingest/http';
import type { SourceRecord } from '../../scripts/ingest/types';

async function readFixture(name: string): Promise<unknown> {
  const raw = await fs.readFile(path.resolve(process.cwd(), 'tests/ingest/fixtures', name), 'utf8');
  return JSON.parse(raw) as unknown;
}

function makeSource(overrides: Partial<SourceRecord>): SourceRecord {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Test Source',
    kind: 'remotive_api',
    companyId: null,
    companyName: null,
    companyDomain: null,
    boardToken: null,
    baseUrl: null,
    licenseMode: 'summary_link',
    attributionText: null,
    trust: 3,
    allowListed: false,
    pollHours: 6,
    maxFetchesPerDay: null,
    minDelayHours: 0,
    enabled: true,
    lastFetchedAt: null,
    ...overrides,
  };
}

describe('ingestion adapters (fixtures, remote filter, malformed responses, 429 backoff)', () => {
  it('parses Remotive fixture, enforces remote-only filter, links to Remotive URL, and sends User-Agent', async () => {
    const fixture = await readFixture('remotive.json');
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('user-agent')).toBe(DEFAULT_INGEST_USER_AGENT);
      return new Response(JSON.stringify(fixture), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const postings = await fetchPostingsForSource(
      makeSource({ kind: 'remotive_api', minDelayHours: 24 }),
      { fetchImpl: fetchMock as unknown as typeof fetch, sleep: async () => undefined },
    );

    expect(postings).toHaveLength(2); // drops onsite-account-lead
    expect(postings[0]?.title).toBe('Staff TypeScript Engineer');
    expect(postings[0]?.applyUrl).toContain('https://remotive.com/remote-jobs/');
    expect(postings[1]?.hoursMin).toBe(15);
    expect(postings[1]?.hoursMax).toBe(25);
    expect(postings[1]?.payMin).toBe(45);
    expect(postings[1]?.payPeriod).toBe('hour');
  });

  it('parses Remote OK fixture, ignores legal element, drops hybrid/logos, preserves sourceUrl', async () => {
    const fixture = await readFixture('remoteok.json');
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(fixture), { status: 200 }));

    const postings = await fetchPostingsForSource(
      makeSource({ kind: 'remoteok_api', attributionText: 'Found on Remote OK' }),
      { fetchImpl: fetchMock as unknown as typeof fetch, sleep: async () => undefined },
    );

    expect(postings).toHaveLength(1);
    expect(postings[0]?.title).toBe('Senior Support Engineer');
    expect(postings[0]?.sourceUrl).toContain('https://remoteok.com/remote-jobs/');
    expect(JSON.stringify(postings[0]?.rawPayload)).not.toContain('acme-logo.png');
  });

  it('parses Greenhouse, Lever, and Ashby fixtures and filters out non-remote roles', async () => {
    const [gh, lv, ash] = await Promise.all([
      readFixture('greenhouse.json'),
      readFixture('lever.json'),
      readFixture('ashby.json'),
    ]);

    const ghOut = await fetchPostingsForSource(
      makeSource({
        kind: 'greenhouse_board',
        boardToken: 'vercel',
        companyName: 'Vercel',
        companyDomain: 'vercel.com',
      }),
      {
        fetchImpl: (async () =>
          new Response(JSON.stringify(gh), { status: 200 })) as unknown as typeof fetch,
      },
    );
    expect(ghOut).toHaveLength(1);
    expect(ghOut[0]?.title).toBe('Senior Product Designer');
    expect(ghOut[0]?.payMin).toBe(150000);

    const lvOut = await fetchPostingsForSource(
      makeSource({
        kind: 'lever_board',
        boardToken: 'neon',
        companyName: 'Neon',
        companyDomain: 'neon.tech',
      }),
      {
        fetchImpl: (async () =>
          new Response(JSON.stringify(lv), { status: 200 })) as unknown as typeof fetch,
      },
    );
    expect(lvOut).toHaveLength(1);
    expect(lvOut[0]?.title).toBe('Staff Database Reliability Engineer');
    expect(lvOut[0]?.payMax).toBe(200000);

    const ashOut = await fetchPostingsForSource(
      makeSource({
        kind: 'ashby_board',
        boardToken: 'supabase',
        companyName: 'Supabase',
        companyDomain: 'supabase.com',
      }),
      {
        fetchImpl: (async () =>
          new Response(JSON.stringify(ash), { status: 200 })) as unknown as typeof fetch,
      },
    );
    expect(ashOut).toHaveLength(1);
    expect(ashOut[0]?.title).toBe('Staff TypeScript Engineer');
    expect(ashOut[0]?.payMin).toBe(155000);
  });

  it('rejects malformed upstream JSON shapes across every adapter', async () => {
    const cases: Array<Partial<SourceRecord>> = [
      { kind: 'remotive_api' },
      { kind: 'remoteok_api' },
      { kind: 'greenhouse_board', boardToken: 'vercel' },
      { kind: 'lever_board', boardToken: 'neon' },
      { kind: 'ashby_board', boardToken: 'supabase' },
    ];

    for (const cfg of cases) {
      await expect(
        fetchPostingsForSource(makeSource(cfg), {
          fetchImpl: (async () =>
            new Response(JSON.stringify({ unexpected: 'shape' }), {
              status: 200,
            })) as unknown as typeof fetch,
          sleep: async () => undefined,
        }),
      ).rejects.toThrow(/Malformed/i);
    }
  });

  it('backs off and retries on HTTP 429, and throws cleanly when retries are exhausted', async () => {
    const sleeps: number[] = [];
    let attempt = 0;
    const fixture = await readFixture('greenhouse.json');

    const okAfter429 = await fetchPostingsForSource(
      makeSource({ kind: 'greenhouse_board', boardToken: 'vercel', companyName: 'Vercel' }),
      {
        fetchImpl: (async () => {
          attempt++;
          if (attempt <= 2) {
            return new Response('rate limited', {
              status: 429,
              headers: { 'retry-after': '1' },
            });
          }
          return new Response(JSON.stringify(fixture), { status: 200 });
        }) as unknown as typeof fetch,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
    );
    expect(okAfter429).toHaveLength(1);
    expect(sleeps).toEqual([1000, 1000]);

    await expect(
      fetchPostingsForSource(
        makeSource({ kind: 'lever_board', boardToken: 'neon', companyName: 'Neon' }),
        {
          fetchImpl: (async () =>
            new Response('rate limited', { status: 429 })) as unknown as typeof fetch,
          sleep: async () => undefined,
        },
      ),
    ).rejects.toThrow(/HTTP 429/);
  });
});
