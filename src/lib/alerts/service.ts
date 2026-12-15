import { neonConfig, Pool } from '@neondatabase/serverless';
import { renderConfirmAlertEmail } from '../../../emails/ConfirmAlert';
import {
  listAdminChannelPosts,
  listAdminDigestIssues,
  updateChannelPostTx,
  updateDigestIssueTx,
} from '../../db/alerts';
import { createPoolAdminExecutor, type AdminSqlExecutor } from '../../db/admin';
import { publicDb } from '../../db/clients';
import {
  callConfirmSubscription,
  callRateLimitHit,
  callSubscribe,
  callUnsubscribe,
} from '../../db/public';
import { validateWorkerEnv, type RawEnvMap } from '../../env';
import type {
  AdminChannelPost,
  AdminDigestIssue,
  ChannelDraftUpdateInput,
  DigestUpdateInput,
} from '../../schemas/alerts';
import { AppError } from '../errors';
import { hmacSha256Hex } from '../hash';
import { shouldUsePreviewPublicFallback } from '../jobs/service';
import { getRuntimeEnv } from '../runtime-env';
import { generateSubscriberToken, hashSubscriberToken } from '../tokens';
import { resolveConsentTextVersion } from './consent';
import {
  checkPreviewRateLimit,
  listPreviewChannelPosts,
  listPreviewDigestIssues,
  listPreviewOutboxEmails,
  previewConfirmSubscriber,
  previewUnsubscribeSubscriber,
  previewUpdateChannelPost,
  previewUpdateDigestIssue,
  previewUpsertSubscriber,
  recordPreviewOutboxEmail,
  type PreviewOutboxEmail,
} from './preview-alerts';

function resolvePublicHashSecret(rawEnv: RawEnvMap): string {
  if (typeof rawEnv.HASH_SECRET === 'string' && rawEnv.HASH_SECRET.trim().length >= 16) {
    return rawEnv.HASH_SECRET.trim();
  }
  if (rawEnv.WORKER_ENV === 'preview') {
    // TODO(secret HASH_SECRET): preview fallback key when HASH_SECRET is absent in local/CI preview
    return 'preview-only-alerts-hash-secret-dev';
  }
  throw new AppError('SERVICE_UNAVAILABLE', 'Missing required hashing configuration.');
}

function shouldSendOutboundEmail(rawEnv: RawEnvMap): {
  live: boolean;
  reason?: string;
  apiKey?: string;
  from?: string;
} {
  if (String(rawEnv.DISABLE_OUTBOUND_SENDS ?? 'true') !== 'false') {
    return { live: false, reason: 'DISABLE_OUTBOUND_SENDS is true' };
  }
  const apiKey =
    typeof rawEnv.RESEND_API_KEY_SEND === 'string' ? rawEnv.RESEND_API_KEY_SEND.trim() : '';
  if (!apiKey) {
    return { live: false, reason: 'RESEND_API_KEY_SEND is not configured' };
  }
  const from =
    typeof rawEnv.EMAIL_FROM === 'string' && rawEnv.EMAIL_FROM.trim().length > 0
      ? rawEnv.EMAIL_FROM.trim()
      : 'Remote Work Syndicate <onboarding@resend.dev>';
  return { live: true, apiKey, from };
}

export interface SubscribeOutcome {
  ok: boolean;
  rateLimited?: boolean;
  message: string;
}

export async function subscribeForAlerts(params: {
  email: string;
  interests: string[];
  consentVersion?: string;
  ip: string;
  siteOrigin: string;
  overrideEnv?: RawEnvMap;
  fetchImpl?: typeof fetch;
}): Promise<SubscribeOutcome> {
  const rawEnv = getRuntimeEnv(params.overrideEnv);
  const usingPreview = shouldUsePreviewPublicFallback(rawEnv);
  const hashSecret = resolvePublicHashSecret(rawEnv);
  const rateKey = await hmacSha256Hex(hashSecret, `${params.ip}|subscribe`);
  const consentVersion = params.consentVersion?.trim() || resolveConsentTextVersion(rawEnv);

  if (usingPreview) {
    const allowed = checkPreviewRateLimit('subscribe', rateKey, 3600, 5);
    if (!allowed) {
      return {
        ok: false,
        rateLimited: true,
        message:
          'Too many alert signups from your connection right now. Please try again in an hour.',
      };
    }
  } else {
    const db = publicDb(rawEnv);
    const allowed = await callRateLimitHit(db, {
      bucket: 'subscribe',
      keyHash: rateKey,
      windowSeconds: 3600,
      maxHits: 5,
    });
    if (!allowed) {
      return {
        ok: false,
        rateLimited: true,
        message:
          'Too many alert signups from your connection right now. Please try again in an hour.',
      };
    }
  }

  const { token, tokenHash } = await generateSubscriberToken();

  if (usingPreview) {
    previewUpsertSubscriber({
      email: params.email,
      interests: params.interests,
      consentVersion,
      tokenHash,
    });
  } else {
    await callSubscribe(publicDb(rawEnv), {
      email: params.email,
      interests: params.interests,
      consentVersion,
      tokenHash,
    });
  }

  const baseOrigin = params.siteOrigin.replace(/\/+$/, '');
  const confirmUrl = `${baseOrigin}/confirm?token=${encodeURIComponent(token)}`;
  const unsubscribeUrl = `${baseOrigin}/unsubscribe?token=${encodeURIComponent(token)}`;

  const rendered = renderConfirmAlertEmail({
    confirmUrl,
    unsubscribeUrl,
    siteUrl: baseOrigin,
    interests: params.interests,
    consentVersion,
  });

  const sendMode = shouldSendOutboundEmail(rawEnv);
  if (sendMode.live && sendMode.apiKey && sendMode.from) {
    const fetcher = params.fetchImpl ?? fetch;
    const resendRes = await fetcher('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${sendMode.apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `confirm:${tokenHash}`,
      },
      body: JSON.stringify({
        from: sendMode.from,
        to: [params.email],
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        headers: {
          'List-Unsubscribe': `<${unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      }),
    });

    if (!resendRes.ok) {
      console.warn(
        JSON.stringify({
          event: 'resend_confirm_send_failed',
          status: resendRes.status,
        }),
      );
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        'Could not send confirmation email right now.',
        502,
      );
    }
  } else {
    console.info(
      JSON.stringify({
        event: 'resend_confirm_dry_run',
        reason: sendMode.reason ?? 'dry_run',
      }),
    );
    if (usingPreview) {
      recordPreviewOutboxEmail({
        to: params.email.trim().toLowerCase(),
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        confirmUrl,
        unsubscribeUrl,
        confirmToken: token,
      });
    }
  }

  // Always return neutral response regardless of whether address already existed
  return {
    ok: true,
    message: 'Check your inbox',
  };
}

export async function confirmAlertToken(params: {
  rawToken: string;
  ip: string;
  overrideEnv?: RawEnvMap;
}): Promise<{ ok: boolean; rateLimited?: boolean }> {
  const rawEnv = getRuntimeEnv(params.overrideEnv);
  const usingPreview = shouldUsePreviewPublicFallback(rawEnv);
  const hashSecret = resolvePublicHashSecret(rawEnv);
  const rateKey = await hmacSha256Hex(hashSecret, `${params.ip}|confirm`);

  if (usingPreview) {
    const allowed = checkPreviewRateLimit('confirm', rateKey, 3600, 30);
    if (!allowed) return { ok: false, rateLimited: true };
  } else {
    const allowed = await callRateLimitHit(publicDb(rawEnv), {
      bucket: 'confirm',
      keyHash: rateKey,
      windowSeconds: 3600,
      maxHits: 30,
    });
    if (!allowed) return { ok: false, rateLimited: true };
  }

  const tokenHash = await hashSubscriberToken(params.rawToken);
  if (!tokenHash) return { ok: false };

  if (usingPreview) {
    return { ok: previewConfirmSubscriber(tokenHash) };
  }

  const confirmed = await callConfirmSubscription(publicDb(rawEnv), { tokenHash });
  return { ok: confirmed };
}

export async function unsubscribeAlertToken(params: {
  rawToken: string;
  ip: string;
  overrideEnv?: RawEnvMap;
}): Promise<{ ok: boolean; rateLimited?: boolean }> {
  const rawEnv = getRuntimeEnv(params.overrideEnv);
  const usingPreview = shouldUsePreviewPublicFallback(rawEnv);
  const hashSecret = resolvePublicHashSecret(rawEnv);
  const rateKey = await hmacSha256Hex(hashSecret, `${params.ip}|unsubscribe`);

  if (usingPreview) {
    const allowed = checkPreviewRateLimit('unsubscribe', rateKey, 3600, 30);
    if (!allowed) return { ok: false, rateLimited: true };
  } else {
    const allowed = await callRateLimitHit(publicDb(rawEnv), {
      bucket: 'unsubscribe',
      keyHash: rateKey,
      windowSeconds: 3600,
      maxHits: 30,
    });
    if (!allowed) return { ok: false, rateLimited: true };
  }

  const tokenHash = await hashSubscriberToken(params.rawToken);
  if (!tokenHash) return { ok: false };

  if (usingPreview) {
    return { ok: previewUnsubscribeSubscriber(tokenHash) };
  }

  const unsubscribed = await callUnsubscribe(publicDb(rawEnv), { tokenHash });
  return { ok: unsubscribed };
}

function shouldUseAdminPreviewAlerts(rawEnv: RawEnvMap): boolean {
  const env = validateWorkerEnv(rawEnv, ['WORKER_ENV', 'ACCESS_MODE']);
  return !env.DATABASE_URL_ADMIN && env.WORKER_ENV === 'preview';
}

async function withAdminAlertsPool<T>(
  rawEnv: RawEnvMap,
  fn: (exec: AdminSqlExecutor) => Promise<T>,
): Promise<T> {
  const env = validateWorkerEnv(rawEnv, ['WORKER_ENV', 'ACCESS_MODE']);
  if (!env.DATABASE_URL_ADMIN) {
    throw new AppError('SERVICE_UNAVAILABLE', 'Admin database is not configured.');
  }
  if (typeof WebSocket !== 'undefined') {
    neonConfig.webSocketConstructor = WebSocket;
  }
  const pool = new Pool({ connectionString: env.DATABASE_URL_ADMIN });
  try {
    await pool.query('SET statement_timeout = 8000');
    return await fn(createPoolAdminExecutor(pool));
  } finally {
    await pool.end();
  }
}

export async function loadAdminDigestIssues(
  siteOrigin: string,
  overrideEnv?: RawEnvMap,
): Promise<{ issues: AdminDigestIssue[]; usingPreviewMockDb: boolean }> {
  const rawEnv = getRuntimeEnv(overrideEnv);
  if (shouldUseAdminPreviewAlerts(rawEnv)) {
    return {
      issues: listPreviewDigestIssues(),
      usingPreviewMockDb: true,
    };
  }
  const issues = await withAdminAlertsPool(rawEnv, (exec) =>
    listAdminDigestIssues(exec, siteOrigin),
  );
  return { issues, usingPreviewMockDb: false };
}

export async function performDigestIssueUpdate(
  rawEnv: RawEnvMap,
  actor: string,
  input: DigestUpdateInput,
  requestId?: string,
): Promise<void> {
  if (shouldUseAdminPreviewAlerts(rawEnv)) {
    previewUpdateDigestIssue(actor, input);
    return;
  }
  await withAdminAlertsPool(rawEnv, (exec) => updateDigestIssueTx(exec, actor, input, requestId));
}

export async function loadAdminChannelPosts(
  overrideEnv?: RawEnvMap,
): Promise<{ posts: AdminChannelPost[]; usingPreviewMockDb: boolean }> {
  const rawEnv = getRuntimeEnv(overrideEnv);
  if (shouldUseAdminPreviewAlerts(rawEnv)) {
    return {
      posts: listPreviewChannelPosts(),
      usingPreviewMockDb: true,
    };
  }
  const posts = await withAdminAlertsPool(rawEnv, (exec) => listAdminChannelPosts(exec));
  return { posts, usingPreviewMockDb: false };
}

export async function performChannelPostUpdate(
  rawEnv: RawEnvMap,
  actor: string,
  input: ChannelDraftUpdateInput,
  requestId?: string,
): Promise<void> {
  if (shouldUseAdminPreviewAlerts(rawEnv)) {
    previewUpdateChannelPost(actor, input);
    return;
  }
  await withAdminAlertsPool(rawEnv, (exec) => updateChannelPostTx(exec, actor, input, requestId));
}

export function loadPreviewOutboxEmailsForAdmin(rawEnv: RawEnvMap): PreviewOutboxEmail[] {
  if (!shouldUsePreviewPublicFallback(rawEnv)) {
    return [];
  }
  return listPreviewOutboxEmails();
}
