import type { APIRoute } from 'astro';
import { z } from 'zod';
import { publicDb } from '../../db/clients';
import { callRateLimitHit } from '../../db/public';
import { submitPublicJobReport } from '../../lib/jobs/service';
import { getRuntimeEnv } from '../../lib/runtime-env';
import { getClientIp, hmacSha256Hex, isSameOriginRequest } from '../../lib/security';
import { verifyTurnstileToken } from '../../lib/turnstile';
import { ReportReasonSchema } from '../../schemas/public-actions';

const ReportBodySchema = z.object({
  jobId: z.uuid(),
  reason: ReportReasonSchema,
  details: z.string().trim().max(1000).optional(),
  turnstileToken: z.string().trim().min(1).max(4096),
});

function jsonOut(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}

export const POST: APIRoute = async ({ request }) => {
  if (!isSameOriginRequest(request)) {
    return jsonOut({ ok: false, error: 'Cross-origin submission is not allowed.' }, 403);
  }

  let bodyRaw: unknown;
  try {
    bodyRaw = await request.json();
  } catch {
    return jsonOut({ ok: false, error: 'Invalid request body.' }, 400);
  }

  const parsed = ReportBodySchema.safeParse(bodyRaw);
  if (!parsed.success) {
    return jsonOut({ ok: false, error: 'Please provide a valid listing ID and reason.' }, 400);
  }

  const rawEnv = getRuntimeEnv();
  const ip = getClientIp(request);

  const turnstile = await verifyTurnstileToken({
    token: parsed.data.turnstileToken,
    remoteIp: ip,
    rawEnv,
  });
  if (!turnstile.ok) {
    return jsonOut({ ok: false, error: turnstile.reason ?? 'Verification check failed.' }, 400);
  }

  const hasPublicDb =
    typeof rawEnv.DATABASE_URL_PUBLIC === 'string' && rawEnv.DATABASE_URL_PUBLIC.trim().length > 0;
  const hashSecret =
    typeof rawEnv.HASH_SECRET === 'string' && rawEnv.HASH_SECRET.trim().length >= 16
      ? rawEnv.HASH_SECRET.trim()
      : 'preview-report-hash-secret-dev';

  if (hasPublicDb) {
    const rateKey = await hmacSha256Hex(hashSecret, `${ip}|report`);
    try {
      const allowed = await callRateLimitHit(publicDb(rawEnv), {
        bucket: 'report',
        keyHash: rateKey,
        windowSeconds: 3600,
        maxHits: 10,
      });
      if (!allowed) {
        return jsonOut(
          { ok: false, error: 'Too many reports right now. Please try again later.' },
          429,
        );
      }
    } catch {
      return jsonOut({ ok: false, error: 'Could not verify rate limit right now.' }, 500);
    }
  }

  const todayUtc = new Date().toISOString().slice(0, 10);
  const reporterHash = await hmacSha256Hex(hashSecret, `${todayUtc}|${ip}|${parsed.data.jobId}`);

  try {
    await submitPublicJobReport(
      {
        jobId: parsed.data.jobId,
        reason: parsed.data.reason,
        details: parsed.data.details ?? null,
        reporterHash,
      },
      rawEnv,
    );
  } catch {
    return jsonOut({ ok: false, error: 'Could not save report right now. Please try again.' }, 500);
  }

  return jsonOut({
    ok: true,
    message: 'Thank you. Your report has been logged for human review.',
  });
};
