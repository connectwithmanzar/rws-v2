import type { AdminSqlExecutor } from './admin';
import { AppError, mapDbError } from '../lib/errors';
import { WORK_TYPE_LABELS, formatLocationRule, formatPayDisplay } from '../lib/jobs/filters';
import type {
  AdminChannelPost,
  AdminDigestIssue,
  ChannelDraftUpdateInput,
  DigestRoleItem,
  DigestUpdateInput,
} from '../schemas/alerts';
import type { LocationPolicy, PayPeriod, WorkType } from '../schemas/jobs';

export async function listAdminDigestIssues(
  exec: AdminSqlExecutor,
  siteOrigin: string,
): Promise<AdminDigestIssue[]> {
  try {
    const res = await exec.query<{
      id: string;
      week_start: string;
      status: AdminDigestIssue['status'];
      subject: string;
      intro: string | null;
      job_ids: string[] | null;
      approved_by: string | null;
      approved_at: string | null;
      sent_at: string | null;
      provider_broadcast_id: string | null;
      created_at: string;
    }>(
      `SELECT id, week_start::text AS week_start, status, subject, intro, job_ids,
              approved_by, approved_at, sent_at, provider_broadcast_id, created_at
       FROM public.digest_issues
       ORDER BY week_start DESC, created_at DESC
       LIMIT 20`,
    );

    const allIds = Array.from(new Set(res.rows.flatMap((r) => r.job_ids ?? [])));
    const roleMap = new Map<string, DigestRoleItem>();

    if (allIds.length > 0) {
      const jobsRes = await exec.query<{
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
      }>(
        `SELECT j.id, j.slug, j.title, j.summary, j.work_type, j.location_policy,
                j.allowed_countries, j.allowed_regions, j.pay_min, j.pay_max,
                j.currency, j.pay_period, c.name AS company_name
         FROM public.jobs j
         JOIN public.companies c ON c.id = j.company_id
         WHERE j.id = ANY($1::uuid[])`,
        [allIds],
      );

      const baseOrigin = siteOrigin.replace(/\/+$/, '');
      for (const jr of jobsRes.rows) {
        const payMin = jr.pay_min !== null ? Number(jr.pay_min) : null;
        const payMax = jr.pay_max !== null ? Number(jr.pay_max) : null;
        const payDisplay = formatPayDisplay({
          payMin,
          payMax,
          currency: jr.currency,
          payPeriod: jr.pay_period,
        });
        const locationLabel = formatLocationRule({
          locationPolicy: jr.location_policy,
          allowedCountries: jr.allowed_countries ?? [],
          allowedRegions: jr.allowed_regions ?? [],
        });

        roleMap.set(jr.id, {
          id: jr.id,
          slug: jr.slug,
          title: jr.title,
          companyName: jr.company_name,
          workTypeLabel: WORK_TYPE_LABELS[jr.work_type],
          locationLabel,
          payLabel: payDisplay.text,
          summary:
            jr.summary && jr.summary.trim().length > 0
              ? jr.summary.trim()
              : `${WORK_TYPE_LABELS[jr.work_type]} remote role at ${jr.company_name}.`,
          roleUrl: `${baseOrigin}/jobs/${jr.slug}`,
          applyRedirectUrl: `${baseOrigin}/go/${jr.id}?ch=email`,
        });
      }
    }

    return res.rows.map((row) => {
      const ids = row.job_ids ?? [];
      const roles = ids.map((id) => roleMap.get(id)).filter((r): r is DigestRoleItem => Boolean(r));
      return {
        id: String(row.id),
        weekStart: String(row.week_start).slice(0, 10),
        status: row.status,
        subject: String(row.subject),
        intro: row.intro ?? null,
        jobIds: ids,
        approvedBy: row.approved_by ?? null,
        approvedAt: row.approved_at ? String(row.approved_at) : null,
        sentAt: row.sent_at ? String(row.sent_at) : null,
        providerBroadcastId: row.provider_broadcast_id ?? null,
        createdAt: String(row.created_at),
        roles,
      };
    });
  } catch (err) {
    throw mapDbError(err);
  }
}

export async function updateDigestIssueTx(
  exec: AdminSqlExecutor,
  actor: string,
  input: DigestUpdateInput,
  requestId?: string,
): Promise<void> {
  try {
    await exec.transaction(async (tx) => {
      const currentRes = await tx.query<{
        id: string;
        status: AdminDigestIssue['status'];
        subject: string;
        intro: string | null;
        approved_by: string | null;
        approved_at: string | null;
      }>(
        `SELECT id, status, subject, intro, approved_by, approved_at
         FROM public.digest_issues
         WHERE id = $1::uuid
         FOR UPDATE`,
        [input.issueId],
      );

      const current = currentRes.rows[0];
      if (!current) {
        throw new AppError('NOT_FOUND', 'Digest issue not found.');
      }
      if (current.status === 'sent') {
        throw new AppError('CONFLICT', 'Sent digest issues cannot be edited.');
      }

      const nextSubject = input.subject ?? current.subject;
      const nextIntro = input.intro !== undefined ? input.intro : current.intro;
      let nextStatus = current.status;
      let nextApprovedBy = current.approved_by;
      let nextApprovedAt = current.approved_at;

      switch (input.action) {
        case 'save':
          break;
        case 'approve':
          nextStatus = 'approved';
          nextApprovedBy = actor;
          nextApprovedAt = new Date().toISOString();
          break;
        case 'cancel':
          nextStatus = 'cancelled';
          break;
        default: {
          const _exhaustive: never = input.action;
          throw new AppError('INVALID_INPUT', `Unsupported action: ${String(_exhaustive)}`);
        }
      }

      await tx.query(
        `UPDATE public.digest_issues
         SET subject = $2::text,
             intro = $3::text,
             status = $4::text,
             approved_by = $5::text,
             approved_at = $6::timestamptz
         WHERE id = $1::uuid`,
        [input.issueId, nextSubject, nextIntro, nextStatus, nextApprovedBy, nextApprovedAt],
      );

      await tx.query(
        `INSERT INTO public.admin_audit (actor, action, entity_type, entity_id, before, after, request_id)
         VALUES ($1::text, $2::text, 'digest_issue', $3::text, $4::jsonb, $5::jsonb, $6::text)`,
        [
          actor,
          `digest_${input.action}`,
          input.issueId,
          JSON.stringify({ status: current.status, subject: current.subject }),
          JSON.stringify({ status: nextStatus, subject: nextSubject }),
          requestId ?? null,
        ],
      );
    });
  } catch (err) {
    throw mapDbError(err);
  }
}

export async function listAdminChannelPosts(exec: AdminSqlExecutor): Promise<AdminChannelPost[]> {
  try {
    const res = await exec.query<{
      id: string;
      channel: AdminChannelPost['channel'];
      status: AdminChannelPost['status'];
      body: string;
      job_ids: string[] | null;
      approved_by: string | null;
      approved_at: string | null;
      posted_at: string | null;
      external_message_id: string | null;
      created_at: string;
    }>(
      `SELECT id, channel, status, body, job_ids, approved_by, approved_at, posted_at,
              external_message_id, created_at
       FROM public.channel_posts
       ORDER BY created_at DESC
       LIMIT 40`,
    );

    return res.rows.map((row) => ({
      id: String(row.id),
      channel: row.channel,
      status: row.status,
      body: String(row.body),
      jobIds: row.job_ids ?? [],
      approvedBy: row.approved_by ?? null,
      approvedAt: row.approved_at ? String(row.approved_at) : null,
      postedAt: row.posted_at ? String(row.posted_at) : null,
      externalMessageId: row.external_message_id ?? null,
      createdAt: String(row.created_at),
    }));
  } catch (err) {
    throw mapDbError(err);
  }
}

export async function updateChannelPostTx(
  exec: AdminSqlExecutor,
  actor: string,
  input: ChannelDraftUpdateInput,
  requestId?: string,
): Promise<void> {
  try {
    await exec.transaction(async (tx) => {
      const currentRes = await tx.query<{
        id: string;
        channel: AdminChannelPost['channel'];
        status: AdminChannelPost['status'];
        body: string;
        approved_by: string | null;
        approved_at: string | null;
        posted_at: string | null;
      }>(
        `SELECT id, channel, status, body, approved_by, approved_at, posted_at
         FROM public.channel_posts
         WHERE id = $1::uuid
         FOR UPDATE`,
        [input.postId],
      );

      const current = currentRes.rows[0];
      if (!current) {
        throw new AppError('NOT_FOUND', 'Channel post draft not found.');
      }
      if (current.status === 'posted') {
        throw new AppError('CONFLICT', 'Posted messages cannot be edited.');
      }

      const nextBody = input.body ?? current.body;
      let nextStatus: AdminChannelPost['status'] = current.status;
      let nextApprovedBy = current.approved_by;
      let nextApprovedAt = current.approved_at;
      let nextPostedAt = current.posted_at;

      switch (input.action) {
        case 'save':
          break;
        case 'approve':
          nextStatus = 'approved';
          nextApprovedBy = actor;
          nextApprovedAt = new Date().toISOString();
          break;
        case 'mark_posted':
          nextStatus = 'posted';
          nextApprovedBy = nextApprovedBy ?? actor;
          nextApprovedAt = nextApprovedAt ?? new Date().toISOString();
          nextPostedAt = new Date().toISOString();
          break;
        case 'mark_copied':
          nextStatus = 'copied';
          nextApprovedBy = nextApprovedBy ?? actor;
          nextApprovedAt = nextApprovedAt ?? new Date().toISOString();
          break;
        case 'cancel':
          nextStatus = 'cancelled';
          break;
        default: {
          const _exhaustive: never = input.action;
          throw new AppError('INVALID_INPUT', `Unsupported action: ${String(_exhaustive)}`);
        }
      }

      await tx.query(
        `UPDATE public.channel_posts
         SET body = $2::text,
             status = $3::text,
             approved_by = $4::text,
             approved_at = $5::timestamptz,
             posted_at = $6::timestamptz
         WHERE id = $1::uuid`,
        [input.postId, nextBody, nextStatus, nextApprovedBy, nextApprovedAt, nextPostedAt],
      );

      await tx.query(
        `INSERT INTO public.admin_audit (actor, action, entity_type, entity_id, before, after, request_id)
         VALUES ($1::text, $2::text, 'channel_post', $3::text, $4::jsonb, $5::jsonb, $6::text)`,
        [
          actor,
          `channel_${input.action}`,
          input.postId,
          JSON.stringify({ channel: current.channel, status: current.status }),
          JSON.stringify({ channel: current.channel, status: nextStatus }),
          requestId ?? null,
        ],
      );
    });
  } catch (err) {
    throw mapDbError(err);
  }
}
