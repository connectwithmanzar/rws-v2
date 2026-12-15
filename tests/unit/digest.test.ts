import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { renderConfirmAlertEmail } from '../../emails/ConfirmAlert';
import { renderWeeklyDigestEmail } from '../../emails/WeeklyDigest';
import { runDigestBuild } from '../../scripts/digest/build';
import { runDigestSend } from '../../scripts/digest/send';
import type { WorkerSqlExecutor } from '../../scripts/ingest/normalise';
import {
  confirmAlertToken,
  subscribeForAlerts,
  unsubscribeAlertToken,
} from '../../src/lib/alerts/service';
import {
  previewGetSubscriberByEmail,
  resetPreviewAlertsState,
} from '../../src/lib/alerts/preview-alerts';
import {
  formatTelegramChannelDraft,
  formatWhatsAppChannelDraft,
  getIsoWeekStartUtc,
  jobPublicToDigestRole,
  pickWeeklyDigestRoles,
  type DigestCandidateJob,
} from '../../src/lib/digest/format';
import {
  generateSubscriberToken,
  hashSubscriberToken,
  isValidSubscriberTokenFormat,
} from '../../src/lib/tokens';
import { createMigratedTestDb } from '../db/pglite-helper';

function makePgliteExecutor(pg: PGlite): WorkerSqlExecutor {
  return {
    query: async <TRow extends Record<string, unknown>>(sqlText: string, params?: unknown[]) => {
      const res = await pg.query<TRow>(sqlText, params);
      return { rows: res.rows };
    },
  };
}

function makeSampleJob(
  overrides: Partial<DigestCandidateJob> & { id: string; slug: string; title: string },
): DigestCandidateJob {
  return {
    summary: 'Async global team shipping verifiable cloud infrastructure.',
    workType: 'full_time',
    locationPolicy: 'anywhere',
    allowedCountries: [],
    allowedRegions: [],
    payMin: 120000,
    payMax: 150000,
    currency: 'USD',
    payPeriod: 'year',
    postedAt: '2026-12-10T10:00:00Z',
    approvedAt: '2026-12-11T10:00:00Z',
    companyName: 'Sample Co',
    ...overrides,
  };
}

describe('Chunk 12 tokens, emails, and digest formatters', () => {
  it('generates 256-bit high-entropy tokens and verifiable SHA-256 hex hashes', async () => {
    const a = await generateSubscriberToken();
    const b = await generateSubscriberToken();

    expect(a.token).not.toBe(b.token);
    expect(isValidSubscriberTokenFormat(a.token)).toBe(true);
    expect(a.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(a.tokenHash).not.toBe(a.token);
    expect(await hashSubscriberToken(a.token)).toBe(a.tokenHash);
    expect(await hashSubscriberToken('short')).toBeNull();
  });

  it('renders ConfirmAlert and WeeklyDigest emails cleanly without inline secrets', () => {
    const confirm = renderConfirmAlertEmail({
      confirmUrl: 'https://rws.workers.dev/confirm?token=abc_123',
      unsubscribeUrl: 'https://rws.workers.dev/unsubscribe?token=abc_123',
      siteUrl: 'https://rws.workers.dev',
      interests: ['work_type:full_time', 'country:IN'],
      consentVersion: '2026-12-v1',
    });

    expect(confirm.subject).toContain('Confirm');
    expect(confirm.html).toContain('https://rws.workers.dev/confirm?token=abc_123');
    expect(confirm.html).toContain('2026-12-v1');
    expect(confirm.text).toContain('https://rws.workers.dev/unsubscribe?token=abc_123');

    const roles = [
      jobPublicToDigestRole(
        makeSampleJob({
          id: '10000000-0000-4000-8000-000000000001',
          slug: 'staff-rust-eng',
          title: 'Staff Rust & <WebAssembly> Engineer',
        }),
        'https://rws.workers.dev',
      ),
    ];

    const digest = renderWeeklyDigestEmail({
      subject: 'RWS Weekly Shortlist (2026-12-07)',
      weekStart: '2026-12-07',
      intro: 'Hand-vetted roles for this week.',
      roles,
      siteUrl: 'https://rws.workers.dev',
    });

    expect(digest.html).toContain('&lt;WebAssembly&gt;');
    expect(digest.html).toContain('{{{RESEND_UNSUBSCRIBE_URL}}}');
    expect(digest.html).toContain(
      'https://rws.workers.dev/go/10000000-0000-4000-8000-000000000001?ch=email',
    );
    expect(digest.text).toContain('Staff Rust & <WebAssembly> Engineer');
  });

  it('picks diverse work types prioritizing stated pay and builds <=4000-char channel posts', () => {
    const candidates: DigestCandidateJob[] = [
      makeSampleJob({
        id: '10000000-0000-4000-8000-000000000001',
        slug: 'ft-no-pay',
        title: 'Full-time No Pay',
        workType: 'full_time',
        payMin: null,
        payMax: null,
        currency: null,
        payPeriod: null,
      }),
      makeSampleJob({
        id: '10000000-0000-4000-8000-000000000002',
        slug: 'ft-with-pay',
        title: 'Full-time With Pay',
        workType: 'full_time',
      }),
      makeSampleJob({
        id: '10000000-0000-4000-8000-000000000003',
        slug: 'pt-with-pay',
        title: 'Part-time With Pay',
        workType: 'part_time',
        payMin: 45,
        payMax: 60,
        payPeriod: 'hour',
      }),
      makeSampleJob({
        id: '10000000-0000-4000-8000-000000000004',
        slug: 'ai-eval',
        title: 'AI Evaluator',
        workType: 'ai_training',
        payMin: 35,
        payMax: 50,
        payPeriod: 'hour',
      }),
    ];

    const picked = pickWeeklyDigestRoles(candidates, 3);
    expect(picked.map((r) => r.slug)).toEqual(['ft-with-pay', 'pt-with-pay', 'ai-eval']);

    const items = picked.map((p) => jobPublicToDigestRole(p, 'https://rws.workers.dev'));
    const tg = formatTelegramChannelDraft(items, 'https://rws.workers.dev', '2026-12-11');
    const wa = formatWhatsAppChannelDraft(items, 'https://rws.workers.dev', '2026-12-11');

    expect(tg.length).toBeLessThanOrEqual(4000);
    expect(wa.length).toBeLessThanOrEqual(4000);
    expect(tg).toContain('?ch=telegram');
    expect(wa).toContain('?ch=whatsapp');
    expect(getIsoWeekStartUtc(new Date('2026-12-11T12:00:00Z'))).toBe('2026-12-07');
  });
});

describe('Preview subscribe, rate limit, confirm, unsubscribe & resubscribe invariants', () => {
  beforeEach(() => {
    resetPreviewAlertsState();
  });

  it('enforces 5/hr rate limit and requires re-confirmation when unsubscribed user resubscribes', async () => {
    const env = {
      WORKER_ENV: 'preview',
      ACCESS_MODE: 'preview-mock',
      DISABLE_OUTBOUND_SENDS: 'true',
      HASH_SECRET: 'test-alerts-secret-value-at-least-16',
    };

    const first = await subscribeForAlerts({
      email: 'Alice@Example.com',
      interests: ['work_type:full_time'],
      ip: '203.0.113.10',
      siteOrigin: 'https://rws.workers.dev',
      overrideEnv: env,
    });
    expect(first).toEqual({ ok: true, message: 'Check your inbox' });

    const sub = previewGetSubscriberByEmail('alice@example.com');
    expect(sub?.status).toBe('pending');

    // Confirm fails with bogus token, succeeds with real token captured via service
    const badConfirm = await confirmAlertToken({
      rawToken: 'invalid_token_123456789012345678901234',
      ip: '203.0.113.10',
      overrideEnv: env,
    });
    expect(badConfirm.ok).toBe(false);

    // 4 more subscribe calls from same IP succeed (total 5), 6th hits 429 rate limit
    for (let i = 0; i < 4; i += 1) {
      const r = await subscribeForAlerts({
        email: `user${i}@example.com`,
        interests: [],
        ip: '203.0.113.10',
        siteOrigin: 'https://rws.workers.dev',
        overrideEnv: env,
      });
      expect(r.ok).toBe(true);
    }

    const sixth = await subscribeForAlerts({
      email: 'user5@example.com',
      interests: [],
      ip: '203.0.113.10',
      siteOrigin: 'https://rws.workers.dev',
      overrideEnv: env,
    });
    expect(sixth.ok).toBe(false);
    expect(sixth.rateLimited).toBe(true);

    // Unsubscribe + resubscribe via preview-store on a clean IP
    const { listPreviewOutboxEmails } = await import('../../src/lib/alerts/preview-alerts');
    const outbox = listPreviewOutboxEmails();
    const aliceMail = outbox.find((m) => m.to === 'alice@example.com');
    expect(aliceMail).toBeDefined();

    const okConfirm = await confirmAlertToken({
      rawToken: aliceMail!.confirmToken,
      ip: '203.0.113.11',
      overrideEnv: env,
    });
    expect(okConfirm.ok).toBe(true);
    expect(previewGetSubscriberByEmail('alice@example.com')?.status).toBe('confirmed');

    const okUnsub = await unsubscribeAlertToken({
      rawToken: aliceMail!.confirmToken,
      ip: '203.0.113.11',
      overrideEnv: env,
    });
    expect(okUnsub.ok).toBe(true);
    expect(previewGetSubscriberByEmail('alice@example.com')?.status).toBe('unsubscribed');

    await subscribeForAlerts({
      email: 'alice@example.com',
      interests: ['work_type:freelance'],
      ip: '203.0.113.12',
      siteOrigin: 'https://rws.workers.dev',
      overrideEnv: env,
    });
    expect(previewGetSubscriberByEmail('alice@example.com')?.status).toBe('pending');
  });
});

describe('PGlite SQL subscribe, digest:build, and digest:send safety + idempotency', () => {
  let pg: PGlite;

  beforeAll(async () => {
    const setup = await createMigratedTestDb();
    pg = setup.pg;

    const co = await pg.query<{ id: string }>(
      `INSERT INTO public.companies (name, slug, domain, verification_tier)
       VALUES ('Digest Co', 'digest-co', 'digest.example', 'A') RETURNING id`,
    );
    const src = await pg.query<{ id: string }>(
      `INSERT INTO public.sources (name, kind, license_mode, trust, allow_listed, enabled)
       VALUES ('Digest Source', 'manual', 'manual', 5, true, true) RETURNING id`,
    );
    const cat = await pg.query<{ id: string }>(
      `SELECT id FROM public.categories WHERE slug = 'software-engineering' LIMIT 1`,
    );

    await pg.query(
      `INSERT INTO public.jobs (
         company_id, source_id, category_id, title, slug, summary, work_type,
         location_policy, allowed_countries, pay_min, pay_max, currency, pay_period,
         apply_url, source_url, link_status, status, posted_at, approved_at, approved_by
       ) VALUES
       ($1, $2, $3, 'Remote Systems Engineer', 'remote-systems-eng', 'Build reliable worker services.',
        'full_time', 'anywhere', '{}', 140000, 175000, 'USD', 'year',
        'https://digest.example/apply/1', 'https://digest.example/jobs/1', 'live', 'approved', now(), now(), 'manzar'),
       ($1, $2, $3, 'Part-Time Docs Architect', 'pt-docs-arch', 'Write crystal-clear API docs.',
        'part_time', 'countries', ARRAY['IN','GB'], 55, 70, 'USD', 'hour',
        'https://digest.example/apply/2', 'https://digest.example/jobs/2', 'live', 'approved', now(), now(), 'manzar')`,
      [co.rows[0]!.id, src.rows[0]!.id, cat.rows[0]!.id],
    );
  });

  afterAll(async () => {
    await pg.close();
  });

  it('runs subscribe->confirm->unsub->resubscribe SQL functions and enforces 5/hr rate limit', async () => {
    const tok1 = await generateSubscriberToken();
    await pg.query(`SELECT public.subscribe($1, $2, $3, $4)`, [
      'sql-user@example.com',
      ['work_type:full_time'],
      '2026-12-v1',
      tok1.tokenHash,
    ]);

    const c1 = await pg.query<{ ok: boolean }>(`SELECT public.confirm_subscription($1) AS ok`, [
      tok1.tokenHash,
    ]);
    expect(c1.rows[0]?.ok).toBe(true);

    const u1 = await pg.query<{ ok: boolean }>(`SELECT public.unsubscribe($1) AS ok`, [
      tok1.tokenHash,
    ]);
    expect(u1.rows[0]?.ok).toBe(true);

    // Resubscribe must set status back to pending requiring fresh confirm
    const tok2 = await generateSubscriberToken();
    await pg.query(`SELECT public.subscribe($1, $2, $3, $4)`, [
      'sql-user@example.com',
      ['work_type:freelance'],
      '2026-12-v1',
      tok2.tokenHash,
    ]);
    const subState = await pg.query<{ status: string }>(
      `SELECT status FROM public.subscribers WHERE lower(email) = 'sql-user@example.com'`,
    );
    expect(subState.rows[0]?.status).toBe('pending');

    // Confirm with tok2 so this subscriber is active for digest:send test below
    const c2 = await pg.query<{ ok: boolean }>(`SELECT public.confirm_subscription($1) AS ok`, [
      tok2.tokenHash,
    ]);
    expect(c2.rows[0]?.ok).toBe(true);

    const rateKeyHash = 'a'.repeat(64);
    for (let i = 1; i <= 5; i += 1) {
      const hit = await pg.query<{ allowed: boolean }>(
        `SELECT public.rate_limit_hit('subscribe', $1, 3600, 5) AS allowed`,
        [rateKeyHash],
      );
      expect(hit.rows[0]?.allowed).toBe(true);
    }
    const sixth = await pg.query<{ allowed: boolean }>(
      `SELECT public.rate_limit_hit('subscribe', $1, 3600, 5) AS allowed`,
      [rateKeyHash],
    );
    expect(sixth.rows[0]?.allowed).toBe(false);
  });

  it('builds drafts idempotently, blocks sending drafts, respects dry-run, and is idempotent on live send', async () => {
    const exec = makePgliteExecutor(pg);

    // 1. Build drafts (first run creates 1 issue + 2 channel drafts; second run creates 0 duplicates)
    const build1 = await runDigestBuild(exec, {
      weekStart: '2026-12-07',
      dateLabel: '2026-12-11',
      siteOrigin: 'https://rws.workers.dev',
    });
    expect(build1.rolesIncluded).toBe(2);
    expect(build1.digestIssueCreated).toBe(true);
    expect(build1.telegramDraftCreated).toBe(true);
    expect(build1.whatsappDraftCreated).toBe(true);

    const build2 = await runDigestBuild(exec, {
      weekStart: '2026-12-07',
      dateLabel: '2026-12-11',
      siteOrigin: 'https://rws.workers.dev',
    });
    expect(build2.digestIssueCreated).toBe(false);
    expect(build2.telegramDraftCreated).toBe(false);
    expect(build2.whatsappDraftCreated).toBe(false);

    // 2. While still in draft, send MUST skip even if disableOutboundSends = false
    const calls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      calls.push(url);
      if (url.includes('/audiences/')) {
        return new Response(JSON.stringify({ id: 'cnt_123' }), { status: 200 });
      }
      if (url.endsWith('/broadcasts')) {
        return new Response(JSON.stringify({ id: 'brd_456' }), { status: 200 });
      }
      if (url.includes('/broadcasts/brd_456/send')) {
        return new Response(JSON.stringify({ id: 'brd_456' }), { status: 200 });
      }
      if (url.includes('api.telegram.org')) {
        return new Response(JSON.stringify({ ok: true, result: { message_id: 777 } }), {
          status: 200,
        });
      }
      return new Response('unexpected', { status: 500 });
    };

    const sendDrafts = await runDigestSend(exec, {
      disableOutboundSends: false,
      resendBroadcastKey: 're_test_key',
      resendAudienceId: 'aud_123',
      telegramBotToken: 'tg_test_token',
      telegramChatId: '@rws_test',
      fetchImpl: mockFetch,
    });
    expect(sendDrafts.digestsSkippedUnapproved).toBe(1);
    expect(sendDrafts.digestsSent).toBe(0);
    expect(sendDrafts.telegramPosted).toBe(0);
    expect(calls).toHaveLength(0);

    // 3. Approve issue + telegram + whatsapp (whatsapp must STILL never auto-send)
    await pg.query(
      `UPDATE public.digest_issues
       SET status = 'approved', approved_by = 'manzar', approved_at = now()
       WHERE week_start = '2026-12-07'`,
    );
    await pg.query(
      `UPDATE public.channel_posts
       SET status = 'approved', approved_by = 'manzar', approved_at = now()`,
    );

    // 4. Dry-run when disableOutboundSends = true must make 0 HTTP calls & leave approved status intact
    const drySummary = await runDigestSend(exec, {
      disableOutboundSends: true,
      resendBroadcastKey: 're_test_key',
      resendAudienceId: 'aud_123',
      telegramBotToken: 'tg_test_token',
      telegramChatId: '@rws_test',
      fetchImpl: mockFetch,
    });
    expect(drySummary.dryRun).toBe(true);
    expect(drySummary.digestsChecked).toBe(1);
    expect(drySummary.digestsSent).toBe(0);
    expect(drySummary.telegramChecked).toBe(1);
    expect(drySummary.telegramPosted).toBe(0);
    expect(drySummary.whatsappSkippedManualOnly).toBe(1);
    expect(calls).toHaveLength(0);

    // 5. Live send under rws_worker_login role succeeds and syncs contact + sends broadcast + posts Telegram
    await pg.exec('BEGIN; SET LOCAL ROLE rws_worker_login;');
    let liveSummary;
    try {
      liveSummary = await runDigestSend(exec, {
        disableOutboundSends: false,
        resendBroadcastKey: 're_test_key',
        resendAudienceId: 'aud_123',
        telegramBotToken: 'tg_test_token',
        telegramChatId: '@rws_test',
        fetchImpl: mockFetch,
      });
    } finally {
      await pg.exec('COMMIT');
    }

    expect(liveSummary.digestsSent).toBe(1);
    expect(liveSummary.contactsSynced).toBe(1);
    expect(liveSummary.telegramPosted).toBe(1);
    expect(liveSummary.whatsappSkippedManualOnly).toBe(1);
    expect(calls.length).toBe(4);

    // 6. Second run is strictly idempotent (0 sends, 0 HTTP calls)
    calls.length = 0;
    const secondRun = await runDigestSend(exec, {
      disableOutboundSends: false,
      resendBroadcastKey: 're_test_key',
      resendAudienceId: 'aud_123',
      telegramBotToken: 'tg_test_token',
      telegramChatId: '@rws_test',
      fetchImpl: mockFetch,
    });
    expect(secondRun.digestsSent).toBe(0);
    expect(secondRun.telegramPosted).toBe(0);
    expect(calls).toHaveLength(0);
  });
});
