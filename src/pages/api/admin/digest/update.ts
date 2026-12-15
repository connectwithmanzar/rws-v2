import type { APIRoute } from 'astro';
import { performDigestIssueUpdate } from '../../../../lib/alerts/service';
import { handleApiError, jsonResponse, parseJsonBody } from '../../../../lib/http';
import { getRuntimeEnv } from '../../../../lib/runtime-env';
import { DigestUpdateInputSchema } from '../../../../schemas/alerts';

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.adminAuth) {
    return jsonResponse({ ok: false, error: 'Forbidden' }, 403);
  }
  try {
    const rawBody = await parseJsonBody(request);
    const input = DigestUpdateInputSchema.parse(rawBody);
    const requestId = request.headers.get('cf-ray') ?? crypto.randomUUID();
    await performDigestIssueUpdate(getRuntimeEnv(), locals.adminAuth.actor, input, requestId);
    return jsonResponse({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
};
