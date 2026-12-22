import { pathToFileURL } from 'node:url';
import { renderWeeklyDigestEmail } from '../../emails/WeeklyDigest';
import { validateActionsEnv, type RawEnvMap } from '../../src/env';
import { WORK_TYPE_LABELS, formatLocationRule, formatPayDisplay } from '../../src/lib/jobs/filters';
import type { DigestRoleItem } from '../../src/schemas/alerts';
import type { LocationPolicy, PayPeriod, WorkType } from '../../src/schemas/jobs';
import type { WorkerSqlExecutor } from '../ingest/normalise';
import { workerDb } from '../lib/workerDb';

export interface DigestSendOptions {
  siteOrigin?: string;
  disableOutboundSends?: boolean;
  resendBroadcastKey?: string;
  resendAudienceId?: string;
  emailFrom?: string;
  telegramBotToken?: string;
  telegramChatId?: string;
  fetchImpl?: typeof fetch;
}

export interface DigestSendSummary {
  dryRun: boolean;
  digestsChecked: number;
  digestsSent: number;
  digestsSkippedUnapproved: number;
  contactsSynced: number;
  contactsUnsubscribed: number;
  telegramChecked: number;
  telegramPosted: number;
  whatsappSkippedManualOnly: number;
}

interface ApprovedDigestRow extends Record<string, unknown> {
  id: string;
  week_start: string;
  status: string;
  subject: string;
  intro: string | null;
  job_ids: string[] | null;
  approved_by: string | null;
  sent_at: string | null;
}

interface ApprovedChannelRow extends Record<string, unknown> {
  id: string;
  channel: 'telegram' | 'whatsapp';
  status: string;
  body: string;
  approved_by: string | null;
  posted_at: string | null;
}

interface DigestJobDetailRow extends Record<string, unknown> {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  work_type: WorkType;
  location_policy: LocationPolicy;
  allowed_countries: string[] | null;
  allowed_regions: string[] | null;
  pay_min: string | number | null;
  pay_max: string | number | null;
  currency: string | null;
  pay_period: PayPeriod | null;
  company_name: string;
}

async function hydrateDigestRoles(
  exec: WorkerSqlExecutor,
  jobIds: readonly string[],
  siteOrigin: string,
): Promise<DigestRoleItem[]> {
  if (jobIds.length === 0) return [];
  const res = await exec.query<DigestJobDetailRow>(
    `SELECT j.id, j.slug, j.title, j.summary, j.work_type, j.location_policy,
            j.allowed_countries, j.allowed_regions, j.pay_min, j.pay_max,
            j.currency, j.pay_period, c.name AS company_name
     FROM public.jobs j
     JOIN public.companies c ON c.id = j.company_id
     WHERE j.id = ANY($1::uuid[])
       AND j.status = 'approved'
       AND j.deleted_at IS NULL`,
    [jobIds],
  );

  const byId = new Map<string, DigestRoleItem>();
  const baseOrigin = siteOrigin.replace(/\/+$/, '');
  for (const row of res.rows) {
    const payMin = row.pay_min !== null ? Number(row.pay_min) : null;
    const payMax = row.pay_max !== null ? Number(row.pay_max) : null;
    byId.set(String(row.id), {
      id: String(row.id),
      slug: String(row.slug),
      title: String(row.title),
      companyName: String(row.company_name),
      workTypeLabel: WORK_TYPE_LABELS[row.work_type],
      locationLabel: formatLocationRule({
        locationPolicy: row.location_policy,
        allowedCountries: row.allowed_countries ?? [],
        allowedRegions: row.allowed_regions ?? [],
      }),
      payLabel: formatPayDisplay({
        payMin,
        payMax,
        currency: row.currency,
        payPeriod: row.pay_period,
      }).text,
      summary:
        row.summary && row.summary.trim().length > 0
          ? row.summary.trim()
          : `${WORK_TYPE_LABELS[row.work_type]} remote role at ${row.company_name}.`,
      roleUrl: `${baseOrigin}/jobs/${row.slug}`,
      applyRedirectUrl: `${baseOrigin}/go/${row.id}?ch=email`,
    });
  }

  return jobIds.map((id) => byId.get(id)).filter((r): r is DigestRoleItem => Boolean(r));
}

async function syncAudienceContacts(
  exec: WorkerSqlExecutor,
  apiKey: string,
  audienceId: string,
  fetcher: typeof fetch,
): Promise<{ synced: number; unsubscribed: number }> {
  let synced = 0;
  let unsubscribed = 0;

  // 1. Add newly confirmed subscribers missing provider_contact_id
  const pendingSync = await exec.query<{ id: string; email: string }>(
    `SELECT id, email
     FROM public.subscribers
     WHERE status = 'confirmed'
       AND deleted_at IS NULL
       AND provider_contact_id IS NULL
     ORDER BY confirmed_at ASC NULLS LAST
     LIMIT 200`,
  );

  for (const sub of pendingSync.rows) {
    const res = await fetcher(
      `https://api.resend.com/audiences/${encodeURIComponent(audienceId)}/contacts`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `contact-add:${sub.id}`,
        },
        body: JSON.stringify({
          email: sub.email,
          unsubscribed: false,
        }),
      },
    );
    if (res.ok) {
      const json = (await res.json()) as { id?: string };
      if (json.id) {
        await exec.query(
          `UPDATE public.subscribers SET provider_contact_id = $2::text WHERE id = $1::uuid`,
          [sub.id, json.id],
        );
        synced += 1;
      }
    }
  }

  // 2. Reflect unsubscribed state in Resend Audience without deleting audit trail
  const unsubSync = await exec.query<{ id: string; provider_contact_id: string }>(
    `SELECT id, provider_contact_id
     FROM public.subscribers
     WHERE status = 'unsubscribed'
       AND provider_contact_id IS NOT NULL
     LIMIT 200`,
  );

  for (const sub of unsubSync.rows) {
    const res = await fetcher(
      `https://api.resend.com/audiences/${encodeURIComponent(audienceId)}/contacts/${encodeURIComponent(sub.provider_contact_id)}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ unsubscribed: true }),
      },
    );
    if (res.ok) {
      unsubscribed += 1;
    }
  }

  return { synced, unsubscribed };
}

export async function runDigestSend(
  exec: WorkerSqlExecutor,
  options: DigestSendOptions = {},
): Promise<DigestSendSummary> {
  const dryRun = options.disableOutboundSends ?? true;
  const siteOrigin = (options.siteOrigin ?? 'https://rws.workers.dev').replace(/\/+$/, '');
  const fetcher = options.fetchImpl ?? fetch;
  const emailFrom = options.emailFrom?.trim() || 'Remote Work Syndicate <onboarding@resend.dev>';

  const summary: DigestSendSummary = {
    dryRun,
    digestsChecked: 0,
    digestsSent: 0,
    digestsSkippedUnapproved: 0,
    contactsSynced: 0,
    contactsUnsubscribed: 0,
    telegramChecked: 0,
    telegramPosted: 0,
    whatsappSkippedManualOnly: 0,
  };

  // Count draft issues purely for logging visibility; never send unapproved or null approved_by
  const unapprovedCountRes = await exec.query<{ cnt: string | number }>(
    `SELECT count(*) AS cnt
     FROM public.digest_issues
     WHERE status = 'draft' OR (status = 'approved' AND approved_by IS NULL)`,
  );
  summary.digestsSkippedUnapproved = Number(unapprovedCountRes.rows[0]?.cnt ?? 0);

  const approvedDigestsRes = await exec.query<ApprovedDigestRow>(
    `SELECT id, week_start::text AS week_start, status, subject, intro, job_ids, approved_by, sent_at
     FROM public.digest_issues
     WHERE status = 'approved'
       AND approved_by IS NOT NULL
       AND sent_at IS NULL
     ORDER BY week_start ASC`,
  );
  summary.digestsChecked = approvedDigestsRes.rows.length;

  for (const issue of approvedDigestsRes.rows) {
    const roles = await hydrateDigestRoles(exec, issue.job_ids ?? [], siteOrigin);
    if (roles.length === 0) continue;

    const rendered = renderWeeklyDigestEmail({
      subject: String(issue.subject),
      weekStart: String(issue.week_start).slice(0, 10),
      intro: issue.intro ?? '',
      roles,
      siteUrl: siteOrigin,
      unsubscribeUrl: '{{{RESEND_UNSUBSCRIBE_URL}}}',
    });

    if (dryRun) {
      console.info(
        JSON.stringify({
          event: 'digest_broadcast_dry_run',
          issueId: issue.id,
          weekStart: issue.week_start,
          roleCount: roles.length,
        }),
      );
      continue;
    }

    const apiKey = options.resendBroadcastKey?.trim();
    const audienceId = options.resendAudienceId?.trim();
    if (!apiKey || !audienceId) {
      console.warn(
        JSON.stringify({
          event: 'digest_broadcast_skipped_missing_resend_config',
          issueId: issue.id,
        }),
      );
      continue;
    }

    const syncCounts = await syncAudienceContacts(exec, apiKey, audienceId, fetcher);
    summary.contactsSynced += syncCounts.synced;
    summary.contactsUnsubscribed += syncCounts.unsubscribed;

    const createRes = await fetcher('https://api.resend.com/broadcasts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `digest-create:${issue.week_start}`,
      },
      body: JSON.stringify({
        audience_id: audienceId,
        from: emailFrom,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      }),
    });

    if (!createRes.ok) {
      console.warn(
        JSON.stringify({
          event: 'digest_broadcast_create_failed',
          issueId: issue.id,
          status: createRes.status,
        }),
      );
      continue;
    }

    const created = (await createRes.json()) as { id?: string };
    if (!created.id) continue;

    const sendRes = await fetcher(
      `https://api.resend.com/broadcasts/${encodeURIComponent(created.id)}/send`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `digest-send:${issue.week_start}`,
        },
        body: JSON.stringify({}),
      },
    );

    if (!sendRes.ok) {
      console.warn(
        JSON.stringify({
          event: 'digest_broadcast_send_failed',
          issueId: issue.id,
          status: sendRes.status,
        }),
      );
      continue;
    }

    const marked = await exec.query<{ id: string }>(
      `UPDATE public.digest_issues
       SET status = 'sent',
           sent_at = now(),
           provider_broadcast_id = $2::text
       WHERE id = $1::uuid
         AND status = 'approved'
         AND sent_at IS NULL
       RETURNING id`,
      [issue.id, created.id],
    );

    if (marked.rows.length > 0) {
      summary.digestsSent += 1;
    }
  }

  // Telegram: only send approved posts with approved_by NOT NULL and posted_at IS NULL.
  // WhatsApp is NEVER auto-posted (manual copy + mark posted only).
  const channelRes = await exec.query<ApprovedChannelRow>(
    `SELECT id, channel, status, body, approved_by, posted_at
     FROM public.channel_posts
     WHERE status = 'approved'
       AND approved_by IS NOT NULL
       AND posted_at IS NULL
     ORDER BY created_at ASC`,
  );

  for (const post of channelRes.rows) {
    if (post.channel === 'whatsapp') {
      summary.whatsappSkippedManualOnly += 1;
      continue;
    }

    summary.telegramChecked += 1;
    if (dryRun) {
      console.info(
        JSON.stringify({
          event: 'telegram_post_dry_run',
          postId: post.id,
          chars: post.body.length,
        }),
      );
      continue;
    }

    const tgToken = options.telegramBotToken?.trim();
    const tgChatId = options.telegramChatId?.trim();
    if (!tgToken || !tgChatId) {
      console.warn(
        JSON.stringify({
          event: 'telegram_post_skipped_missing_config',
          postId: post.id,
        }),
      );
      continue;
    }

    const tgRes = await fetcher(
      `https://api.telegram.org/bot${encodeURIComponent(tgToken)}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: tgChatId,
          text: post.body,
          disable_web_page_preview: true,
        }),
      },
    );

    if (!tgRes.ok) {
      console.warn(
        JSON.stringify({
          event: 'telegram_post_failed',
          postId: post.id,
          status: tgRes.status,
        }),
      );
      continue;
    }

    const tgJson = (await tgRes.json()) as {
      ok?: boolean;
      result?: { message_id?: number | string };
    };
    if (!tgJson.ok) continue;

    const extId = tgJson.result?.message_id ? String(tgJson.result.message_id) : null;
    const marked = await exec.query<{ id: string }>(
      `UPDATE public.channel_posts
       SET status = 'posted',
           posted_at = now(),
           external_message_id = $2::text
       WHERE id = $1::uuid
         AND status = 'approved'
         AND posted_at IS NULL
       RETURNING id`,
      [post.id, extId],
    );
    if (marked.rows.length > 0) {
      summary.telegramPosted += 1;
    }
  }

  return summary;
}

function parseCliArgs(argv: readonly string[]): { target?: 'main' | 'preview' } {
  let target: 'main' | 'preview' | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--target') {
      const next = argv[i + 1];
      if (next === 'main' || next === 'preview') {
        target = next;
        i += 1;
      }
    }
  }
  return { target };
}

async function main(): Promise<void> {
  const args = parseCliArgs(process.argv.slice(2));
  const rawEnv = process.env as RawEnvMap;
  const env = validateActionsEnv(rawEnv);
  const handle = await workerDb({ env: rawEnv, target: args.target });

  try {
    const summary = await runDigestSend(handle.pool, {
      siteOrigin: typeof rawEnv.PUBLIC_SITE_URL === 'string' ? rawEnv.PUBLIC_SITE_URL : undefined,
      disableOutboundSends: env.DISABLE_OUTBOUND_SENDS !== 'false',
      resendBroadcastKey: env.RESEND_API_KEY_BROADCAST,
      resendAudienceId:
        typeof rawEnv.RESEND_AUDIENCE_ID === 'string' ? rawEnv.RESEND_AUDIENCE_ID : undefined,
      emailFrom: typeof rawEnv.EMAIL_FROM === 'string' ? rawEnv.EMAIL_FROM : undefined,
      telegramBotToken: env.TELEGRAM_BOT_TOKEN,
      telegramChatId:
        typeof rawEnv.TELEGRAM_CHAT_ID === 'string' ? rawEnv.TELEGRAM_CHAT_ID : undefined,
    });
    console.info(
      JSON.stringify({ event: 'digest_send_complete', target: handle.target, ...summary }),
    );
  } finally {
    await handle.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(JSON.stringify({ event: 'digest_send_failed', error: (err as Error).message }));
    process.exitCode = 1;
  });
}
