import type { APIRoute } from 'astro';
import { performChannelPostUpdate } from '../../../../lib/alerts/service';
import { handleApiError, jsonResponse, parseJsonBody } from '../../../../lib/http';
import { getRuntimeEnv } from '../../../../lib/runtime-env';
import { ChannelDraftUpdateInputSchema } from '../../../../schemas/alerts';

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.adminAuth) {
    return jsonResponse({ ok: false, error: 'Forbidden' }, 403);
  }
  try {
    const rawBody = await parseJsonBody(request);
    const input = ChannelDraftUpdateInputSchema.parse(rawBody);
    const requestId = request.headers.get('cf-ray') ?? crypto.randomUUID();
    await performChannelPostUpdate(getRuntimeEnv(), locals.adminAuth.actor, input, requestId);
    return jsonResponse({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
};
