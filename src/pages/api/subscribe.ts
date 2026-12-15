import type { APIRoute } from 'astro';
import { subscribeForAlerts } from '../../lib/alerts/service';
import { getRuntimeEnv } from '../../lib/runtime-env';
import { getClientIp, isSameOriginRequest } from '../../lib/security';
import { verifyTurnstileToken } from '../../lib/turnstile';
import { AlertSubscribeBodySchema } from '../../schemas/alerts';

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

  const parsed = AlertSubscribeBodySchema.safeParse(bodyRaw);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const message = firstIssue?.path.includes('consentChecked')
      ? 'Please tick the consent checkbox before subscribing.'
      : firstIssue?.path.includes('email')
        ? 'Please enter a valid email address.'
        : 'Please review the form fields and try again.';
    return jsonOut({ ok: false, error: message }, 400);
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

  const requestUrl = new URL(request.url);
  const siteOrigin =
    typeof rawEnv.PUBLIC_SITE_URL === 'string' && rawEnv.PUBLIC_SITE_URL.startsWith('http')
      ? rawEnv.PUBLIC_SITE_URL.replace(/\/+$/, '')
      : requestUrl.origin;

  try {
    const outcome = await subscribeForAlerts({
      email: parsed.data.email,
      interests: parsed.data.interests,
      consentVersion: parsed.data.consentVersion,
      ip,
      siteOrigin,
      overrideEnv: rawEnv,
    });

    if (outcome.rateLimited) {
      return jsonOut({ ok: false, error: outcome.message }, 429);
    }

    return jsonOut({
      ok: true,
      message: outcome.message,
    });
  } catch {
    return jsonOut(
      { ok: false, error: 'Could not save your subscription right now. Please try again.' },
      500,
    );
  }
};
